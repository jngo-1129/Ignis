// Small GeoJSON helpers for the operations map. Coordinates are [lon, lat].

function inRing([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function inCollection(point, collection) {
  return collection.features.some(({ geometry }) => {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    return polygons.some(([outer, ...holes]) =>
      inRing(point, outer) && !holes.some(hole => inRing(point, hole)))
  })
}

// The router refuses roads that touch the current footprint or the 1-hour
// region, so those two bands together are what "blocked" means here.
export const isBlocked = (point, fire) =>
  inCollection(point, fire.risk_polygons.current) || inCollection(point, fire.risk_polygons.h1)

const STEP_DEG = 0.0001 // about 10 m

// The stretches of a route that fall inside the blocked regions.
export function blockedStretches(coordinates, fire) {
  const stretches = []
  let run = null
  const visit = point => {
    if (isBlocked(point, fire)) {
      if (!run) stretches.push(run = [])
      run.push(point)
    } else run = null
  }
  coordinates.forEach((from, i) => {
    visit(from)
    const to = coordinates[i + 1]
    if (!to) return
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP_DEG)
    for (let s = 1; s < steps; s++) {
      visit([from[0] + ((to[0] - from[0]) * s) / steps, from[1] + ((to[1] - from[1]) * s) / steps])
    }
  })
  return stretches
}

// OSM edges with two names arrive as "['Ripley Lane', 'Edwards Lane']".
export function roadNames(names) {
  const flat = names.flatMap(name =>
    name.startsWith('[') ? [...name.matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]) : [name])
  return [...new Set(flat)]
}

export const sameLine = (a, b) => JSON.stringify(a) === JSON.stringify(b)
