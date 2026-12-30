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
day. The hand-drawn demo stays in the scenario view.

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

## Live national view

A second tab, `Live · every US fire`, draws `GET /fires`: every fire currently
burning in the contiguous US, each with the same cumulative bands as the
scenario view. Added by Justin alongside the engine change that produced the
endpoint; the scenario view and its components are untouched apart from the
band palette moving to `src/bands.js` so both maps can import it.

The view is built around the things a fire map has to answer at a glance, and
most of them were borrowed from studying mapofire.com: markers sized by the
fire's reported acreage, satellite detections coloured by how old the
observation is (under 12 h / 12-24 h / over 24 h), every timestamp shown as
"7 h ago" with the absolute UTC stamp on hover, and a detail panel per fire
with status, containment, the modeled +1/+3/+6h areas and a "how fresh is
this" block. Selecting a fire sets `?fire=<id>` and the tab title, so a link
opens on that fire.

The basemap is Esri's Light Gray Canvas, base plus labels. It is desaturated
on purpose -- the risk bands and detections should be the only saturated
things on screen. CARTO's `light_all` would be the obvious choice and now
stamps "API KEY REQUIRED" across every tile, which only shows up in a
screenshot.

`/fires` is fetched on first open rather than on mount — it is a live run over
the whole country and takes up to a minute cold, then ~10 s behind the API's
15-minute cache. Stamps are UTC here, not Pacific: the view spans four time
zones and UTC is the clock the satellite passes report in. Payload shape is in
`../demo_data/README.md`.

## Offline preview

Run `VITE_OFFLINE=true npm run dev` or `VITE_OFFLINE=true npm run build` to disable external map tiles by default. The backend must be running locally; it serves the demo fire and routes without internet access. The fuel overlay is bundled with the frontend. The street basemap checkbox can also disable tiles. There is no bundled street map: overlays remain available on a neutral background offline. Tile failures display a visible notice.

The demo is explicitly fictional, shows dated observations in Pacific time, and must not be used for navigation. Household details typed into the chat go to the backend, which sends them to Anthropic to generate a reply. The frontend holds no API keys and stores nothing. Basemap tiles, when enabled, request OpenStreetMap resources.

## Integration handoff

The map accepts `fire`, `plan`, `layers`, and `basemap` props; the route panel accepts `plan`. These consume the brief's payload shape. Both come from the backend. Do not silently fall back to fictional routes when live requests fail. Shelter map position currently comes from the recommended demo line's endpoint; live shelter coordinates need to be confirmed with Backend. Fuel bounds use Leaflet `[lat, lon]` order; all route/fire geometry remains GeoJSON `[lon, lat]`.

## Browser verification

Checked the rendered map, projected-layer toggle, fuel image overlay, offline notice, both route cards, persistent disclaimer, and a 390 px mobile viewport with no horizontal overflow. Browser console showed no application errors. These checks are not the full demo rehearsals required by milestone 9.
