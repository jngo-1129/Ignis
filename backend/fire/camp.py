"""The 2018 Camp Fire every half hour, for the evacuation map.

    ./.venv/Scripts/python.exe -m backend.fire.camp

Satellites sharp enough to place a fire on a street passed over at 10:14,
11:50, 12:39 and 13:30. Between passes nobody knows exactly where it was, so
each time runs the model forward from the last pass: `current` is where the
fire is estimated to have got to by then, and the bands count from that moment,
not from the pass. `data_as_of.firms` says how old the last look is.

GOES scanned this fire every five minutes and is deliberately not used. Scored
against the polar passes it was within five minutes of, no way of drawing its
~4 km cells beat an IoU of 0.24, and at most 29% of the area it marked was
burning. It would close roads that were open.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path

import numpy as np

from ..camp_area import AREA, TIMES, key
from . import contract, firms, spread

OUT = Path(__file__).resolve().parents[2] / "demo_data" / "camp_replay.json"
SOURCES = {"MODIS_SP": 1000.0, "VIIRS_SNPP_SP": 375.0, "VIIRS_NOAA20_SP": 375.0}
# First reported 6:33 AM. Detections before that are the previous day's farm
# burns, which would seed fires that have nothing to do with this one.
IGNITION = datetime(2018, 11, 8, 14, 30, tzinfo=timezone.utc)
HORIZON_MIN = max(spread.BANDS.values())


def detections() -> list[firms.Hotspot]:
    found = [replace(spot, pixel_m=size) for source, size in SOURCES.items()
             for spot in firms.fetch_hotspots(bbox=AREA, source=source,
                                              start_date=IGNITION.date(), days=1)
             if spot.acq_time >= IGNITION]
    return sorted(found, key=lambda spot: spot.acq_time)


def from_now(arrival: np.ndarray, age_min: float) -> np.ndarray:
    """Arrival times counted from `age_min` after the pass instead of from it."""
    return np.maximum(arrival - age_min, 0.0)


def frames(times=TIMES) -> list[dict]:
    spots = detections()
    runs, out = {}, []
    for at in times:
        at = at.astimezone(timezone.utc)
        seen = max(s.acq_time for s in spots if s.acq_time <= at)
        if seen not in runs:
            # Gathered as of the pass, so the wind series starts there too.
            scene = spread.gather(bbox=AREA, when=seen, hotspots=spots)
            last = max(t.astimezone(timezone.utc) for t in times)
            runs[seen] = scene, spread.project(
                scene, HORIZON_MIN + (last - seen).total_seconds() / 60)
        scene, arrival = runs[seen]
        arrival = from_now(arrival, (at - seen).total_seconds() / 60)
        arrival = np.where(arrival <= HORIZON_MIN, arrival, np.inf)
        frame = contract.check(spread.assemble(
            scene, spread.bands_to_geojson(arrival, scene.transform), arrival))
        # The hour being shown, not the hour of the pass.
        wind = scene.winds[min(int((at - seen + timedelta(minutes=seen.minute))
                                   .total_seconds() // 3600), len(scene.winds) - 1)]
        frame["data_as_of"]["weather"] = wind.observed_at
        frame["summary"].update(wind_speed_kmh=wind.speed_kmh,
                                wind_toward_deg=round(wind.toward_deg) % 360,
                                primary_spread_direction=wind.compass)
        frame["replay"] = {"key": key(at), "at": firms.iso(at)}
        out.append(contract.check(frame))
    return out


if __name__ == "__main__":
    built = frames()
    OUT.write_text(json.dumps(built, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")
    for frame in built:
        print(frame["replay"]["key"], "seen", frame["data_as_of"]["firms"][11:16],
              frame["summary"]["area_km2"], frame["summary"]["wind_speed_kmh"],
              frame["summary"]["primary_spread_direction"], len(frame["fire_points"]["features"]))
