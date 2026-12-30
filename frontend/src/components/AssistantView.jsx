import { useState } from 'react'
import Bar from '../ops/Bar'
import Conditions from '../ops/Conditions'
import Legend from '../ops/Legend'
import OpsMap from '../ops/OpsMap'
import RouteCard from '../ops/RouteCard'
import { FIRE_BANDS } from '../ops/constants'
import EvacuationChat from './EvacuationChat'
import FireHistory from './FireHistory'

const LEGEND = [...FIRE_BANDS.toReversed().map(({ key, label, color }) => [key, label, color]),
  ['detections', 'Hotspots', '#fff0bf'], ['route', 'Route', '#7fe3ff'], ['shelters', 'Shelter', '#e8eef2'], ['fuel', 'Vegetation', '#7cb342']]
// The chat is wider than the planner, and nothing sits under the conditions.
const PANELS = [[400, 140], [370, 100]]
const NO_CUTS = []
const stamp = value => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }).format(new Date(value))

export default function AssistantView({ api, nav, fire, plan, onPlan, basemap, onBasemap }) {
  const [layers, setLayers] = useState({ current: true, h1: true, h3: true, h6: true, detections: true, route: true, shelters: true, fuel: false })
  const [tileError, setTileError] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const { summary } = fire
  const { destination, origin } = plan
  const route = plan.routes.find(item => item.type === 'recommended') ?? plan.routes[0]
  const other = plan.routes.find(item => item !== route)
  // The planner says so when it steered around smoke; only then was it checked.
  const smokeChecked = plan.warnings.some(text => text.startsWith('Smoke preference applied'))
  return <main className="ops is-short-foot ops-assistant">
    <OpsMap frame={plan.generated_at} fire={fire} layers={layers} basemap={basemap} origin={origin} shelters={[destination]} goalId={destination.id}
      route={route.geometry.coordinates} ghost={other?.geometry.coordinates} cuts={NO_CUTS} panels={PANELS}
      focus={plan.routes.flatMap(item => item.geometry.coordinates)} resetKey={resetKey} onTileError={() => setTileError(true)} />
    <Bar nav={nav} notice="Practice fire near Paradise, drawn by hand. Not real." />

    <EvacuationChat api={api} onPlan={next => { onPlan(next); setResetKey(resetKey + 1) }} />

    <Conditions wind={{ name: summary.primary_spread_direction, degrees: summary.wind_toward_deg, kmh: summary.wind_speed_kmh }}
      facts={[['Fire now', Math.round(summary.area_km2.current), 'km²'], ['Could reach in 6 h', Math.round(summary.area_km2.h6), 'km²']]} />

    <div className="ops-side">
      <RouteCard result={{ state: 'route', route, plan, smokeChecked }}>
        {other && <p className="ops-changed"><strong>Another way, dotted on the map:</strong> {other.travel_time_min.toFixed(1)} min and {other.distance_km.toFixed(1)} km, with {other.exposure > route.exposure ? 'more' : 'no more'} fire risk.</p>}
        <p className="ops-hint">The shelter is made up. {destination.accepts_pets ? 'Takes pets.' : 'No pets.'} {destination.accessible ? 'Wheelchair accessible.' : 'Wheelchair access not confirmed.'}</p>
      </RouteCard>
      <FireHistory api={api} />
    </div>

    <div className="ops-foot">
      <Legend items={LEGEND} layers={layers} onLayers={setLayers} basemap={basemap} onBasemap={next => { setTileError(false); onBasemap(next) }}
        tileError={tileError} onRecenter={() => setResetKey(resetKey + 1)} />
      <p className="ops-disclaimer">Experimental decision-support tool. Follow official evacuation orders if they differ. Hotspots {stamp(fire.data_as_of.firms)}, weather {stamp(fire.data_as_of.weather)}, Pacific.</p>
    </div>
  </main>
}
