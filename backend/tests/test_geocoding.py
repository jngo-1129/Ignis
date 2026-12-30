"""/geocode against a stubbed Census service; nothing here touches the network."""
import httpx
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.routing.roads import load_graph

client = TestClient(app)


def match(lat, lon, label='1 TEST RD, PARADISE, CA, 95969'):
    return {'matchedAddress': label, 'coordinates': {'x': lon, 'y': lat}}


@pytest.fixture
def on_road():
    """A point on whichever road graph is loaded, so its extent can change."""
    node = next(iter(load_graph().nodes.values()))
    return node['y'], node['x']


@pytest.fixture
def census(monkeypatch):
    def stub(matches=None, *, status=200, body=None, error=None):
        def get(url, **kwargs):
            if error:
                raise error
            return httpx.Response(status, request=httpx.Request('GET', url),
                                  json=body if body is not None
                                  else {'result': {'addressMatches': matches}})
        monkeypatch.setattr('backend.api.geocoding.httpx.get', get)
    return stub


def geocode(address='1 Test Rd, Paradise, CA'):
    return client.post('/geocode', json={'address': address})


def test_match_keeps_lat_lon_order_and_census_label(census, on_road):
    census([match(*on_road)])
    response = geocode()
    assert response.status_code == 200
    assert response.json() == {'lat': on_road[0], 'lon': on_road[1],
                               'label': '1 TEST RD, PARADISE, CA, 95969'}


def test_demo_address_needs_no_network(census):
    census(error=httpx.ConnectError('offline'))
    assert geocode('123 Oak St.').json() == {
        'lat': 39.76, 'lon': -121.62, 'label': '123 Oak St.'}


def test_outside_road_graph_is_refused(census):
    census([match(0.0, 0.0, 'FAR AWAY')])
    response = geocode()
    assert response.status_code == 422
    assert 'FAR AWAY' in response.json()['detail']


def test_ambiguous_address_is_refused_not_guessed(census, on_road):
    census([match(*on_road, 'TOWN A'), match(*on_road, 'TOWN B')])
    response = geocode()
    assert response.status_code == 404
    assert 'TOWN A; TOWN B' in response.json()['detail']


def test_repeated_match_is_not_ambiguous(census, on_road):
    census([match(*on_road), match(*on_road)])
    assert geocode().status_code == 200


@pytest.mark.parametrize('reply', [
    {'matches': []}, {'status': 400, 'body': {'errors': ['too long']}}])
def test_no_match_is_404(census, reply):
    census(**reply)
    assert geocode().status_code == 404


@pytest.mark.parametrize('reply', [
    {'error': httpx.ReadTimeout('slow')},
    {'status': 500, 'body': {}},
    {'body': {'result': None}},
    {'matches': [{'matchedAddress': 'X', 'coordinates': None}]},
])
def test_census_failure_is_503(census, reply):
    census(**reply)
    assert geocode().status_code == 503
