"""Address lookup against the Census Bureau's TIGER/Line address ranges.

The bundled demo addresses are answered from memory first, so the offline
demo never depends on a network call. Anything else goes to the public Census
geocoder, which is free, needs no key, and is the same TIGER data the Bureau
publishes as shapefiles -- without shipping a 200 MB download.

ponytail: the public benchmark only, no batch endpoint, no tract/block
enrichment. Add the `geographies` endpoint if population-in-zone is ever
wanted; it returns the same match plus the census block.
"""

import httpx

ENDPOINT = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress'
# Short: a demo cannot wait on a slow federal endpoint, and the fallback
# message is more useful than a spinner.
TIMEOUT = 6.0

# The scripted demo origin. Answered without touching the network so the
# rehearsed path works on a conference wifi that has given up.
BUNDLED = {
    '123 oak st': (39.76, -121.62),
    '123 oak street': (39.76, -121.62),
}


class GeocodeError(Exception):
    """No usable coordinate for this address."""


class GeocodeUnavailable(GeocodeError):
    """The Census service failed; the address itself may be fine."""


def normalise(address):
    return ' '.join(address.lower().replace('.', '').replace(',', ' ').split())


def lookup(address):
    """Return (lat, lon, label) for an address, or raise GeocodeError.

    The label is the Census-matched address when one came back, because
    "1500 ELLIOTT RD, PARADISE, CA, 95969" tells the household we understood
    them, where echoing their own typing does not.
    """
    key = normalise(address)
    if key in BUNDLED:
        lat, lon = BUNDLED[key]
        return lat, lon, address

    try:
        response = httpx.get(ENDPOINT, timeout=TIMEOUT, params={
            'address': address, 'benchmark': 'Public_AR_Current', 'format': 'json'})
        if response.status_code == 400:
            matches = []  # Census rejects blank or over-100-character addresses.
        else:
            response.raise_for_status()
            # Census returns x/y, which is lon/lat -- not lat/lon. Swapping these
            # silently puts a California household in the Indian Ocean.
            matches = [(float(m['coordinates']['y']), float(m['coordinates']['x']),
                        m['matchedAddress'])
                       for m in response.json()['result']['addressMatches']]
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        raise GeocodeUnavailable('The address lookup service is unavailable. '
                                 'Submit coordinates instead.') from exc

    if not matches:
        raise GeocodeError(f'No address match for {address!r}. Try including the '
                           'city and state, or submit coordinates.')
    # "100 Main St, CA" matches a dozen towns. Taking the first would plan an
    # evacuation from someone else's house.
    if len({label for _, _, label in matches}) > 1:
        raise GeocodeError(f'{address!r} matches more than one place, including '
                           + '; '.join(label for _, _, label in matches[:3])
                           + '. Add the city, state and ZIP code.')
    return matches[0]
