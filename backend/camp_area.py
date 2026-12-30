"""The area and hours of the 2018 Camp Fire replay, shared by roads and fire.

One definition on purpose. A road outside the box the fire is modelled over
meets no hazard polygon, and an empty intersection reads as safety.
"""
from datetime import datetime, timedelta, timezone

# West, south, east, north: the ridge, Chico, Oroville and Gridley.
AREA = (-121.95, 39.33, -121.35, 40.10)
# Paradise, Magalia, Concow and Butte Creek Canyon: every street is routable.
RIDGE = (-121.70, 39.66, -121.44, 39.92)

OSM_DATE = '2018-11-08T14:00:00Z'  # 6 AM, before the fire was reported

# Pacific was UTC-8. The first satellite pass sharp enough to place the fire on
# a street map is MODIS at 10:14 AM, so the replay starts at the next half hour.
PACIFIC = timezone(timedelta(hours=-8))
FIRST = datetime(2018, 11, 8, 10, 30, tzinfo=PACIFIC)
LAST = datetime(2018, 11, 8, 16, 0, tzinfo=PACIFIC)
STEP = timedelta(minutes=30)
TIMES = [FIRST + STEP * i for i in range((LAST - FIRST) // STEP + 1)]


def key(at):
    """The name a replay time goes by in the API: 1030, 1100, ..."""
    return at.astimezone(PACIFIC).strftime('%H%M')
