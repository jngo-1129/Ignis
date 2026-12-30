from datetime import datetime

from fastapi.testclient import TestClient
import numpy as np
import pytest

from backend.api import camp
from backend.camp_area import FIRST, TIMES
from backend.fire import contract
from backend.fire.camp import IGNITION, from_now
from backend.main import app
from backend.models import Household, PlanRequest
from backend.routing.roads import GEOD, nearest_node
from backend.routing.routes import calculate_routes

client = TestClient(app)
# Chico until 1:30 PM, then Oroville, then nowhere.
ORIGIN = {'lat': 39.6637, 'lon': -121.6054}


def test_replay_is_valid_and_never_uses_a_later_satellite_pass():
    times = client.get('/camp').json()['times']
    assert len(times) == len(TIMES)
    for item in times:
        fire = client.get(f"/camp/fire/{item['key']}").json()
        assert contract.validate(fire) == []
        at = datetime.fromisoformat(item['at'])
        assert IGNITION <= datetime.fromisoformat(item['observed_at']) <= at
        for spot in fire['fire_points']['features']:
            assert IGNITION <= datetime.fromisoformat(spot['properties']['acq_time']) <= at
    assert client.get('/camp/fire/0300').status_code == 404


def test_bands_count_from_the_time_shown():
    arrival = np.array([0.0, 30.0, 90.0, np.inf])
    assert from_now(arrival, 60).tolist() == [0.0, 0.0, 30.0, np.inf]


def test_plans_every_time_and_changes_shelter_as_the_fire_moves():
    results = client.post('/camp/plan', json={'origin': ORIGIN}).json()['results']
    assert [r['key'] for r in results] == [t['key'] for t in client.get('/camp').json()['times']]
    names = [r['plan']['destination']['name'] if r['status'] == 'route' else None for r in results]
    assert 'Chico' in names[0] and any(n and 'Oroville' in n for n in names) and names[-1] is None
    assert not any('fictional' in w for r in results if r['status'] == 'route'
                   for w in r['plan']['warnings'])


@pytest.mark.parametrize('household', [{}, {'respiratory_sensitive': True}])
@pytest.mark.parametrize('name', ['1130', '1400'])
def test_prepared_network_plans_the_same_route(name, household):
    request = PlanRequest(origin=ORIGIN, household=household, mode='replay')
    shared = dict(graph=camp.roads(), evacuation_data=camp.NO_ORDERS,
                  shelters=camp.eligible(request.household))
    fire = camp.frame(name)
    network = camp._network(name, request.household.respiratory_sensitive)
    fast, slow = (calculate_routes(request, fire, **extra, **shared).model_dump(exclude={'generated_at'})
                  for extra in ({'network': network}, {}))
    assert fast == slow


def test_unrecorded_shelter_policy_is_a_caution_not_a_refusal():
    household = Household(accepts_pets=True, wheelchair_accessible=True)
    shelters = camp.eligible(household)
    unknown = [s for s in shelters if s.accepts_pets is None and not s.pet_policy]
    assert unknown
    assert any('pets was not recorded' in w for w in camp.cautions(household, unknown[0]))
    assert all(s.opened_at is None or s.opened_at <= FIRST for s in shelters)


@pytest.mark.parametrize('lat,lon', [(39.76, -121.62), (39.6637, -121.6054), (39.51, -121.55)])
def test_nearest_node_matches_checking_every_node(lat, lon):
    graph = camp.roads()
    slow = min((abs(GEOD.inv(lon, lat, n['x'], n['y'])[2]), k) for k, n in graph.nodes(data=True))
    try:
        found = nearest_node(graph, lat, lon)
    except ValueError:
        assert slow[0] > 1000
    else:
        assert slow[1] in (found if isinstance(found, tuple) else (found,))
