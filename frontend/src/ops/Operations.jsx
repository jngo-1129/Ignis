import { useEffect, useMemo, useState } from 'react'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-semi-condensed/500.css'
import '@fontsource/barlow-semi-condensed/600.css'
import Nearby from './Nearby'
import OpsMap from './OpsMap'
import PlanPanel from './PlanPanel'
import RouteCard from './RouteCard'
import Timeline from './Timeline'
import { FIRE_BANDS } from './constants'
import { blockedStretches, sameLine } from './geo'
import './ops.css'

const PENDING = { state: 'pending' }
const NONE = []
// South of Paradise: the planner picks Chico until 1:30 PM, then Oroville
// as risk grows over that road, and by 3:30 PM nothing can be reached.
const START = { lat: 39.6637, lon: -121.6054 }
const LEGEND = [...FIRE_BANDS.toReversed().map(({ key, label, color }) => [key, label, color]),
  ['detections', 'Satellite detections', '#fff0bf'], ['route', 'Route', '#7fe3ff'], ['shelters', 'Shelters', '#e8eef2'], ['fuel', 'Vegetation', '#7cb342']]
const BASEMAPS = [['satellite', 'Satellite'], ['terrain', 'Terrain'], ['none', 'No basemap']]

async function read(url, init) {
  const response = await fetch(url, init)
  const body = await response.json()
  if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `Request failed (${response.status}).`)
  return body
}

// One request plans every time. The backend says for each whether it found a
// route or looked and found none; a failed request is neither, and must never be
// shown as "no way out".
async function planAll(api, origin, household, count, signal) {
  const failed = message => Array(count).fill({ state: 'failed', message })
  try {
    const response = await fetch(`${api}/camp/plan`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, household }) })
    const body = await response.json()
    if (!response.ok || body.results.length !== count) return failed(typeof body.detail === 'string' ? body.detail : `The planner returned ${response.status}.`)
    return body.results.map(({ status, plan, detail }) => status === 'route'
      ? { state: 'route', plan, route: plan.routes[0], smokeChecked: household.respiratory_sensitive } : { state: 'none', message: detail })
  } catch (error) {
    if (error.name === 'AbortError') return null
    return failed(`Could not reach the planner at ${api}.`)
  }
}

