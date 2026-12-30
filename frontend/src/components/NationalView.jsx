import { useState } from 'react'
import { DETECTION_AGES, relative, utc } from '../bands'
import Bar from '../ops/Bar'
import Legend from '../ops/Legend'
import { FIRE_BANDS } from '../ops/constants'
import NationalMap from './NationalMap'
import { coordinates, title } from './incident'

const LEGEND = [...FIRE_BANDS.toReversed().map(({ key, label, color }) => [key, label, color]), ['detections', 'Satellite detections', '#fff0bf']]
const HORIZONS = [['current', 'Now'], ['h1', '1 h'], ['h3', '3 h'], ['h6', '6 h']]
const acres = value => (value ? `${value.toLocaleString()} acres` : null)

function Fact({ label, children }) {
  return children ? <div><dt>{label}</dt><dd>{children}</dd></div> : null
}

/** One fire, in the depth the list cannot hold. */
function FireDetail({ fire, onClear }) {
  const { incident, summary, data_as_of: asOf } = fire
  const most = Math.max(summary.area_km2.h6, 0.1)
  return <section className="ops-panel ops-route-card ops-fire" aria-label="Fire details" aria-live="polite">
    <div className="ops-fire-head"><h2>{title(incident)}</h2><button type="button" onClick={onClear} aria-label="Close fire details">×</button></div>
    <p className="ops-hint">{incident.name ? [incident.place ?? coordinates(incident), incident.agency].filter(Boolean).join(', ') : 'Seen by satellite. No official incident record.'}</p>
    <div className="ops-growth">
      {HORIZONS.map(([key, label]) => <div key={key}><span>{label}</span><i className={`band-${key}`} style={{ width: `${summary.area_km2[key] / most * 100}%` }} /><b>{summary.area_km2[key]} km²</b></div>)}
    </div>
    <p className="ops-hint">Modeled risk area. Each time includes the ones before it. This is not a fire boundary.</p>
    <dl className="ops-facts">
      <Fact label="Reported size">{acres(incident.acres) ?? 'Not reported'}</Fact>
      <Fact label="Contained">{incident.contained_pct == null ? 'Not reported' : `${incident.contained_pct}%`}</Fact>
      <Fact label="Wind">{Math.round(summary.wind_speed_kmh)} km/h toward {summary.primary_spread_direction}</Fact>
      <Fact label="Main fuel">{summary.dominant_fuels.join(', ') || 'Not classified'}</Fact>
    </dl>
    <dl className="ops-facts">
      <Fact label="Last seen by satellite"><span title={utc(asOf.firms)}>{relative(asOf.firms)}</span></Fact>
      <Fact label="Wind data"><span title={utc(asOf.weather)}>{relative(asOf.weather)}</span></Fact>
      <Fact label="Detections">{incident.detections}</Fact>
      <Fact label="Model starts from">{incident.has_perimeter ? 'Official perimeter' : 'Satellite detections'}</Fact>
    </dl>
    <p className="ops-ages">Detection age: {DETECTION_AGES.map(([label, color]) => <span key={label}><i style={{ background: color }} />{label}</span>)}</p>
    {incident.name && <dl className="ops-facts">
      <Fact label="First reported">{incident.discovered && <span title={utc(incident.discovered)}>{relative(incident.discovered)}</span>}</Fact>
      <Fact label="Record updated">{incident.updated && <span title={utc(incident.updated)}>{relative(incident.updated)}</span>}</Fact>
      <Fact label="IRWIN record">{incident.irwin_id?.replace(/[{}]/g, '').slice(0, 8)}</Fact>
    </dl>}
  </section>
}

export default function NationalView({ data, nav, basemap, onBasemap, selected, onSelect }) {
  const [layers, setLayers] = useState({ current: true, h1: true, h3: true, h6: true, detections: true })
  const [tileError, setTileError] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const fire = data.fires.find(item => item.incident.id === selected)
  const excluded = Object.entries(data.excluded ?? {})
  return <main className="ops is-short-foot">
    <NationalMap data={data} layers={layers} basemap={basemap} selected={selected} onSelect={onSelect} resetKey={resetKey} onTileError={() => setTileError(true)} />
    <Bar nav={nav} notice={<span title={utc(data.generated_at)}>Live. Modeled {relative(data.generated_at)}.</span>} />

    <section className="ops-panel ops-fires" aria-labelledby="fires-title">
      <h2 id="fires-title">{data.fires.length} fires forecast</h2>
      <p className="ops-hint">The highest-ranked of {data.incidents_active} active fires seen by satellite. Some are likely farm burns. {data.named_by_wfigs || 'None'} {data.named_by_wfigs === 1 ? 'has' : 'have'} an official record.</p>
      <div className="ops-fires-key" aria-hidden="true"><span>Last seen</span><span>Risk in 6 h</span></div>
      <ul>{data.fires.map(({ incident, summary, data_as_of: asOf }) => <li key={incident.id}>
        <button type="button" aria-pressed={incident.id === selected} onClick={() => onSelect(incident.id === selected ? null : incident.id)}>
          <strong>{title(incident)}</strong><b>{summary.area_km2.h6} km²</b>
          <span>{[incident.name && incident.place, relative(asOf.firms), acres(incident.acres), incident.contained_pct != null && `${incident.contained_pct}% contained`].filter(Boolean).join(', ')}</span>
        </button></li>)}</ul>
      {data.failed.length > 0 && <p className="ops-invalid">{data.failed.length} more {data.failed.length === 1 ? 'fire' : 'fires'} could not be modeled this time: {data.failed.map(item => item.name ?? item.id).join(', ')}.</p>}
      <details className="ops-limits"><summary>What this list leaves out</summary><ul>
        {excluded.length > 0 && <li>Left out this time: {excluded.map(([reason, count]) => `${count} ${reason}`).join(', ')}.</li>}
        <li>Contained fires, records nobody has updated in a week, and industrial heat that burns every night.</li>
        <li>Alaska and Hawaii, which need separate fuel data.</li>
      </ul></details>
      <details className="ops-limits"><summary>Where the data comes from</summary><ul>
        <li>Detections: NASA FIRMS (VIIRS) and NOAA GOES satellites.</li>
        <li>Names, size and containment: NIFC WFIGS. Where an agency has mapped a perimeter, the model starts from it.</li>
        <li>Fuel and terrain: LANDFIRE. Wind: NOAA HRRR.</li>
      </ul></details>
    </section>

    {fire && <FireDetail fire={fire} onClear={() => onSelect(null)} />}

    <div className="ops-foot">
      <Legend items={LEGEND} layers={layers} onLayers={setLayers} basemap={basemap} onBasemap={next => { setTileError(false); onBasemap(next) }}
        tileError={tileError} onRecenter={() => setResetKey(resetKey + 1)} />
      <p className="ops-disclaimer">Experimental decision-support tool. Follow official evacuation orders if they differ. Larger dots are fires with more reported acres.</p>
    </div>
  </main>
}
