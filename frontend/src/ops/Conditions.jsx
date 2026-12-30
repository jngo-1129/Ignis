/** Wind first, then whatever this page measures: [label, value, unit]. */
export default function Conditions({ wind, facts }) {
  return <dl className="ops-conditions">
    <div><dt>Wind toward {wind.name}</dt><dd><svg viewBox="0 0 20 20" aria-hidden="true" style={{ transform: `rotate(${wind.degrees}deg)` }}><path d="M10 2v16M10 2 5 8M10 2l5 6" /></svg>{Math.round(wind.kmh)} <small>km/h</small></dd></div>
    {facts.map(([label, value, unit]) => <div key={label}><dt>{label}</dt><dd>{value} <small>{unit}</small></dd></div>)}
  </dl>
}
