"""Shelters that opened for the 2018 Camp Fire, from that day's reporting."""
from functools import lru_cache
import json
from pathlib import Path

from pydantic import ValidationError

from ..models import Shelter
from .fema import ShelterUnavailable

PATH = Path(__file__).parent / 'data' / 'camp_2018.json'


@lru_cache(maxsize=1)
def read_shelters():
    try:
        shelters = [Shelter.model_validate(item)
                    for item in json.loads(PATH.read_text(encoding='utf-8'))['shelters']]
        if not shelters or any(s.source != 'historical' or not s.source_url for s in shelters):
            raise ValueError('Every historical shelter needs a source')
    except (OSError, ValueError, KeyError, TypeError, ValidationError) as exc:
        raise ShelterUnavailable('Camp Fire shelter record is missing or invalid') from exc
    return tuple(shelters)
