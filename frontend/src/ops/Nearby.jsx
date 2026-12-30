import { useState } from 'react'
import { relative } from '../bands'

const REACH = { current: 'is burning where you are', h1: 'could reach you within 1 hour', h3: 'could reach you within 3 hours', h6: 'could reach you within 6 hours' }
const SAY = {
  in_forecast_path: ({ fires: [fire] }) => [fire.reached_by === 'current' ? 'You are inside a modeled fire area' : 'A fire could reach you', 'Leave now if you are told to or feel unsafe. Call 911 if you are in danger.'],
  incomplete: ({ unmodelled }) => ['Fire detected near you', `${unmodelled} nearby ${unmodelled === 1 ? 'fire has' : 'fires have'} no forecast, so we cannot say whether you are in the path. Check local alerts now.`],
  not_in_forecast_path: () => ['Fire nearby, not forecast to reach you in 6 hours', 'Forecasts miss some growth. Keep checking local alerts.'],
  no_fire_detected: ({ searched_km }) => [`No fire detected within ${searched_km} km`, 'Satellites can miss small or new fires. If you see smoke or flames, call 911.'],
  outside_coverage: () => ['No coverage where you are', 'This check only covers the lower 48 US states. It has not looked for fires near you.'],
}

const locate = () => new Promise((resolve, reject) => {
  if (!window.isSecureContext || !navigator.geolocation) return reject(new Error('Your browser only shares location with a secure (https) page.'))
  navigator.geolocation.getCurrentPosition(({ coords }) => resolve(coords), ({ code }) => reject(new Error(code === 1
    ? 'Location is blocked. Allow it for this site in your browser settings, then try again.'
    : 'Your device could not find its location. Try again, outdoors if you can.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 })
})

async function check(api, { latitude: lat, longitude: lon }) {
  let response
  try {
    response = await fetch(`${api}/nearby`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat, lon }), signal: AbortSignal.timeout(90000) })
  } catch { throw new Error('Could not reach the live fire service.') }
  if (!response.ok) throw new Error('Live fire data is unavailable right now.')
  return response.json()
}

export default function Nearby({ api }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [found, setFound] = useState(null)
  const run = async () => {
    setError(null); setFound(null); setBusy('Finding you…')
    try {
      const coords = await locate()
      setBusy('Checking live fires. This can take 15 seconds…')
      setFound({ ...await check(api, coords), accuracy: coords.accuracy })
    } catch (failure) { setError(failure.message) }
    setBusy(null)
  }
  const [title, advice] = found ? SAY[found.status](found) : []
  return <section className={`ops-panel ops-nearby${found?.status === 'in_forecast_path' ? ' is-danger' : ''}`} aria-label="Fires near me, live">
    <button type="button" disabled={!!busy} onClick={run}>{found || error ? 'Check my location again' : 'Use my location'}</button>
    <div aria-live="polite">
      {busy ? <p>{busy}</p> : error ? <p>{error} We have not checked for fires near you.</p> : found ? <>
        <h2>{title}</h2><p>{advice}</p>
        {found.fires.length > 0 && <ul>{found.fires.map(fire => <li key={fire.id}>
          <b>{fire.name ?? 'Unnamed fire'}</b> {fire.reached_by ? REACH[fire.reached_by] : `${fire.distance_km} km ${fire.direction}`}. Seen {relative(fire.observed_at)}.</li>)}</ul>}
        {found.accuracy > 1000 && <p>Your device only knows your location to within {Math.round(found.accuracy / 1000)} km, so this may be off.</p>}
        <p>This is live. The map still shows the 2018 replay.</p>
      </> : <p>See today’s fires near you. Live, separate from the 2018 replay.</p>}
    </div>
  </section>
}
