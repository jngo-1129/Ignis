# Ignis frontend

Daniel owns this implementation under the frontend / AI-agent role brief. Start with `npm install`, then `npm run dev` from this directory. `npm run build` produces `dist/`; `npm run lint` checks the source.

## Milestones

1. Implemented: Leaflet map centered on Concow / Paradise.
2. Implemented: fire data fetched from the backend's `GET /fire` (demo mode by default, which serves `../demo_data/risk_demo.json`), cumulative bands rendered h6 → h3 → h1 → current, hotspots, wind, fuel overlay, layer toggles, legend and observation timestamps.
3. Implemented: route comparison using routes from `POST /plan`, calculated over a cached OpenStreetMap road network. The demo fire and shelters are fictional. The earlier fixture, `src/data/plan-demo.json`, is no longer imported.
4. Implemented: backend integration. `src/App.jsx` calls `/fire` and `/plan` at `http://localhost:8000`, or at `VITE_API` if set. The request contract is in `../backend/api/README.md`.
5. Implemented: chat (`src/components/EvacuationChat.jsx`), connected to `POST /chat`. The assistant plans through the backend's `/plan` tool, and the map draws the route it returns. Needs `ANTHROPIC_API_KEY` on the backend.
6. Implemented: stepped replay of the 2025 Palisades Fire (`src/components/PalisadesView.jsx`).
7. Not implemented: editable chips for extracted household details, and a view for the Camp Fire frames served by `GET /scenario/{t}`.

## Evacuation map

The default view, in `src/ops/`: a full-screen map with the planner on the left,
the route on the right and a timeline below. It uses only the 2018 Camp Fire
replay (`GET /camp`, `GET /camp/fire/{key}`, `POST /camp/plan`): twelve times
from 10:30 AM to 4:00 PM, the 2018 road network and shelters that opened that
day. The hand-drawn demo is on the Assistant page.

- Every time is planned in one request, so the timeline shows when the way out
  closes. The slider lands on those times and never interpolates.
- `Route changed` says why. It names the fire only when the earlier route
  crosses the current footprint or the 1-hour region, checked in `geo.js`.
  Otherwise the new route only scores better, and the card says that.
- Only a time the planner answered with `status: none` is shown as no way out. A
  failed request is shown as a planner fault.
- `Use my location` (`Nearby.jsx`) is live, not part of the replay: it sends the
  browser's position to `POST /nearby`. Browsers only share location with https
  pages or localhost, so a phone needs the site served over https.
- The vegetation layer covers the older, smaller Paradise area only.
- Geometry checks: `node --test src/ops/geo.test.js`.

## The other three pages

All four pages share one design, in `src/ops/`: a full-screen map (`Basemap`)
with a top bar (`Bar`), floating panels, wind and area figures (`Conditions`)
and a map key that also switches layers (`Legend`). `ops.css` is the only
stylesheet. Warm colors always mean fire. Below 1000 px the panels stack.

- **Assistant** (`AssistantView.jsx`): the chat beside the hand-drawn practice
  fire, using the evacuation map's own `OpsMap` and `RouteCard`. On a phone the
  chat comes before the map. The Camp Fire growth chart needs the optional
  history database and says so when it is missing.
- **Model accuracy** (`PalisadesView.jsx`): the 2025 Palisades Fire in four
  passes. The strip along the bottom scores every pass on one scale and picks
  the pass on the map. Scores from a fitted model are hatched and say `fitted`.
  Model colors are set in `palisades.js`; the ones in the payload suit a white
  page.
- **Live US fires** (`NationalView.jsx`): below.

## Live US fires

Draws `GET /fires`: the highest-ranked fires burning now, each with the same
cumulative bands as the evacuation map. Markers are sized by the fire's reported
acreage, satellite detections are colored by how old they are, and every time
reads as "7 h ago" with the exact UTC time on hover. Most small fires have no
official record, so their coordinates stand in for a name. Selecting a fire sets
`?fire=<id>` and the tab title, so a link opens on that fire.

`/fires` is fetched on first open rather than on mount — it is a live run over
the whole country and takes up to a minute cold, then ~10 s behind the API's
15-minute cache. Stamps are UTC here, not Pacific: the view spans four time
zones and UTC is the clock the satellite passes report in. Payload shape is in
`../demo_data/README.md`.

## Offline preview

Run `VITE_OFFLINE=true npm run dev` or `VITE_OFFLINE=true npm run build` to disable external map tiles by default. The backend must be running locally; it serves the demo fire and routes without internet access. The fuel overlay is bundled with the frontend. The `No basemap` choice in the map key also turns tiles off. No map imagery is bundled: fire and route layers stay on a plain background offline, and failed tiles show a notice.

The demo is explicitly fictional, shows dated observations in Pacific time, and must not be used for navigation. Household details typed into the chat go to the backend, which sends them to Anthropic to generate a reply. The frontend holds no API keys and stores nothing. Basemap tiles, when enabled, come from Esri.

## Integration handoff

`AssistantView` takes the `fire` and `plan` payloads as the backend sends them. Do not silently fall back to fictional routes when live requests fail. Shelters are drawn at the coordinates in the plan. Fuel bounds use Leaflet `[lat, lon]` order; all route/fire geometry remains GeoJSON `[lon, lat]`.
