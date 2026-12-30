import { useState } from 'react'
import Bar from '../ops/Bar'
import Conditions from '../ops/Conditions'
import Legend from '../ops/Legend'
import PalisadesMap from './PalisadesMap'
import PalisadesScores from './PalisadesScores'
import { compass, FARSITE, IGNIS, MODEL_COLORS, moment } from './palisades'

const LEGEND = [['observed', 'Actually burned', '#ffffff'], [IGNIS, 'Ignis forecast', MODEL_COLORS[IGNIS]], [FARSITE, 'FARSITE-class forecast', MODEL_COLORS[FARSITE]], ['seed', 'Burned at the start', '#c9c2b4']]
const km2 = value => `${Math.round(value)} km²`

function verdict(pass) {
  if (pass.role === 'fit') return 'The comparison models are fitted on this pass, so their scores here do not count.'
  const mine = pass.models[IGNIS].iou_growth
  const rivals = Object.entries(pass.models).filter(([name]) => name !== IGNIS)
  const ahead = rivals.filter(([, stats]) => stats.iou_growth >= mine).map(([name]) => name)
  return ahead.length ? `${ahead.join(' and ')} matched or beat Ignis on this pass.` : 'Ignis scored higher than both comparison models on this pass.'
}

export default function PalisadesView({ data, nav, basemap, onBasemap }) {
  const [step, setStep] = useState(0)
  const [layers, setLayers] = useState({ observed: true, [IGNIS]: true, [FARSITE]: true, seed: true })
  const [tileError, setTileError] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const passes = data.windows
  const pass = passes[step]
  // Named in the copy so the weakest pass cannot quietly stop being named if
  // WINDOWS moves and the ordering changes.
  const scored = passes.map((window, index) => index).filter(index => passes[index].role !== 'fit')
  const weakest = scored.reduce((worst, index) => passes[index].models[IGNIS].iou_growth < passes[worst].models[IGNIS].iou_growth ? index : worst, scored[0])
  // Seed underneath, then each forecast, then what really burned on top.
  const forecast = name => [name, pass.predictions[name], { color: MODEL_COLORS[name], weight: 2.5, fillColor: MODEL_COLORS[name], fillOpacity: 0.2 }]
  const shapes = [
    ['seed', pass.seed, { color: '#c9c2b4', weight: 1, fillColor: '#c9c2b4', fillOpacity: 0.5 }],
    forecast(FARSITE), forecast(IGNIS),
    ['observed', pass.observed, { color: '#ffffff', weight: 3, fillOpacity: 0 }],
  ].filter(([key]) => layers[key])

  return <main className="ops ops-accuracy">
    <PalisadesMap windows={passes} step={step} shapes={shapes} basemap={basemap} resetKey={resetKey} onTileError={() => setTileError(true)} />
    <Bar nav={nav} notice="Palisades Fire replay from January 2025. Not live." />

    <section className="ops-panel ops-plan" aria-label="How this test works">
      <h2>Forecast against what burned</h2>
      <p>The 2025 Palisades Fire, replayed as {passes.length} separate forecasts. Each starts from what satellites saw burning, runs about 12 hours, and is scored on the new ground that burned.</p>
      <h2>The weakest pass</h2>
      <p>Ignis did worst on pass {weakest + 1}, at {passes[weakest].models[IGNIS].iou_growth.toFixed(3)}. <button type="button" className="ops-link" onClick={() => setStep(weakest)}>Show pass {weakest + 1}</button></p>
      <h2>How to read this</h2>
      <details className="ops-limits"><summary>What the score means</summary><p>Growth IoU: the overlap between predicted and actual new burn, from 0 for none to 1 for a perfect match. Satellites only see pixels that are burning as they pass, so they understate the burned area and every score here runs low.</p></details>
      <details className="ops-limits"><summary>Where each pass starts</summary><p>{data.reseeding}</p></details>
      <details className="ops-limits"><summary>What is fitted</summary><p>The comparison models’ spread rate is fitted once, on pass 1, to match the area that burned. Ignis is not fitted to this fire: it runs the settings it ships with. Passes 2 to {passes.length} are the comparison. Base rates, which mean different things in each model: {Object.entries(data.r0_m_per_min).map(([name, value]) => `${name} ${value}`).join('; ')} m/min.</p></details>
      <details className="ops-limits"><summary>What FARSITE-class is</summary><p>The published Alexander/Finney ellipse, which commercial tools are built on, run through this engine’s own solver with the same start, wind and grid. It is not any vendor’s output.</p></details>
      <details className="ops-limits"><summary>The final fire perimeter</summary><p>{data.perimeter}</p></details>
    </section>

    <Conditions wind={{ name: compass(pass.wind_toward), degrees: pass.wind_toward, kmh: pass.wind_kmh }}
      facts={[['Burned at start', Math.round(pass.seed_km2), 'km²'], [`Burned ${Math.round(pass.gap_h)} h later`, Math.round(pass.observed_km2), 'km²']]} />

    <section className="ops-panel ops-route-card" aria-live="polite">
      <p className="ops-to">Pass {step + 1} of {passes.length}</p>
      <h2 className="ops-minutes">{pass.models[IGNIS].iou_growth.toFixed(3)}</h2>
      <p>Ignis’s overlap with the new burn. {verdict(pass)}</p>
      <dl className="ops-facts">
        <div><dt>Forecast from</dt><dd>{moment(pass.seed_at)}</dd></div>
        <div><dt>Checked at</dt><dd>{moment(pass.validate_at)}</dd></div>
      </dl>
      <table className="ops-table">
        <caption>Total area, including where it started</caption>
        <thead><tr><th scope="col">Source</th><th scope="col">Area</th><th scope="col">Overlap</th></tr></thead>
        <tbody><tr><th scope="row">Actually burned</th><td>{km2(pass.observed_km2)}</td><td /></tr>
          {Object.entries(pass.models).map(([name, stats]) => <tr key={name}><th scope="row">{name}</th><td>{km2(stats.predicted_km2)}</td><td>{stats.iou.toFixed(3)}{pass.role === 'fit' && name !== IGNIS && <small> fitted</small>}</td></tr>)}</tbody>
      </table>
    </section>

    <div className="ops-foot">
      <Legend items={LEGEND} layers={layers} onLayers={setLayers} basemap={basemap} onBasemap={next => { setTileError(false); onBasemap(next) }}
        tileError={tileError} onRecenter={() => setResetKey(resetKey + 1)} />
      <PalisadesScores windows={passes} step={step} onStep={setStep} />
      <p className="ops-disclaimer">Experimental decision-support tool. Follow official evacuation orders if they differ. Times are Pacific.</p>
    </div>
  </main>
}
