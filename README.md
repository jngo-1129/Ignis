# Ignis

**Wildfire spread projection and evacuation routing, built in a weekend at VTHacks 14 (September 2026).**

Ignis turns satellite fire detections, wind, fuel, and terrain into maps of where a fire could spread in the next 1, 3, and 6 hours, then plans evacuation routes that avoid the danger.

![Evacuation map replaying the 2018 Camp Fire, with a route from Paradise to a shelter in Chico](docs/evacuation-map.png)

*The evacuation map, replaying the 2018 Camp Fire on real roads, with shelters that opened that day.*

<details><summary>On a phone</summary>

<img src="docs/evacuation-map-phone.png" width="300" alt="The evacuation map at phone size">

</details>

> Experimental project. Not for real evacuations. Always follow official orders.

## What it does

- **Projects fire spread** at 1, 3, and 6 hours, using live NASA FIRMS and GOES detections, HRRR wind, and LANDFIRE fuel and terrain data.
- **Finds active fires nationwide** across the contiguous U.S. and projects spread for the 12 highest-ranked ones on one live map.
- **Plans evacuation routes** over OpenStreetMap road networks for two California areas (Paradise and Pacific Palisades), weighing travel time against fire exposure, and smoke exposure for people with respiratory conditions. Demo shelters are fictional.
- **Answers questions in plain language** with an AI assistant that gets its routes, times, and distances from the same router.

## How the spread model works

The map is treated as a grid where each cell has a travel time for fire, based on the hourly wind and humidity forecast, slope, how hot the fire edge is burning, and what cannot burn. Dijkstra's algorithm finds the earliest time fire could reach every cell. One run gives all three time bands, so the 1-hour area always sits inside the 3-hour area, and the 3-hour inside the 6-hour.

Details: [backend/fire/README.md](backend/fire/README.md)

## How well does it work?

We replayed 123 U.S. wildfires from 2024 to 2026 that were not used to tune the model: 400 forecasts of about 12 hours each. Scores are growth IoU, the overlap between predicted and observed new burn area (higher is better).

| Model | Average score | Growth caught | Area drawn vs. burned | Ignis scores higher on |
|---|---|---|---|---|
| **Ignis** | **0.167** | 51% | 2.0x | |
| Rothermel + ellipse | 0.129 | 61% | 5.0x | 91 of 123 fires |
| A plain circle | 0.125 | 61% | 4.7x | 95 of 123 fires |
| Our build of the standard elliptical model | 0.116 | 68% | 6.5x | 94 of 123 fires |

On ten large, well-known fires, Ignis scores 0.229 against 0.136 for the elliptical model.

![Ignis comparing its projection with the 2025 Palisades Fire](docs/palisades-view.png)

*The model accuracy page: four forecasts of the 2025 Palisades Fire against what satellites saw burn.*

Most of the gain comes from using satellite data better: spreading only from the edge that is burning now, and faster where it burns hotter.

**Limits:** 0.167 is a modest overlap, and Ignis misses about half of the new growth. The other models catch more by drawing much larger areas. The 1-hour and 3-hour bands are untested, because satellites pass about every 12 hours. The rivals are our own implementations, not commercial products.

Details and how to reproduce: [FINDINGS.md](backend/fire/FINDINGS.md)

## Run it

Needs Python 3.12 and Node.js. The demo works offline with no API keys.

```bash
# backend, from the repo root
pip install -r requirements.txt
uvicorn backend.main:app --reload

# frontend, in a second terminal
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. API docs are at http://localhost:8000/docs.

Optional features need keys. Copy `.env.example` to `.env` and fill in what you want:

| Variable | Turns on |
|---|---|
| `FIRMS_MAP_KEY` | Live fires and the national map |
| `ANTHROPIC_API_KEY` | AI assistant |
| `TIGERDATA_URL` | Fire history charts (load the data once with `python -m backend.api.timeseries seed`) |

Run the tests with `python -m pytest`.

## Built with

Python, FastAPI, React, Leaflet, NetworkX, Shapely, and TimescaleDB.

## Team

| | Main area |
|---|---|
| [@jngo-1129](https://github.com/jngo-1129) (Justin Ngo) | Fire spread engine, weather data, validation, national map |
| [@tscar43](https://github.com/tscar43) | Backend and evacuation routing |
| [@daniell05vt](https://github.com/daniell05vt) | Frontend |

Built with AI-assisted development (Claude Code).

## More docs

[API guide](backend/api/README.md) · [Fire engine](backend/fire/README.md) · [Demo data](demo_data/README.md) · [Notes for coding agents](AGENTS.md)
