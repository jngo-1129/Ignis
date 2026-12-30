import { useEffect, useMemo } from 'react'
import { GeoJSON, MapContainer, Pane, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import Basemap from '../ops/Basemap'

// Fixed frame across every pass: the whole point is watching the footprint
// grow, and a map that refits its bounds each step hides exactly that. So the
// bounds are taken over every window at once, not the one on screen.
function framing(windows) {
  const points = windows.flatMap(window => [window.observed, ...Object.values(window.predictions)]
    .flatMap(collection => collection.features.flatMap(feature => feature.geometry.coordinates.flat())))
  const lats = points.map(point => point[1])
  const lons = points.map(point => point[0])
  return [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]]
}

function Frame({ bounds, resetKey }) {
  const map = useMap()
  useEffect(() => {
    map.fitBounds(bounds, { animate: resetKey > 0, ...(map.getSize().x > 900 ? { paddingTopLeft: [330, 140], paddingBottomRight: [350, 260] } : { padding: [10, 10] }) })
  }, [map, bounds, resetKey])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

/** `shapes`: [key, geojson, leaflet style], bottom first. */
export default function PalisadesMap({ windows, step, shapes, basemap, resetKey, onTileError }) {
  const bounds = useMemo(() => framing(windows), [windows])
  return <MapContainer className={`ops-map base-${basemap}`} bounds={bounds} zoomSnap={0.25} zoomControl={false} aria-label={`Predicted and observed burn for pass ${step + 1}`}>
    <Basemap kind={basemap} labels="places" onTileError={onTileError} />
    <Frame bounds={bounds} resetKey={resetKey} />
    <Pane name="shapes" style={{ zIndex: 400 }}>
      {shapes.map(([key, geojson, style]) => <GeoJSON key={`${step}-${key}`} data={geojson} interactive={false} style={style} />)}
    </Pane>
  </MapContainer>
}
