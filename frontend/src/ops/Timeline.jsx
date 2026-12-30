import { clock } from './constants'

function age(fire) {
  const minutes = Math.round((new Date(fire.replay.at) - new Date(fire.data_as_of.firms)) / 60000)
  if (minutes < 1) return 'just seen'
  return minutes < 90 ? `${minutes} min old` : `${(minutes / 60).toFixed(1)} h old`
}

export default function Timeline({ index, onIndex, playing, onPlay, fires, results }) {
  // The times are evenly spaced. Each owns the stretch until the next, so the
  // last result has somewhere to sit.
  const at = i => `${(i / fires.length) * 100}%`
  return <section className="ops-timeline" aria-label="Fire timeline">
    <div className="ops-clock">
      <button type="button" className="ops-play" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play the timeline'}>
        <svg viewBox="0 0 20 20" aria-hidden="true">{playing ? <path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" /> : <path d="M6 3.5 16 10 6 16.5z" />}</svg>
      </button>
      <div><strong>{clock(fires[index].replay.at)}</strong><span>Nov 8, 2018, Pacific</span></div>
    </div>
    <div className="ops-tracks">
      <span className="ops-track-name">Way out</span>
      <div className="ops-lane">
        {fires.map(({ replay }, i) => {
          const result = results[i] ?? { state: 'pending' }
          return <button type="button" tabIndex={-1} key={replay.key} onClick={() => onIndex(i)}
            className={`ops-window ${result.state}${i === index ? ' is-now' : ''}`}
            style={{ left: at(i), width: `calc(${at(1)} - 3px)` }}>
            {{ route: `${Math.round(result.route?.travel_time_min)} min`, none: 'No route', pending: '…', failed: 'Error' }[result.state]}
          </button>
        })}
      </div>
      <span className="ops-track-name">Time</span>
      <div className="ops-scrub">
        <input type="range" min="0" max={fires.length - 1} step="1" value={index} aria-label="Time in the replay" style={{ width: `calc(${at(fires.length - 1)} + 22px)` }}
          aria-valuetext={clock(fires[index].replay.at)} onChange={event => onIndex(Number(event.target.value))} />
        {fires.map((fire, i) => <span key={fire.replay.key} className={`ops-stop${i === index ? ' is-now' : ''}`} style={{ left: at(i) }}>
          <b>{clock(fire.replay.at)}</b>{i === index && <small>Satellite {age(fire)}</small>}
        </span>)}
      </div>
    </div>
  </section>
}
