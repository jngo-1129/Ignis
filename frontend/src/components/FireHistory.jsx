import { useEffect, useState } from 'react'
import { FIRE_BANDS } from '../ops/constants'

// Two charts, not one. Modelled area is km² and burn intensity is megawatts;
// putting both on one pair of axes would be a dual-axis chart, where the
// crossing point is an artefact of the two scales and means nothing. They
// share a time axis instead, so they can still be read against each other.
const W = 306
const H = 130
const PAD = { top: 12, right: 44, bottom: 24, left: 46 }

const label = key => (key === 'current' ? 'Now' : `${key.slice(1)} h`)
const format = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
const clock = iso => format.format(new Date(iso))

function scale(domain, range) {
  const [d0, d1] = domain
  const span = d1 - d0 || 1
  return value => range[0] + ((value - d0) / span) * (range[1] - range[0])
}

export default function FireHistory({ api, fireId = 'camp-2018' }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    fetch(`${api}/history/${fireId}`)
      .then(async response => {
        const body = await response.json()
        if (!response.ok) throw new Error(body.detail ?? `History unavailable (${response.status}).`)
        return body
      })
      .then(body => live && setData(body))
      .catch(failure => live && setError(failure.message))
    return () => { live = false }
  }, [api, fireId])

  // Absent history is not an error worth a red banner -- the database is
  // optional and the rest of the page is unaffected.
  if (error) return <section className="ops-panel ops-history"><h2>How the 2018 Camp Fire grew</h2>
    <p className="ops-hint" title={error}>This chart needs the history database, which is not available right now. Nothing else on this page uses it.</p></section>
  if (!data) return null

  const times = [...data.area.map(r => +new Date(r.observed_at)),
                 ...data.intensity.map(r => +new Date(r.bucket))]
  if (!times.length) return null
  // Inset from the axis: the first bucket sits on the y-axis otherwise, and
  // half its bar covers the tick labels.
  const x = scale([Math.min(...times), Math.max(...times)],
                  [PAD.left + 16, W - PAD.right])

  const series = FIRE_BANDS.map(({ key, color }) => [key, color,
    data.area.filter(r => r.band === key)
      .sort((a, b) => +new Date(a.observed_at) - +new Date(b.observed_at))])
  const areaMax = Math.max(...data.area.map(r => r.area_km2), 1)
  const yArea = scale([0, areaMax * 1.1], [H - PAD.bottom, PAD.top])

  const frpMax = Math.max(...data.intensity.map(r => r.total_frp), 1)
  const yFrp = scale([0, frpMax * 1.1], [H - PAD.bottom, PAD.top])
  const barW = Math.min(30, Math.max(4, (W - PAD.left - PAD.right) / (data.intensity.length * 2.2)))

  // Nudge the direct labels apart. The lower horizons converge at the right
  // edge, so "+1h" and "Current" land on top of each other and neither reads.
  const ends = series.filter(([, , rows]) => rows.length)
    .map(([key, color, rows]) => ({ key, color, y: yArea(rows.at(-1).area_km2) }))
    .sort((a, b) => a.y - b.y)
  ends.forEach((end, i) => {
    const previous = ends[i - 1]
    if (previous && end.y - previous.y < 13) end.y = previous.y + 13
  })

  // First and last only: every bucket's time would not fit at this width.
  const ticks = [data.intensity[0], data.intensity.at(-1)].filter((row, i, all) => row && all.indexOf(row) === i).map(row => row.bucket)
  const axis = (yScale, max) => [0, max / 2, max].map(value =>
    <g key={value}>
      <line className="grid" x1={PAD.left} x2={W - PAD.right}
        y1={yScale(value)} y2={yScale(value)} />
      <text className="tick" x={PAD.left - 8} y={yScale(value) + 4} textAnchor="end">
        {Math.round(value)}
      </text>
    </g>)

  const detections = data.intensity.reduce((n, r) => n + r.detections, 0)
  return <section className="ops-panel ops-history" aria-labelledby="history-title">
    <h2 id="history-title">How the 2018 Camp Fire grew</h2>

    <figure>
      <figcaption>Modeled risk area, by how far ahead, in km²</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Modelled risk area over time. Peak ${Math.round(areaMax)} square kilometres.`}>
        {axis(yArea, areaMax * 1.1)}
        {series.map(([key, color, rows]) => rows.length > 1 && <polyline key={key}
          className="series" stroke={color}
          points={rows.map(r => `${x(+new Date(r.observed_at))},${yArea(r.area_km2)}`).join(' ')} />)}
        {series.map(([key, color, rows]) => rows.map(r => <circle key={key + r.observed_at}
          cx={x(+new Date(r.observed_at))} cy={yArea(r.area_km2)} r="3.5"
          fill={color} stroke="#17212a" strokeWidth="1.5">
          <title>{label(key)}, {clock(r.observed_at)}, {r.area_km2} km²</title>
        </circle>))}
        {/* Direct labels, because the h6 and h3 hues are close enough that
            colour alone would not separate them for every reader. */}
        {ends.map(end => <text key={end.key} className="direct-label"
          fill={end.color} x={W - PAD.right + 8} y={end.y + 4}>{label(end.key)}</text>)}
      </svg>
    </figure>

    <figure>
      <figcaption>Heat seen by satellite every 30 minutes, in megawatts, from {detections} detections</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Burn intensity over time. Peak ${Math.round(frpMax)} megawatts.`}>
        {axis(yFrp, frpMax * 1.1)}
        {data.intensity.map(r => {
          const cx = x(+new Date(r.bucket))
          return <rect key={r.bucket} x={cx - barW / 2} y={yFrp(r.total_frp)}
            width={barW} height={Math.max(0, (H - PAD.bottom) - yFrp(r.total_frp))}
            rx="2" fill="#f4431c">
            <title>{clock(r.bucket)}, {r.detections} detections, {Math.round(r.total_frp)} MW total</title>
          </rect>
        })}
        {ticks.map(t => <text key={t} className="tick" x={x(+new Date(t))}
          y={H - PAD.bottom + 16} textAnchor="middle">{clock(t)}</text>)}
      </svg>
    </figure>

    <p className="ops-hint">
      The model runs on past the last satellite pass, so the upper chart ends
      later. Each time includes the ones before it. Times are Pacific.
    </p>
  </section>
}
