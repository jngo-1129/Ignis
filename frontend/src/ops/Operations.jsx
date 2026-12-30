import { useEffect, useMemo, useState } from 'react'
import Bar from './Bar'
import Boot from './Boot'
import Conditions from './Conditions'
import Legend from './Legend'
import Nearby from './Nearby'
import OpsMap from './OpsMap'
import PlanPanel from './PlanPanel'
import RouteCard from './RouteCard'
import Timeline from './Timeline'
import { FIRE_BANDS, FIRST_BASEMAP } from './constants'
import { blockedStretches, sameLine } from './geo'

const PENDING = { state: 'pending' }
const NONE = []
// South of Paradise: the planner picks Chico until 1:30 PM, then Oroville
// as risk grows over that road, and by 3:30 PM nothing can be reached.
const START = { lat: 39.6637, lon: -121.6054 }
const LEGEND = [...FIRE_BANDS.toReversed().map(({ key, label, color }) => [key, label, color]),
  ['detections', 'Satellite detections', '#fff0bf'], ['route', 'Route', '#7fe3ff'], ['shelters', 'Shelters', '#e8eef2'], ['fuel', 'Vegetation', '#7cb342']]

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
  const [basemap, setBasemap] = useState(FIRST_BASEMAP)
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

  if (!base) return <Boot api={api} nav={nav} error={error} title="The fire data did not load" loading="Loading the Camp Fire replay…" />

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

    <Bar nav={nav} notice="Camp Fire replay from 2018. Not live." />

    <PlanPanel origin={origin} onOrigin={replan(setOrigin)} household={household} onHousehold={replan(setHousehold)}
      shelters={base.shelters} fire={fire} goalId={goalId} />

    <Conditions wind={{ name: summary.primary_spread_direction, degrees: summary.wind_toward_deg, kmh: summary.wind_speed_kmh }}
      facts={[['Fire now, modeled', Math.round(summary.area_km2.current), 'km²'], ['Could reach in 6 h', Math.round(summary.area_km2.h6), 'km²']]} />

    <RouteCard result={result} previous={previous} fires={base.fires} cut={cuts.length > 0} />

    <div className="ops-foot">
      <Legend items={LEGEND} layers={layers} onLayers={setLayers} basemap={basemap} onBasemap={next => { setTileError(false); setBasemap(next) }}
        tileError={tileError} onRecenter={() => setResetKey(resetKey + 1)} />
      <Timeline index={index} onIndex={next => { setPlaying(false); setIndex(next) }} playing={playing} onPlay={togglePlay} fires={base.fires} results={results} />
      <p className="ops-disclaimer">Experimental decision-support tool. Follow official evacuation orders if they differ. Colored areas are modeled risk regions.</p>
    </div>
  </div>
}
