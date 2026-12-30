import { useState } from 'react'
import { inCollection, isBlocked } from './geo'

function shelterStatus(shelter, { fire, household, goalId }) {
  // Null means nobody recorded it, which is not a no.
  if (household.accepts_pets && shelter.accepts_pets === false) return ['No pets', 'muted']
  if (household.wheelchair_accessible && shelter.accessible === false) return ['No wheelchair access', 'muted']
  const point = [shelter.lon, shelter.lat]
  if (inCollection(point, fire.risk_polygons.current)) return ['In the fire', 'hot']
  if (isBlocked(point, fire)) return ['Risk in 1 h', 'hot']
  return shelter.id === goalId ? ['Your route', 'go'] : ['Clear of fire', 'plain']
}

function parse(text) {
  const [lat, lon] = text.split(/[\s,]+/).map(Number)
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}

export default function PlanPanel({ origin, onOrigin, household, onHousehold, shelters, fire, goalId }) {
  const shown = `${origin.lat.toFixed(4)}, ${origin.lon.toFixed(4)}`
  const [draft, setDraft] = useState(null)
  const [invalid, setInvalid] = useState(false)
  const submit = event => {
    event.preventDefault()
    if (draft === null) return
    const next = parse(draft)
    setInvalid(!next)
    if (next) { onOrigin(next); setDraft(null) }
  }
  const people = household.occupants
  const setPeople = value => onHousehold({ ...household, occupants: Math.min(100, Math.max(1, value)) })
  return <section className="ops-panel ops-plan">
    <h2>Leaving from</h2>
    <form onSubmit={submit}>
      <input type="text" aria-label="Starting point, latitude and longitude" aria-invalid={invalid} value={draft ?? shown}
        onChange={event => setDraft(event.target.value)} onBlur={() => { if (!invalid && draft === shown) setDraft(null) }} />
      <button type="submit" disabled={draft === null}>Set</button>
    </form>
    <p className={invalid ? 'ops-invalid' : 'ops-hint'}>{invalid ? 'Enter latitude and longitude, like 39.7700, -121.6200.' : 'Or click a street on the map.'}</p>

    <h2>Who is leaving</h2>
    <div className="ops-people"><span>People</span>
      <button type="button" aria-label="One fewer person" disabled={people <= 1} onClick={() => setPeople(people - 1)}>−</button>
      <output>{people}</output>
      <button type="button" aria-label="One more person" onClick={() => setPeople(people + 1)}>+</button></div>
    {[['accepts_pets', 'Bringing pets'], ['wheelchair_accessible', 'Needs wheelchair access'], ['respiratory_sensitive', 'Avoid smoke']].map(([key, label]) =>
      <label className="ops-check" key={key}><input type="checkbox" checked={household[key]} onChange={event => onHousehold({ ...household, [key]: event.target.checked })} />{label}</label>)}

    <h2>Shelters</h2>
    <ul className="ops-shelters">{shelters.map(shelter => {
      const [text, tone] = shelterStatus(shelter, { fire, household, goalId })
      return <li key={shelter.id}><span>{shelter.name}</span><b className={`tone-${tone}`}>{text}</b></li>
    })}</ul>
    <p className="ops-hint">Shelters that opened that day, from news reports. When each filled up is not known. Driving routes only.</p>
  </section>
}
