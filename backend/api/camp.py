"""Routing over the 2018 Camp Fire replay: real roads, passes and shelters.

Everything is read from bundled files. Rebuild them with
`python -m backend.routing.cache_camp` and `python -m backend.fire.camp`.
"""
from functools import lru_cache
import json

from pydantic import Field

from ..camp_area import AREA, RIDGE, TIMES, key
from ..models import Household, Model, Origin, PlanRequest
from ..routing.roads import CAMP_PATH, RoadUnavailable, read_graph, within
from ..routing.routes import calculate_routes, passable_network
from ..shelters.historical import read_shelters
from .fire_service import DATA_DIR, FireUnavailable, checked

NO_ORDERS = {'status': 'unknown', 'snapshot': None,
             'reason': 'Evacuation orders from the day are not in this replay'}


class CampPlanRequest(Model):
    origin: Origin
    household: Household = Field(default_factory=Household)


@lru_cache(maxsize=1)
def _frames():
    try:
        frames = {item['replay']['key']: checked(item) for item in json.loads(
            (DATA_DIR / 'camp_replay.json').read_text(encoding='utf-8'))}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise FireUnavailable('Camp Fire replay is missing or invalid') from exc
    if list(frames) != [key(at) for at in TIMES]:
        raise FireUnavailable('Camp Fire replay does not cover its own schedule; rebuild it')
    return frames


@lru_cache(maxsize=1)
def roads():
    graph = read_graph(CAMP_PATH)
    if not within(graph, AREA):
        raise RoadUnavailable('Camp Fire roads extend past the area the fire is modeled over')
    return graph


@lru_cache(maxsize=2 * len(TIMES))
def _network(name, avoid_smoke):
    return passable_network(roads(), _frames()[name], avoid_smoke=avoid_smoke)


def frame(name):
    return _frames()[name]


def info():
    return {'times': [{'key': name, 'at': item['replay']['at'],
                       'observed_at': item['data_as_of']['firms']}
                      for name, item in _frames().items()],
            'area': AREA, 'streets': RIDGE,
            'shelters': [s.model_dump(mode='json') for s in read_shelters()]}


def eligible(household):
    """Shelters this household could use, with a caution for what is unrecorded.

    Only a recorded no rules a shelter out. Reports from the day rarely mention
    pets or wheelchairs, and turning silence into "no way out" would be worse
    than saying it is unknown. Capacity is not used: no usable figure exists.
    """
    return [s for s in read_shelters()
            if not (household.accepts_pets and s.accepts_pets is False)
            and not (household.wheelchair_accessible and s.accessible is False)]


def cautions(household, shelter):
    if household.accepts_pets and shelter.accepts_pets is None:
        yield (f'{shelter.name}: {shelter.pet_policy.lower()}; other pets not recorded.'
               if shelter.pet_policy else f'Whether {shelter.name} took pets was not recorded.')
    if household.wheelchair_accessible and shelter.accessible is None:
        yield f'Wheelchair access at {shelter.name} was not recorded.'
    if shelter.opened_at is None:
        yield f'What time {shelter.name} opened was not recorded.'


def plan(request):
    household, results = request.household, []
    for name, fire in _frames().items():
        try:
            answer = calculate_routes(
                # `t` and `mode` name the older replay; neither is read here.
                PlanRequest(origin=request.origin, household=household, mode='replay'),
                fire, graph=roads(), evacuation_data=NO_ORDERS, shelters=eligible(household),
                network=_network(name, household.respiratory_sensitive))
        except ValueError as exc:
            results.append({'key': name, 'status': 'none', 'detail': str(exc)})
            continue
        answer.warnings[:0] = cautions(household, answer.destination)
        results.append({'key': name, 'status': 'route', 'plan': answer.model_dump(mode='json')})
    return {'results': results}
