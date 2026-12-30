"""A person's position against modelled fires. No network."""
import pytest
from fastapi.testclient import TestClient
from shapely.geometry import box, mapping

from backend.api import nearby as module
from backend.api.nearby import nearby
from backend.main import app


def fire(name, lon, lat):
    """Square bands 0.05 degrees a step around (lon, lat)."""
    def band(size):
        return {'type': 'FeatureCollection', 'features': [
            {'type': 'Feature', 'properties': {}, 'geometry': mapping(
                box(lon - size, lat - size, lon + size, lat + size))}]}
    return {'incident': {'id': name, 'name': name},
            'data_as_of': {'firms': '2026-12-29T10:00:00Z'},
            'risk_polygons': {b: band(0.05 * (i + 1))
                              for i, b in enumerate(('current', 'h1', 'h3', 'h6'))}}


PAYLOAD = {'fires': [fire('far', -110, 40), fire('near', -120, 38)], 'incidents_active': 2}


@pytest.mark.parametrize('lon,band', [(-120, 'current'), (-119.92, 'h1'),
                                      (-119.87, 'h3'), (-119.82, 'h6'), (-119.7, None)])
def test_reports_the_first_band_that_reaches_you(lon, band):
    answer = nearby(PAYLOAD, 38, lon)
    assert answer['fires'][0]['name'] == 'near'
    assert answer['fires'][0]['reached_by'] == band
    assert answer['status'] == ('in_forecast_path' if band else 'not_in_forecast_path')


def test_distance_and_direction_point_at_the_fire():
    nearest = nearby(PAYLOAD, 38, -119.0)['fires'][0]
    assert nearest['direction'] == 'west'
    assert nearest['distance_km'] == pytest.approx(83.4, abs=1)


def test_fires_we_did_not_model_are_never_reassuring():
    answer = nearby(PAYLOAD | {'incidents_active': 5}, 38, -119)
    assert answer['unmodelled'] == 3 and answer['status'] == 'incomplete'
    assert nearby({'fires': []}, 38, -119)['status'] == 'no_fire_detected'


def test_one_failed_model_is_counted_not_dropped(monkeypatch):
    from datetime import datetime, timezone
    from backend.fire.firms import Hotspot
    from backend.fire.national import Incident

    spot = Hotspot(-119.1, 38, 'h', 9.0, datetime(2026, 12, 29, tzinfo=timezone.utc), 's', 's')
    monkeypatch.setattr(module.national, 'sweep', lambda *a, **k: ([Incident((spot,))], set()))
    monkeypatch.setattr(module.national, '_official', lambda incidents: {})
    monkeypatch.setattr(module.spread, 'risk_payload', lambda **k: 1 / 0)
    assert nearby(module.survey(38, -119), 38, -119)['status'] == 'incomplete'


def test_a_feed_outage_is_503_not_all_clear(monkeypatch):
    monkeypatch.setattr(module, 'survey', lambda *a: 1 / 0)
    assert TestClient(app).post('/nearby', json={'lat': 41, 'lon': -99}).status_code == 503


def test_outside_coverage_is_not_reported_as_safe():
    assert nearby(PAYLOAD, 64.8, -147.7)['status'] == 'outside_coverage'


def test_endpoint_takes_a_body_so_locations_stay_out_of_access_logs(monkeypatch):
    monkeypatch.setattr(module, 'survey', lambda *a: PAYLOAD)
    client = TestClient(app)
    reply = client.post('/nearby', json={'lat': 38, 'lon': -120})
    assert reply.status_code == 200 and reply.json()['status'] == 'in_forecast_path'
    assert reply.headers['cache-control'] == 'no-store'
    assert client.post('/nearby', json={'lat': 138, 'lon': -120}).status_code == 422