export default function Operations({ api, nav }) {
  const [base, setBase] = useState(null)
  const [error, setError] = useState(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [origin, setOrigin] = useState(START)
  const [household, setHousehold] = useState({ occupants: 1, accepts_pets: false, wheelchair_accessible: false, respiratory_sensitive: false })
  const [planned, setPlanned] = useState(null)
  const [layers, setLayers] = useState({ current: true, h1: true, h3: true, h6: true, detections: true, route: true, shelters: true, fuel: false })
  const [basemap, setBasemap] = useState(import.meta.env.VITE_OFFLINE === 'true' ? 'none' : 'satellite')
  const [tileError, setTileError] = useState(false)
  const [resetKey, setResetKey] = useState(0)

  useEffect(() => {
    read(`${api}/camp`).then(async ({ shelters, times }) => setBase({ shelters,
      fires: await Promise.all(times.map(({ key }) => read(`${api}/camp/fire/${key}`))) })).catch(failure => setError(failure.message))
  }, [api])

  const count = base?.fires.length ?? 0
  // Every time is planned together, so the timeline can show when the way out
  // closes before anyone drags to it.
  useEffect(() => {
    if (!count) return
    const control = new AbortController()
    planAll(api, origin, household, count, control.signal).then(answer => {
      if (answer && !control.signal.aborted) setPlanned(answer)
    })
    return () => control.abort()
  }, [api, origin, household, count])

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (index < count - 1) setIndex(index + 1)
      if (index >= count - 2) setPlaying(false)
    }, 1600)
    return () => clearTimeout(timer)
  }, [playing, index, count])

  // Frame the first plan once it arrives.
  const settled = base && planned
  const [framed, setFramed] = useState(false)
  if (settled && !framed) { setFramed(true); setResetKey(resetKey + 1) }

  const replan = apply => value => { setPlanned(null); apply(value) }
  const results = planned ?? NONE
  const result = results[index] ?? PENDING
  const fire = base?.fires[index]

  // The latest earlier frame that had a route, and what the fire has done to it.
  const { previous, cuts } = useMemo(() => {
    const settled = result.state === 'route' || result.state === 'none'
    const from = settled ? results.findLastIndex((item, i) => i < index && item.state === 'route') : -1
    if (from < 0 || !fire) return { previous: null, cuts: [] }
    const line = results[from].route.geometry.coordinates
    const same = result.state === 'route' && sameLine(line, result.route.geometry.coordinates)
    return { previous: { index: from, route: results[from].route, line, same }, cuts: same ? [] : blockedStretches(line, fire) }
  }, [results, result, index, fire])

  if (!base) return <div className="ops ops-boot"><header className="ops-bar"><b className="ops-brand">ignis</b>{nav}</header>
    {error ? <div role="alert"><h1>The fire data did not load</h1><p>{error}</p><p>Start the backend at {api}, then reload this page.</p></div>
      : <p>Loading the Camp Fire replay…</p>}</div>

  const { summary } = fire
  const focus = results.flatMap(item => item.route?.geometry.coordinates ?? [])
  const goalId = result.plan?.destination.id
  const togglePlay = () => {
    if (!playing && index === count - 1) setIndex(0)
    setPlaying(!playing)
  }
  return <div className="ops">
    <Nearby api={api} />
    <OpsMap frame={index} fire={fire} layers={layers} basemap={basemap} origin={origin} shelters={base.shelters} goalId={goalId}
      route={result.route?.geometry.coordinates} ghost={previous && !previous.same ? previous.line : null} cuts={cuts}
      onPick={({ lat, lng }) => replan(setOrigin)({ lat, lon: lng })} focus={focus.length ? focus : null} resetKey={resetKey} onTileError={() => setTileError(true)} />

    <header className="ops-bar"><b className="ops-brand">ignis</b>{nav}
      <p className="ops-notice">Camp Fire replay from 2018. Not live.</p></header>

    <PlanPanel origin={origin} onOrigin={replan(setOrigin)} household={household} onHousehold={replan(setHousehold)}
      shelters={base.shelters} fire={fire} goalId={goalId} />

    <dl className="ops-conditions">
      <div><dt>Wind toward {summary.primary_spread_direction}</dt><dd><svg viewBox="0 0 20 20" aria-hidden="true" style={{ transform: `rotate(${summary.wind_toward_deg}deg)` }}><path d="M10 2v16M10 2 5 8M10 2l5 6" /></svg>{Math.round(summary.wind_speed_kmh)} <small>km/h</small></dd></div>
      <div><dt>Fire now, modeled</dt><dd>{Math.round(summary.area_km2.current)} <small>km²</small></dd></div>
      <div><dt>Could reach in 6 h</dt><dd>{Math.round(summary.area_km2.h6)} <small>km²</small></dd></div>
    </dl>

    <RouteCard result={result} previous={previous} fires={base.fires} cut={cuts.length > 0} />

    <div className="ops-foot">
      <div className="ops-legend" role="group" aria-label="Map layers">
        {LEGEND.map(([key, label, color]) => <button type="button" key={key} aria-pressed={layers[key]} onClick={() => setLayers(current => ({ ...current, [key]: !current[key] }))}><i style={{ '--key': color }} className={`key-${key}`} />{label}</button>)}
        <select aria-label="Basemap" value={basemap} onChange={event => { setTileError(false); setBasemap(event.target.value) }}>{BASEMAPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <button type="button" onClick={() => setResetKey(resetKey + 1)}>Recenter</button>
      </div>
      {tileError && basemap !== 'none' && <p className="ops-tile-error" role="status">Some basemap tiles did not load. Fire and route layers are unaffected.</p>}
      <Timeline index={index} onIndex={next => { setPlaying(false); setIndex(next) }} playing={playing} onPlay={togglePlay} fires={base.fires} results={results} />
      <p className="ops-disclaimer">Experimental decision-support tool. Follow official evacuation orders if they differ. Colored areas are modeled risk regions.</p>
    </div>
  </div>
}
