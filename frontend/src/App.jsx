import { useEffect, useState } from 'react'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-semi-condensed/500.css'
import '@fontsource/barlow-semi-condensed/600.css'
import AssistantView from './components/AssistantView'
import NationalView from './components/NationalView'
import PalisadesView from './components/PalisadesView'
import Boot from './ops/Boot'
import Operations from './ops/Operations'
import { FIRST_BASEMAP } from './ops/constants'
import './ops/ops.css'

const VIEWS = [['operations', 'Evacuation map'], ['scenario', 'Assistant'], ['national', 'Live US fires'], ['palisades', 'Model accuracy']]
const API = import.meta.env.VITE_API ?? 'http://localhost:8000'
const ORIGIN = { lat: 39.76, lon: -121.62, label: '123 Oak St' }
const json = async (path, init) => {
  const response = await fetch(API + path, init)
  const body = await response.json()
  if (!response.ok) throw new Error(`${path} ${response.status}: ${body.detail ?? ''}`)
  return body
}
// A fire can be linked to directly: /?fire=<id> opens the national view on it,
// so a link in a chat lands on the fire being talked about.
const linked = new URLSearchParams(window.location.search).get('fire')
// The tabs scroll sideways on a phone, so keep the open one in sight.
const showTab = button => button?.scrollIntoView({ inline: 'center', block: 'nearest' })
function App() {
  const [basemap, setBasemap] = useState(FIRST_BASEMAP)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [view, setView] = useState(linked ? 'national' : 'operations')
  const [national, setNational] = useState(null)
  const [nationalError, setNationalError] = useState(null)
  const [palisades, setPalisades] = useState(null)
  const [palisadesError, setPalisadesError] = useState(null)
  const [selected, setSelected] = useState(linked)
  useEffect(() => {
    if (view !== 'scenario' || data || error) return
    Promise.all([
      json('/fire'),
      json('/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origin: ORIGIN }) }),
    ]).then(([fire, plan]) => setData({ fire, plan })).catch(failure => setError(failure.message))
  }, [view, data, error])
  // Fetched on first open, not on mount: a cold /fires is a live run over the
  // whole country and takes the better part of a minute.
  useEffect(() => {
    if (view !== 'national' || national || nationalError) return
    json('/fires').then(setNational).catch(failure => setNationalError(failure.message))
  }, [view, national, nationalError])
  // Static fixture, so it is cheap -- but still on first open rather than on
  // mount, since the scenario tab never needs it.
  useEffect(() => {
    if (view !== 'palisades' || palisades || palisadesError) return
    json('/palisades').then(setPalisades).catch(failure => setPalisadesError(failure.message))
  }, [view, palisades, palisadesError])
  const chosen = national?.fires.find(item => item.incident.id === selected)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (view === 'national' && selected) url.searchParams.set('fire', selected)
    else url.searchParams.delete('fire')
    window.history.replaceState(null, '', url)
    const name = chosen?.incident.name ?? chosen?.incident.id
    document.title = name ? `${name} · Ignis` : 'Ignis · Evacuation intelligence'
  }, [view, selected, chosen])
  const nav = <nav className="ops-nav" aria-label="Views">{VIEWS.map(([key, label]) =>
    <button type="button" key={key} ref={view === key ? showTab : undefined} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</nav>
  const shared = { nav, basemap, onBasemap: setBasemap }
  const boot = { api: API, nav }

  if (view === 'operations') return <Operations api={API} nav={nav} />
  if (view === 'scenario') return data
    ? <AssistantView {...shared} api={API} fire={data.fire} plan={data.plan} onPlan={plan => setData(current => ({ ...current, plan }))} />
    : <Boot {...boot} error={error} title="The assistant did not load" loading="Loading the practice fire…" />
  if (view === 'palisades') return palisades
    ? <PalisadesView {...shared} data={palisades} />
    : <Boot {...boot} error={palisadesError} title="The accuracy replay did not load" loading="Loading the Palisades Fire replay…" />
  return national
    ? <NationalView {...shared} data={national} selected={selected} onSelect={setSelected} />
    : <Boot {...boot} error={nationalError} title="Live fire data did not load" loading="Modeling the fires burning right now. This uses live satellite and wind data, so the first load can take a minute." />
}
export default App
