"""Where a person is, relative to the fires burning around them right now.

The phone knows its own latitude and longitude; its owner does not. This turns
them into the three things worth saying: is a fire near me, how far and which
way, and does the forecast reach where I am standing.

It searches around the person instead of filtering the national view. That view
models the dozen biggest fires in the country, out of hundreds of detected
clusters, so the small new fire down someone's road is not in it.
"""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import logging
from math import cos, radians
from time import monotonic

from pyproj import Geod
from shapely.geometry import Point, shape
from shapely.ops import nearest_points, unary_union

from backend.api.fire_service import FireUnavailable, checked
from backend.fire import national, spread

logger = logging.getLogger(__name__)
GEOD = Geod(ellps='WGS84')
RADIUS_KM = 60
MODEL_LIMIT = 4  # nearest first; the rest are counted, not hidden
CACHE_S = 300
BANDS = ('current', 'h1', 'h3', 'h6')
COMPASS = ('north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest')
# Lower 48, the only place the national sweep looks.
COVERAGE = national.CONUS


def _km(incident, lat, lon):
    return min(GEOD.inv(lon, lat, h.lon, h.lat)[2] for h in incident.hotspots) / 1000


def survey(lat, lon):
    """Every fire within RADIUS_KM of a point, the nearest ones modelled now."""
    dlat = RADIUS_KM / 111
    dlon = dlat / cos(radians(lat))
    # A single pixel counts here. Nationally it is usually noise; next to
    # someone's home it is what a new fire looks like.
    incidents, persistent = national.sweep(
        (lon - dlon, lat - dlat, lon + dlon, lat + dlat), min_detections=1)
    official = national._official(incidents) if incidents else {}
    active, _ = national.currently_active(incidents, official, persistent)
    active.sort(key=lambda i: _km(i, lat, lon))

    def model(incident):
        record = official.get(incident.id)
        try:
            payload = checked(spread.risk_payload(
                bbox=incident.bbox, hotspots=list(incident.hotspots),
                perimeter=getattr(record, 'perimeter', None)))
        except Exception:  # one fire failing must not hide the others
            logger.warning('Could not model %s', incident.id, exc_info=True)
            return None
        return {**payload, 'incident': incident.as_dict() | (record.as_dict() if record else {})}

    with ThreadPoolExecutor(MODEL_LIMIT) as pool:
        fires = [f for f in pool.map(model, active[:MODEL_LIMIT]) if f]
    return {'fires': fires, 'incidents_active': len(active)}


@lru_cache(maxsize=64)
def _cached_survey(lat, lon, _bucket):
    return survey(lat, lon)


def look_around(lat, lon):
    """The answer for one position. Surveys are shared within ~1 km and 5 min."""
    west, south, east, north = COVERAGE
    if not (west <= lon <= east and south <= lat <= north):
        return nearby({'fires': []}, lat, lon)
    try:
        payload = _cached_survey(round(lat, 2), round(lon, 2), int(monotonic() // CACHE_S))
    except Exception as exc:
        logger.warning('Nearby survey failed', exc_info=True)
        raise FireUnavailable('Live fire data is temporarily unavailable') from exc
    return nearby(payload, lat, lon)


def _area(fire, band):
    return unary_union([shape(f['geometry'])
                        for f in fire['risk_polygons'][band]['features']])


def _relation(fire, here):
    """(km to the burning edge, bearing to it, first band covering `here`)."""
    current = _area(fire, 'current')
    if current.is_empty:
        return None
    # Nearest in degrees, measured in metres: a few percent off the true nearest
    # point at these latitudes, which does not change what anyone should do.
    edge = nearest_points(current, here)[0]
    bearing, _, metres = GEOD.inv(here.x, here.y, edge.x, edge.y)
    band = next((b for b in BANDS if _area(fire, b).covers(here)), None)
    return metres / 1000, bearing % 360, band


def nearby(payload, lat, lon, limit=3):
    """The closest modelled fires to a point, nearest first.

    A fire that could not be modelled is reported in `unmodelled`, never left
    out: "nothing near you" must not mean "we failed to look".
    """
    west, south, east, north = COVERAGE
    if not (west <= lon <= east and south <= lat <= north):
        return {'status': 'outside_coverage', 'searched_km': 0, 'fires': [], 'unmodelled': 0}
    here, found = Point(lon, lat), []
    for fire in payload['fires']:
        relation = _relation(fire, here)
        if relation is None:
            continue
        km, bearing, band = relation
        incident = fire['incident']
        found.append({'id': incident['id'], 'name': incident.get('name'),
                      'distance_km': round(km, 1),
                      'direction': COMPASS[round(bearing / 45) % 8],
                      'reached_by': band,
                      'observed_at': fire['data_as_of']['firms']})
    # In the forecast path first, then by distance.
    found.sort(key=lambda f: (BANDS.index(f['reached_by']) if f['reached_by'] else len(BANDS),
                              f['distance_km']))
    unmodelled = max(0, payload.get('incidents_active', len(payload['fires'])) - len(found))
    if found and found[0]['reached_by'] is not None:
        status = 'in_forecast_path'
    elif unmodelled:
        status = 'incomplete'  # some fire here has no forecast: do not reassure
    else:
        status = 'not_in_forecast_path' if found else 'no_fire_detected'
    return {'status': status, 'searched_km': RADIUS_KM, 'fires': found[:limit],
            'unmodelled': unmodelled}
