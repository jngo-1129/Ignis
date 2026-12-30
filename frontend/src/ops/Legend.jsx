import { BASEMAPS } from './constants'

/** The map key, which is also how layers are switched off. */
export default function Legend({ items, layers, onLayers, basemap, onBasemap, tileError, onRecenter }) {
  return <>
    <div className="ops-legend" role="group" aria-label="Map layers">
      {items.map(([key, label, color]) => <button type="button" key={key} aria-pressed={layers[key]} onClick={() => onLayers({ ...layers, [key]: !layers[key] })}><i style={{ '--key': color }} className={`key-${key}`} />{label}</button>)}
      <select aria-label="Basemap" value={basemap} onChange={event => onBasemap(event.target.value)}>{BASEMAPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <button type="button" onClick={onRecenter}>Recenter</button>
    </div>
    {tileError && basemap !== 'none' && <p className="ops-tile-error" role="status">Some basemap tiles did not load. The layers on top are unaffected.</p>}
  </>
}
