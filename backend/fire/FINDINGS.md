# Fire engine: what the experiments settled

What a new session needs before touching the model: which questions are
already answered, so nobody re-runs a dead end. `AGENTS.md` is the rules,
this is the evidence. All nine milestones from the role brief are done, and
merged to `main`; the engine runs live or in replay against real FIRMS,
GOES, LANDFIRE, HRRR and ERA5 data.

Detail lives in commit messages and in `validate.py`'s docstring. This file
points at it rather than restating it, so the two can't drift. A session log at
the end summarises every work block on the branch, including the MAGI ensemble
track that ran in parallel.

## The rebuilt forecast (2026-12-29): read this first

`python -m backend.fire.benchmark` replaces three held-out windows of one fire
with 48 windows (~12 h each) of ten fires that no constant was tuned on.
Growth IoU, mean over fires:

```
                          IoU   area   caught   Ignis wins
  Ignis                  0.229   2.6x    68%
  Ignis before           0.152   2.9x    57%    10/10 fires, 40/48 windows
  FARSITE-class ellipse  0.136   4.3x    68%    10/10 fires, 41/48 windows
  Rothermel + ellipse    0.148   4.2x    66%    10/10 fires, 43/48 windows
  plain circle           0.146   4.6x    71%    10/10 fires, 45/48 windows
```

- **The old model had no measurable skill.** A circle with no wind, fuel or
  terrain tied it and the ellipse. Three windows could not show that.
- **The old growth score was wrong.** Truth was everything ever detected and the
  seed was one pass, so ground that burned days earlier counted as growth to be
  predicted. Growth now means burned after the forecast was issued. Palisades
  numbers below this section use the old definition and are superseded.
- **What helped, in order:** spreading only from the edge burning now, with
  burned ground as a barrier; fire radiative power as a speed; hourly HRRR wind
  and humidity. Given those same inputs, the ellipse reached 0.183 against 0.218
  in the pre-port run, so more than half of the gain is better use of the
  observations, not better physics. Do not pitch it as a better wind kernel.
- **The ellipse baselines are not a vendor's product**, as `elliptical.py` says.
- **Still weak in absolute terms.** 0.229 is a modest overlap, and the footprint
  averages 2.6x the observed growth. Settings tied on DEV, and the tie was
  broken toward catching more fire.
- **Not validated at 1 h and 3 h.** Overpasses are ~12 h apart. A version that
  delayed cool pixels scored higher on DEV (0.213 vs 0.194 on the coarse search
  grid) and was rejected because it left those two bands almost empty.
- **GOES power is untested here.** A GOES pixel's power covers kilometres and is
  read on the same scale as VIIRS.
- `magi.py` and `validate.py` still run the old kernel.

## A learned model, and a bigger test (2026-12-29)

