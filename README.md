# Ignis

**Wildfire spread projection and evacuation routing, built in a weekend at VTHacks 14 (September 2026).**

Ignis turns satellite fire detections, wind, fuel, and terrain into maps of where a fire could spread in the next 1, 3, and 6 hours, then plans evacuation routes that avoid the danger.

![Ignis comparing its projection with the 2025 Palisades Fire](docs/palisades-view.png)

> Experimental project. Not for real evacuations. Always follow official orders.

## What it does

- **Projects fire spread** at 1, 3, and 6 hours, using live NASA FIRMS and GOES detections, HRRR wind, and LANDFIRE fuel and terrain data.
- **Finds active fires nationwide** across the contiguous U.S. and projects spread for the 12 highest-ranked ones on one live map.
- **Plans evacuation routes** over OpenStreetMap road networks for two California areas (Paradise and Pacific Palisades), weighing travel time against fire exposure, and smoke exposure for people with respiratory conditions. Demo shelters are fictional.
- **Answers questions in plain language** with an AI assistant that gets its routes, times, and distances from the same router.

## How the spread model works

The map is treated as a grid where each cell has a travel time for fire, based on wind, fuel, and slope. Dijkstra's algorithm finds the earliest time fire could reach every cell. One run gives all three time bands, so the 1-hour area always sits inside the 3-hour area, and the 3-hour inside the 6-hour.

Details: [backend/fire/README.md](backend/fire/README.md)

## How well does it work?

We replayed the 2025 Palisades Fire and compared Ignis with our own implementation of the standard elliptical fire model. Scores are growth IoU, the overlap between predicted and observed new burn area (higher is better).

| Window | Ignis | Elliptical model |
|---|---|---|
| Held out 1 (+10.9 h) | 0.128 | **0.176** |
| Held out 2 (+12.0 h) | 0.346 | **0.429** |
| Held out 3 (+10.9 h) | **0.370** | 0.274 |
| **Average** | **0.28** | **0.29** |

**The two performed about the same.** Ignis won one of three held-out windows. An earlier comparison showed Ignis winning every time, but we found that the baseline was using the wrong wind data, fixed it, and corrected the result.

**Limits:** this is one fire and three test windows, and satellite detections understate the true burned area.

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
