"""Nineteen fires: the shipped forecast against the models it has to beat.

palisades.py scores three windows of one fire, which is too few to rank models
on. This scores every overpass-to-overpass window (~12 h) of nineteen fires
that grew by at least 5 km2. Everything was tuned on DEV, and the constants in
spread.py were frozen before TEST was first scored. If you retune, use DEV and find
new fires for TEST.

"Growth" is ground that burned after the forecast was issued. It excludes
everything any earlier pass had already seen, which validate.py's growth IoU
does not. Every model gets the same known-burned footprint.

    ./.venv/Scripts/python.exe -m backend.fire.benchmark          # TEST
    ./.venv/Scripts/python.exe -m backend.fire.benchmark --dev
"""

from __future__ import annotations

import sys
from concurrent.futures import ProcessPoolExecutor
from datetime import date, datetime, timedelta

import numpy as np

from ..weather import nws
from . import elliptical, firms, landfire, rothermel, spread, terrain
from .validate import iou

# (bbox, first day, days)
DEV = {
    "camp": ((-121.80, 39.60, -121.35, 39.95), "2018-11-08", 3),
    "dixie": ((-121.55, 39.78, -121.05, 40.10), "2021-07-15", 4),
    "woolsey": ((-119.05, 34.00, -118.60, 34.30), "2018-11-09", 3),
    "kincade": ((-122.98, 38.50, -122.60, 38.87), "2019-10-24", 5),
    "glass": ((-122.70, 38.38, -122.28, 38.75), "2020-09-27", 4),
    "creek": ((-119.55, 37.05, -119.00, 37.50), "2020-09-05", 4),
    "caldor": ((-120.75, 38.48, -120.15, 38.87), "2021-08-16", 4),
    "bootleg": ((-121.75, 42.35, -120.95, 42.85), "2021-07-08", 5),
    "troublesome": ((-106.35, 40.05, -105.60, 40.45), "2020-10-20", 4),
}
TEST = {
    "palisades": ((-118.72, 34.00, -118.47, 34.16), "2025-01-07", 4),
    "eaton": ((-118.22, 34.12, -117.92, 34.28), "2025-01-08", 3),
    "park": ((-122.05, 39.72, -121.45, 40.40), "2024-07-25", 4),
    "mosquito": ((-120.88, 38.88, -120.38, 39.22), "2022-09-07", 4),
    "carr": ((-122.80, 40.48, -122.32, 40.88), "2018-07-26", 4),
    "hermits": ((-105.75, 35.55, -105.15, 36.10), "2022-04-22", 3),
    "oak": ((-120.18, 37.38, -119.72, 37.72), "2022-07-22", 4),
    "line": ((-117.25, 34.08, -116.85, 34.32), "2024-09-08", 4),
    "borel": ((-118.80, 35.28, -118.30, 35.72), "2024-07-25", 4),
    "airport": ((-117.68, 33.53, -117.28, 33.82), "2024-09-10", 3),
}
MIN_GROWTH_KM2 = 5.0
MAX_GAP_H = 15

# Each rival's one free number, tuned on DEV like ours was. The old Ignis is
# the exception: 10 is what it shipped with.
ELLIPSE_R0, ROTHERMEL_GAIN, CIRCLE_R0 = 9.0, 1.0, 2.0


def overpasses(hotspots) -> list[list]:
    """Detections grouped into looks at the fire, split at gaps over 3 h."""
    groups: list[list] = []
    for spot in hotspots:
        if groups and spot.acq_time - groups[-1][-1].acq_time < timedelta(hours=3):
            groups[-1].append(spot)
        else:
            groups.append([spot])
    return groups


def forecasts(scene, known, gap_min, old_wind) -> dict:
    """Predicted burned mask per model, from the same known footprint."""
    def run(**kwargs):
        return spread.arrival_times(known, cell_m=scene.cell_m, horizon_min=gap_min,
                                    convergence_deg=scene.convergence, **kwargs) <= gap_min

    steady = dict(wind_kmh=old_wind.speed_kmh, wind_toward_deg=old_wind.toward_deg)
    ellipse = elliptical.step_factors(*steady.values(), scene.convergence)
    mean_wind = float(np.mean([w.speed_kmh for w in scene.winds]))
    rates = np.zeros(256)
    for code in rothermel.FUEL_MODELS:
        rates[code] = rothermel.spread_rate_m_per_min(code, mean_wind)
    return {
        "Ignis": spread.project(scene, gap_min) <= gap_min,
        "Ignis before": run(**steady, propensity=scene.propensity, slope=scene.slope),
        "FARSITE-class ellipse": run(**steady, step_factors=ellipse, r0=ELLIPSE_R0,
                                     propensity=scene.propensity, slope=scene.slope),
        "Rothermel + ellipse": run(
            wind_kmh=0, wind_toward_deg=0, r0=ROTHERMEL_GAIN, slope=scene.slope,
            propensity=rates[np.clip(scene.codes, 0, 255)], offset_min=scene.offset_min,
            hourly=[elliptical.step_factors(w.speed_kmh, w.toward_deg, scene.convergence)
                    for w in scene.winds]),
        "plain circle": run(wind_kmh=0, wind_toward_deg=0, r0=CIRCLE_R0,
                            step_factors=[1.0] * 8),
    }


