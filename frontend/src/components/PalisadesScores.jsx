import { IGNIS, MODEL_COLORS, moment } from './palisades'

/** Every pass side by side on one scale; picking one moves the map to it. */
export default function PalisadesScores({ windows, step, onStep }) {
  const models = Object.keys(windows[0].models)
  const top = Math.max(...windows.flatMap(window => models.map(model => window.models[model].iou_growth)))
  return <div className="ops-timeline ops-scores" role="group" aria-label="Growth overlap score for each pass. Higher is better.">
    <div className="ops-models" aria-hidden="true"><strong>Overlap with new burn</strong><small>Higher is better</small>
      {models.map(model => <span key={model}>{model}</span>)}</div>
    {windows.map((window, index) => <button type="button" key={window.seed_at} aria-pressed={index === step} onClick={() => onStep(index)}>
      <strong>Pass {index + 1}</strong><small>{moment(window.seed_at)}, {Math.round(window.gap_h)} h forecast</small>
      {models.map(model => {
        // The comparison models are fitted on this pass, so their bars restate
        // the fit. Hatched, not hidden: dropping them would be cherry-picking.
        const fitted = window.role === 'fit' && model !== IGNIS
        const value = window.models[model].iou_growth
        return <span className={`ops-score${fitted ? ' is-fitted' : ''}`} key={model} style={{ '--key': MODEL_COLORS[model] }}>
          <em>{model}</em><i style={{ width: `calc((100% - 92px) * ${value / top})` }} /><b>{value.toFixed(3)}{fitted && ' fitted'}</b></span>
      })}
    </button>)}
  </div>
}
