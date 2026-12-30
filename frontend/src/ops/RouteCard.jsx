import { clock } from './constants'
import { roadNames } from './geo'

const REASONS = [
  [/outside the cached road network/, 'That point is off the road map', 'Pick a point near a street in Paradise, Magalia, Concow or Butte Creek Canyon.'],
  [/inside the modeled current fire/, 'This location is in the fire', 'The model puts this point inside the area burning now.'],
  [/inside the modeled 1-hour/, 'Fire could be here within the hour', 'This point is inside the 1-hour risk region, so the planner will not route from it.'],
  [/access to the road network intersects/, 'The nearest road is cut off', 'Reaching it means crossing the fire or the 1-hour risk region.'],
  [/No reachable shelter/, 'No way out', 'No shelter that fits this household can be reached without crossing the fire or the 1-hour risk region.'],
]

const km = value => `${value.toFixed(1)} km`

function Limits({ warnings }) {
  return <details className="ops-limits"><summary>What this route leaves out ({warnings.length})</summary>
    <ul>{warnings.map(text => <li key={text}>{text}</li>)}</ul></details>
}

export default function RouteCard({ result, previous, fires, cut, children }) {
  if (result.state === 'pending') return <section className="ops-panel ops-route-card" aria-busy="true"><h2>Finding a way out…</h2><p>Checking every road against the fire at this time.</p></section>

  if (result.state === 'failed') return <section className="ops-panel ops-route-card" role="alert">
    <h2>Route planner unavailable</h2><p>{result.message}</p><p>This is a service problem. It does not mean there is no way out.</p></section>

  if (result.state === 'none') {
    const [, title, body] = REASONS.find(([pattern]) => pattern.test(result.message)) ?? [null, 'No route found', result.message]
    return <section className="ops-panel ops-route-card is-none" aria-live="polite">
      <h2>{title}</h2>
      <p>{body}</p>
      {previous && <p>The last route was at <strong>{clock(fires[previous.index].replay.at)}</strong>. {cut
        ? 'Fire or the 1-hour risk region now covers part of it, marked on the map.'
        : 'It is dotted on the map.'}</p>}
      <p className="ops-urgent">In real danger, call 911 and follow official orders.</p>
    </section>
  }

  const { route, plan } = result
  const roads = roadNames(route.named_roads)
  const changed = previous && !previous.same
  const before = changed ? new Set(roadNames(previous.route.named_roads)) : null
  const { h3, h6, smoke } = route.exposure_breakdown_km
  const destination = plan.destination
  return <section className="ops-panel ops-route-card" aria-live="polite">
    <p className="ops-to">To {destination.name}</p>
    <h2 className="ops-minutes">{route.travel_time_min.toFixed(1)}<span>min</span><em>{km(route.distance_km)}</em></h2>
    {changed && <p className="ops-changed"><strong>Route changed.</strong> {cut
      ? `Fire or the 1-hour risk region now covers part of the ${clock(fires[previous.index].replay.at)} route.`
      : `The ${clock(fires[previous.index].replay.at)} route is still passable, but this one now scores better on time and fire exposure.`}</p>}
    <ol className="ops-roads">{roads.map(name => <li key={name} className={before && !before.has(name) ? 'is-new' : undefined}>{name}{before && !before.has(name) && <span>new</span>}</li>)}</ol>
    <dl className="ops-facts">
      <div><dt>Inside 3-hour risk</dt><dd>{km(h3)}</dd></div>
      <div><dt>Inside 6-hour risk</dt><dd>{km(h6)}</dd></div>
      <div><dt>In modeled smoke path</dt><dd>{smoke ? km(smoke) : result.smokeChecked ? 'None' : 'Not checked'}</dd></div>
    </dl>
    {children}
    <Limits warnings={plan.warnings} />
  </section>
}