`experiments/` samples 620 wildfires over 5,000 acres; 352 had usable data. A
gradient-boosted classifier (34 features per cell, including the shipped
model's own arrival time) was trained on 228 fires from 2018-2023 and scored
once on 123 fires, 400 windows, from 2024-2026. None of the 19 benchmark fires
is in either set. Growth IoU, mean over fires:

```
                          IoU   area   caught   shipped model wins
  learned                0.180  2.1x    51%     40/123 fires
  Ignis (shipped)        0.167  2.0x    51%
  Ignis before           0.131  4.2x    56%     90/123
  Rothermel + ellipse    0.129  5.0x    61%     91/123
  plain circle           0.125  4.7x    61%     95/123
  FARSITE-class ellipse  0.116  6.5x    68%     94/123
```

- **Quote this table before the ten-fire one below.** Those ten are large, famous
  fires, and 0.229 there is 0.167 on ordinary ones. The lead over every rival
  holds (95% intervals exclude zero) but is smaller.
- **The rivals catch more growth**, by drawing two to three times the area.
- **The learned gain is real and small:** +0.013 [+0.008, +0.018], the same in
  each test year, with no change in fire caught.
- **Not shipped.** It learned from ~12 h gaps, so it has no basis for the 1 h and
  3 h bands the contract needs, and it would add scikit-learn to the app.
- **More of the same data will not fix this.** In cross-validation, told the
  exact area each fire would grow, the learned model reached only 0.220 and the
  physics 0.216. Which edge runs is mostly not in these inputs. New
  observations (containment lines, fuel moisture, aircraft perimeters) are the
  next thing to try, not another model on the same ones.

## The ablation

`./.venv/Scripts/python.exe -m backend.fire.validate` scores wind-only against wind+fuel and
wind+fuel+slope, on two fires, each variant calibrated separately. Growth-only
IoU:

```
                        Camp 2018-11-09       Dixie 2021-07-16
                      +1.7 h     +11.4 h     +1.7 h     +10.5 h
  wind only            0.279       0.385      0.232       0.376
  wind+fuel            0.284       0.314      0.222       0.353
  wind+fuel+slope      0.274       0.314      0.259       0.334
```

- **Fuel and slope do not improve IoU on either fire.** Wind alone wins at the
  ~10 h horizon on both. Say so openly; do not claim otherwise in the pitch.
- **The regime explanation is dead.** Camp suggested the terms lose because a
  35 km/h fire is wind-driven rather than fuel-limited. Dixie's first week
  tested exactly that -- same canyon 10 km upriver, sharing terrain, fuel
  vintage and ERA5 cell, at 13 km/h instead of 35 -- and the ordering did not
  reverse. Whatever costs the fuel term IoU is not regime-specific.
- **Slope earns its place at short range in steep ground.** Dixie +1.7 h is the
  one case the full model wins (0.259 vs 0.232), and slope carries it: fuel
  alone scores worse than no fuel.
- **Already ruled out:** unfair calibration (each variant gets its own R0),
  urban as a hard barrier (moved IoU by 0.001), and fuel vintage on Dixie
  (mean F_fuel 0.527 LF2016 vs 0.531 LF2022 inside the observed footprint,
  though 64% of individual cells disagree).
- **Leading untested suspect:** calibration. `F_fuel <= 1` averaging ~0.5 forces
  R0 up 2-3x (Camp 9.8 -> 27, Dixie 22 -> 48), so fuel runs drive grass
  corridors at near-full rate while timber lags. A spikier footprint may score
  worse against a 375 m detection mask than a smooth wind ellipse. Testing it
  needs a shape metric, not IoU.

Keep the fuel and slope terms regardless: they are what make barriers and
terrain visible, which the contract's consumers need.

## Palisades 2025: against the standard model, and against the fire

`./.venv/Scripts/python.exe -m backend.fire.palisades`. Four windows over the
fire's first three days, R0 fitted once on the first and held for the other
three. The comparator is `elliptical.py`, the Alexander/Finney ellipse FARSITE
and the commercial tools built on it use, run through this engine's own solver
on the same seed, wind and grid so the wind shape is the only difference.
Growth IoU:

```
                            01-07 21:27Z  01-08 09:49Z  01-08 21:08Z  01-09 09:30Z
                                +12.0 h      +10.9 h       +12.0 h       +10.9 h
                               (fitted)     (held out)    (held out)    (held out)
  Ignis, wind^3 + fuel + slope   0.471        0.128         0.346         0.370
  FARSITE-class ellipse          0.443        0.176         0.429         0.274
  FARSITE-class, no fuel/slope   0.185        0.093         0.388         0.320
```

**Corrected again after `00d7585`.** The previous version of this table had
Ignis ahead of the ellipse on all four windows. That was an artifact: the
ellipse reused the calibration window's wind on every held-out window while
Ignis read each window's own. The same commit also corrected the grid-north
rotation and the scoring horizon. The numbers above are the ones stored in
`demo_data/palisades_replay.json`.

**These numbers replace an earlier three-window table, and they are not a
re-run of the same measurement.** `validate._setup` fetched a fixed two-day
FIRMS span starting the day before the seed pass, so any window whose
validation pass fell on the *next* UTC day never saw it: truth stopped at the
seed pass and the model was scored against the fire's past. Two of the three
windows, including the calibration one, were affected -- the fit window's
truth was 13.4 km2 when the real footprint at 09:26Z was 72.0. The span is now
derived from `validate_at`. Camp and Dixie are same-day windows and are
unchanged by the fix, so the ablation table above still stands.

- **Ignis and the standard ellipse perform about the same.** Over the three
  held-out windows the mean growth IoU is 0.28 for Ignis and 0.29 for the
  ellipse, and Ignis wins one of the three. The fit window is not a score.
  This is not evidence that the cubic wind term is better.
- **The fuel and slope terms help on most windows here, not all.** The two
  FARSITE-class rows differ in nothing else. The terms score higher on the fit
  window (0.443 vs 0.185) and on the first two held-out windows (0.176 vs
  0.093, 0.429 vs 0.388), and lower on the last (0.274 vs 0.320). Camp and
  Dixie above did not show a fuel benefit, so the fires disagree.
- **Every model over-predicts area on the held-out windows**, by 1.3x to 2.4x:
  125-239 km2 against 86-100 km2 observed. R0 is fitted to the first night, a
  29 km/h window, and windows 2 and 3 blew 36-37. A single fitted R0 does not
  transfer across a change in wind regime -- the calibration weakness
  `spread.py` warns about in its R0 comment, now measured in the other
  direction from before. Note the over-prediction is partly the truth mask:
  detections only show actively burning pixels, so observed area is a floor.
- **Window 2 is the weak one, at 0.128.** Its seed already covers 69 km2 of
  the 86 km2 eventually observed, so there is very little growth left to get
  right and growth IoU has almost nothing to divide by. Reported at the same
  size as the rest, in the figure and in the UI.
- **No comparison against an actual commercial prediction is possible.**
  Technosylva, Wildfire Analyst and the rest run under contract and publish no
  polygons for historical fires. `palisades.py` says this in its docstring, and
  the figure says it on its face, because "FARSITE-class" invites exactly the
  misreading that it is somebody's product.

The figure is `demo_data/palisades_comparison.png`, regenerated by that
command. `--json` instead writes `demo_data/palisades_replay.json`, the same
four windows as GeoJSON for the frontend's stepped replay tab. Ground truth is
the FIRMS footprint at the validation pass, with the NIFC final perimeter
(23,448 acres, three weeks) drawn only for context.

## Observation latency, measured on a live fire

Run on a Sierra fire at 2026-09-19T20:03Z, bbox `(-119.90, 37.40, -119.30, 37.85)`.
The newest VIIRS pass over it was **09:30, 09:49 and 11:10Z** -- three passes,
all morning, and the 11:10 one was the smallest of the three. The engine
seeded from a nine-hour-old footprint and labelled the projection "h6". NWS
gridpoint wind read 13:00Z at 20:03Z, because `values[0]` of a gridpoint
series is the issuance boundary and not the current hour.

Latency, not the spread physics, was the largest error term in a live payload.
The ablation above moves IoU by hundredths; this moves the seed by nine hours.

GOES ABI (`goes.py`) and HRRR (`nws.live`) close it. Same bbox, same wind,
GOES seed on and off:

```
                seed                     n    current    h1     h3     h6   growth
  VIIRS only    2026-09-19T11:10:00Z    23      9.0     10.3   13.8   17.5   +94%
  VIIRS + GOES  2026-09-19T20:06:17Z    27     33.5     34.3   38.2   45.1   +35%
```

- **Seed age 9 h -> 5 min, weather 7 h -> 11 min.** That is the win, and it is
  the only one claimed here.
- **Most of the area jump is resolution smear, not new fire.** Distance from
  each ABI pixel to the nearest detection in that VIIRS pass: 0.20, 0.51, 0.69
  and **2.79 km**. Three confirm ground VIIRS already had. One is real new
  fire, ~2.8 km beyond the morning footprint, which is ~0.3 km/h over the nine
  hours and plausible for this fire.
- So `PIXEL_M = 3000` over-warns: 24 km2 of the 33.5 is a kilometres-wide cell
  drawn around ground that was already inside the footprint. Conservative for
  an evacuation map, wrong as an area estimate. It is one constant in
  `goes.py`; the file also carries a per-pixel `Area` if the edge ever needs
  to be better than a single number.
- **The wind direction flipped**, 270 (toward west) to 86 (toward east), which
  is the difference between evacuating the right side of a fire and the wrong
  one. Almost all of that is the seven hours, not the model: a stale morning
  forecast against an afternoon upslope reversal in a Sierra canyon.

Not measured: whether GOES seeding improves IoU. It cannot be tested the way
the ablation above was -- the SP archive lags NRT by two months, so a replay
fire has no latency to remove. Doing it honestly means replaying GOES frames
from the same archive, which is a separate piece of work.

## Rothermel, and what its validation does and does not cover

`rothermel.py` is the Rothermel 1972 / Albini 1976 surface spread model, added
to give the MAGI ensemble a member that is not a reparameterization of
`spread.py`. It exists because the three magi share one kernel, which is why
the ensemble has never beaten its best member -- correlated members cannot
draw an error bar. It also has **no fitted R0**, which is the failure the
Palisades windows above measured.

Pyretechnics was the first choice and cannot be installed here: it wants
Python ~=3.11 against this venv's 3.12.6, numpy ~=1.26.2 against 2.5.3,
rasterio ~=1.4.3 against 1.5.1, and builds from a Cython sdist. Porting the
equations was cheaper than migrating a venv two other people are working in.

### Validated

- **Every fuel model parameter, against the primary source.** All 40 Scott &
  Burgan models' 1-hr, 10-hr, 100-hr, live herbaceous and live woody loads,
  all three SAV ratios, bed depth and dead extinction moisture were compared
  value by value against RMRS-GTR-153 table 7. All match.
- **One real bug, found that way.** `HEAT_CONTENT` was hardcoded at 8000
  Btu/lb with a comment asserting every model used it. **GR6 is 9000**, alone
  in the set. Now `HEAT_CONTENT_BY_MODEL`, and pinned by a test.
- **Characteristic SAV and packing ratio, against the published per-model
  pages.** 39 of the 40 agree to 0.0-0.1%. This is the check that matters for
  the implementation rather than the inputs: it exercises the surface-area
  weighting and the dynamic curing transfer.
- **Equation forms, against RMRS-GTR-371.** Q_ig, epsilon, the C/B/E wind
  coefficients, the moisture and mineral damping coefficients, propagating
  flux ratio, packing ratio and net fuel load all read back verbatim.

### The one disagreement, left standing

GS4 computes to a characteristic SAV of 1631 against the 1674 its GTR-153 page
publishes, a 2.6% gap. Characteristic SAV telescopes to
`sum(sigma^2 w) / sum(sigma w)`, which is invariant to how load is split
between the dead and live categories, so curing cannot explain it; the packing
ratio and fine fuel load on that same page both agree with our loads, which
rules the loads out. No value of the live woody SAV in the published set
reproduces 1674 either. Recorded as a known difference and pinned by a test.
Bending one model's inputs to hit one published number is the kind of fit
`validate.py` exists to catch.

### Spread rates, against the BehavePlus core

Done, and it found two bugs. BehavePlus itself is a Windows GUI application,
but its computational core ships as `pyrothermel` on PyPI with a cp312
Windows wheel -- the actual Behave C++ engine, callable from Python. Installed
to a scratchpad with `pip --target`, never into `.venv`.

All 40 models were run through both at matched midflame wind, matched
moisture and zero slope. Starting point: **this module was 0.43-0.72x the
reference**, median 0.495.

- **Bug 1: three size-class bins instead of six.** Net fuel loading bins by
  SAV, and the 10-hr and 100-hr classes were sharing a bin, so they shared a
  weight. That over-weights coarse fuels: up to +73% on the litter models with
  the heaviest 100-hr loads (TL4, TL7, SB1), while the 1-hr-dominated models
  (TL8, TL9, SB3) were untouched -- which is how it stayed hidden. Six bins
  cut the spread of disagreement from 0.39-0.72 to 0.39-0.49.
- **Bug 2: curing was a free parameter.** It defaulted to 1.0, moving every
  blade of grass into the dead pool at 6% moisture, and ran the grass models
  up to 60% fast. It is now derived from live herbaceous moisture the way the
  reference does it: green at 120%, fully cured at 30%, linear between. One
  fewer knob.
- **The mineral damping coefficient is applied. It previously was not, on a
  reason that turned out to be false.** Rothermel gives eta_s =
  0.174 S_e^-0.19, which is 0.4174 at S_e = 0.01 -- a factor of 2.4 on
  reaction intensity. This module omitted it, recording that the reference
  does not appear to apply it either. The reference does apply it.
  `surfaceFireReactionIntensity.cpp` in firelab/behave computes
  `etaS_[i] = 0.174 / pow(weightedSilica[i], 0.19)`, caps it at 1.0, and
  multiplies it into `reactionIntensityForLifeState_[i]`; and
  `surfaceFuelbedIntermediates.cpp` builds its weighted load from
  `loadDead_[i] * (1.0 - totalSilicaContent_)`. Both corrections, exactly as
  Rothermel (1972) and Albini (1976) give them. The coefficient is now in.

  What is still unexplained is the arithmetic that justified leaving it out:
  that reproducing the reference's TL8 reaction intensity with eta_s in place
  needs a net load of 0.578 lb/ft2 against TL8's total oven-dry load of 0.381.
  Gamma-prime was checked two ways and is not the culprit. The likeliest
  explanation is a mismatched comparison setup, but the setup is not on disk
  and the check cannot be repeated. Two published sources agreeing outweigh
  one unreproducible internal reconciliation, which is why the code follows
  them -- but treat this as open, not settled.

**WITHDRAWN: the "every one of the 40 models agrees with the BehavePlus core
to a constant 1.029, range 1.028-1.030" result.** It was measured with mineral
damping omitted, on the reasoning disproved above, and there is no reference
rate table or runnable comparison checked into this repository to re-measure
it against. It is not adjusted, scaled or re-derived here -- it is removed.

What survives from that work and is still checked: every load, SAV, depth and
extinction moisture against GTR-153 table 7, and characteristic SAV, bulk
density and packing ratio against the published per-model pages.

Re-establishing an agreement figure means committing a reference rate table
and the script that compares against it. Until then, quote no ratio. And the
old caveat still stands twice over: agreement with BehavePlus would validate
the implementation, never the physics.

## Ground truth, and why the absolute numbers are low

> **The ablation was re-measured on 2026-09-20** after the audit fixes
> (midnight-crossing truth, true simulated horizon, grid-vs-true north).
> Current growth IoU is in `validate.py`'s docstring; every number moved and
> no conclusion did. Any other IoU in this document that is not marked as
> re-measured still predates the fixes -- check before quoting it.

Truth is the union of FIRMS detections up to the validation time, not a NIFC
perimeter. A detection is an *actively burning* pixel.

The usual statement of the limitation -- that cells which burned and cooled
drop out -- is not quite right here, and saying it that way oversells the
problem in one direction while hiding a real one. `validate.observed()`
accumulates every detection up to the validation time, so a cell that burned
and cooled is still in the mask that caught it burning. What is genuinely
missed is fire that never coincided with an overpass at all. The footprint
still understates burned area and absolute IoU is still pessimistic; the
reason is coverage, not cooling.

The ablation is a FAIR comparison -- every configuration meets the same
imperfect mask -- but that is not the same as an unbiased one. A truth mask
built from 375 m detection pixels can systematically favour one footprint
shape over another, and the configurations differ precisely in shape. Shared
bias makes the contest even; it does not prove the winner would still win
against a perfect mask.

## Open, deliberately not started

- **`contracts/` is still empty**, though `AGENTS.md` and `demo_data/README.md`
  both point teammates at it. `backend/fire/contract.py` is the checkable
  version, proposed for that directory once the team agrees -- shared, so not
  moved unilaterally.
- **GOES seeding is not validated against IoU**, for the reason above. The
  `PIXEL_M` constant is the open knob.
- ~~**No HTTP endpoint exists** anywhere in the repo.~~ Out of date: the API
  layer landed and this note did not move with it. `backend/main.py` serves
  `/fire`, `/fires`, `/palisades` and the replay frames, with the TTL cache
  this note asked for in `backend/api/fire_service.py`. Do not repeat the old
  sentence in a pitch -- it was true for about a day.

## Session log

Grouped from commit history, oldest first. Two sessions ran in parallel on
2026-09-19 -- the model/validation track and the MAGI ensemble track -- which is
why `magi.py` appears inside a milestone-9 commit that used `git add -A`. If a
file's history looks like someone else touched it mid-change, that is why.

| work | commits | what it settled |
|---|---|---|
| scaffold | `75844f7`, `8cae7a7` | Python 3.12 venv, pinned geospatial deps, agent rules. A hand-drawn `demo_data/risk_demo.json` shipped first so the routing and map teammates were never blocked on the real model. |
| data layers | `bd3d182`, `2bb78d9` | FIRMS hotspots, live NRT and SP archive, disk-cached. LANDFIRE fuel clipped and resampled by the image service, so no national raster is ever downloaded. |
| the model | `9ff6c01`, `dd07103`, `6ce93ed` | Arrival-time Dijkstra rather than a stepped automaton, so the bands nest by construction. Then the full contract payload with wind and fuel, then directional F_slope. |
| replay | `c51f5a0` | T0/+1h/+3h/+6h frames, each re-seeded from whatever satellite pass was newest at that hour, so the demo shows observation staleness and not just fire growth. |
| validation | `a7acf52` | IoU against the FIRMS footprint, each variant calibrated separately. Negative result: fuel and slope do not improve IoU on the Camp Fire. |
| overlay | `40bcb40` | `demo_data/fuel_overlay.png` for the map. Also swept in the first `magi.py` from the parallel session. |
| second fire | `067c9b0` | Dixie's first week tested the regime explanation and killed it. One positive result: slope earns its place at short range on steep ground. |
| contract | `36281b2` | `contract.py`. Lon/lat order and cumulative nesting are geometric, so no JSON schema expresses them. `spread.risk_payload()` now returns through `check()`. |
| docs | `509d4ba`..`11b996a` | `README.md` is orientation and commands, this file is the evidence, `AGENTS.md` is the rules. |
| MAGI ensemble | `6f1a812` | `magi.py` and `tests/test_magi.py`, improved and contract-guarded. Full summary in `MAGI.md`. |
| test gaps, and the merge | `cca7d28`.. | `nws.py` had no tests; the FROM/TOWARD flip and the two parsing traps are pinned now, and a negative peak-window index near midnight UTC was found on the way. `test_contract.py` now checks `risk_replay.json` too, not just the hand-drawn fake. Then the branch was merged to `main`, which until this point held nothing but a one-line README, and a repo-root `AGENTS.md` was added so the other two tracks' agents stay out of `backend/fire/`. |

### What the MAGI track settled

- Three dispositions -- calibrated, protective, sceptic -- over one shared scene.
  Consensus is an order statistic, not a vote loop, so ADVISORY (1 of 3),
  MAJORITY (2 of 3, shipped) and CONFIRMED (unanimous) nest for free.
- **The ensemble does not beat the best single model** on either fire, in any of
  four scoring windows. It is kept for the ADVISORY-to-CONFIRMED gap, which is
  the only error bar this engine can honestly draw -- not for accuracy.
- ADVISORY appearing to win three of four windows is the same detection-mask
  size bias recorded above: at +1.7 h the ranking is exactly the ranking of
  predicted area, biggest first.
- **Rejected knobs, do not re-add.** A wind veer for BALTHASAR-2 (moved its rank
  share by 2 points and the advisory footprint by -2 km2) and dropping fuel
  entirely for CASPER-3 (drew the advisory fringe across a reservoir).
