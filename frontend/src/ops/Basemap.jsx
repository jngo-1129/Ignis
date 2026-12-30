import { Pane, TileLayer } from 'react-leaflet'
import { LABELS, TILES } from './constants'

/** Dimmed ground plus one set of labels, `roads` or `places`. */
export default function Basemap({ kind, labels, onTileError }) {
  const tiles = TILES[kind]
  return <>
    {tiles && <TileLayer key={kind} url={tiles.url} attribution={tiles.credit} maxNativeZoom={tiles.native} eventHandlers={{ tileerror: onTileError }} />}
    <Pane name="labels" className="ops-labels" style={{ zIndex: 340, pointerEvents: 'none' }}>
      {tiles && <TileLayer url={LABELS[labels]} maxNativeZoom={18} />}
    </Pane>
  </>
}