def score_fire(job) -> tuple[str, list[dict]]:
    """[{model: (growth IoU, predicted km2, recall)}] for each usable window."""
    name, (bbox, start, days) = job
    begin = date.fromisoformat(start)
    hotspots = firms.fetch_many(firms.ARCHIVE_SOURCES, bbox=bbox, start_date=begin, days=days)
    codes, profile = landfire.fetch(
        "fuel", bbox=bbox, vintage=landfire.vintage_for(datetime.fromisoformat(start)))
    transform, shape = profile["transform"], codes.shape
    slope = terrain.slope_factors(
        landfire.fetch("slope", bbox=bbox)[0], landfire.fetch("aspect", bbox=bbox)[0],
        spread.NEIGHBOURS, convergence_deg=terrain.grid_convergence(transform, shape))
    cell_km2 = (transform.a / 1000) ** 2

    def mask(groups):
        return spread.seed_from_hotspots([h for g in groups for h in g], transform, shape)

    rows, groups = [], overpasses(hotspots)
    for i in range(len(groups) - 1):
        seed, issued, checked = groups[i], groups[i][-1].acq_time, groups[i + 1][-1].acq_time
        gap = (checked - issued).total_seconds() / 60
        known, active = mask(groups[:i + 1]), mask([seed])
        truth = mask(groups[:i + 2]) & ~known
        if truth.sum() * cell_km2 < MIN_GROWTH_KM2 or gap > MAX_GAP_H * 60:
            continue
        lat, lon = (float(np.median([getattr(h, k) for h in seed])) for k in ("lat", "lon"))
        winds = tuple(nws.hourly(lat, lon, issued, hours=int(gap // 60) + 2, live_mode=False))
        scene = spread.Scene(
            ignition=active, codes=codes, propensity=landfire.fuel_factor(codes),
            slope=slope, transform=transform, wind=winds[0], seed=seed, seed_time=issued,
            burned=known & ~active, winds=winds, offset_min=issued.minute,
            heat=spread.heat_from_hotspots(seed, transform, shape))
        old_wind = nws.archived((bbox[1] + bbox[3]) / 2, (bbox[0] + bbox[2]) / 2,
                                issued, peak_window_h=8)
        rows.append({model: (iou(burned & ~known, truth),
                             float((burned & ~known).sum() / truth.sum()),
                             float((burned & truth).sum() / truth.sum()))
                     for model, burned in forecasts(scene, known, gap, old_wind).items()})
    return name, rows


def main() -> None:
    fires = DEV if "--dev" in sys.argv else TEST
    with ProcessPoolExecutor(6) as pool:  # each window is a pure-Python search
        scores = {name: rows for name, rows in pool.map(score_fire, fires.items()) if rows}
    models = list(next(iter(scores.values()))[0])
    windows = [row for rows in scores.values() for row in rows]
    print(f"{len(scores)} fires, {len(windows)} windows. Growth IoU, mean over fires\n")
    print(f"{'':<23}{'IoU':>6}{'area':>7}{'caught':>8}   Ignis wins")
    per_fire = {m: np.array([np.mean([r[m][0] for r in rows]) for rows in scores.values()])
                for m in models}
    for model in models:
        area = np.exp(np.mean([np.log(max(r[model][1], 0.01)) for r in windows]))
        caught = np.mean([r[model][2] for r in windows])
        line = f"{model:<23}{per_fire[model].mean():>6.3f}{area:>6.1f}x{caught:>8.0%}"
        if model != "Ignis":
            won = int((per_fire["Ignis"] > per_fire[model]).sum())
            wins = sum(r["Ignis"][0] > r[model][0] for r in windows)
            line += f"   {won}/{len(scores)} fires, {wins}/{len(windows)} windows"
        print(line)
    print(f"\n{'':<13}" + "".join(f"{m[:20]:>22}" for m in models))
    for i, name in enumerate(scores):
        print(f"{name:<13}" + "".join(f"{per_fire[m][i]:>22.3f}" for m in models))


if __name__ == "__main__":
    main()
