import { useEffect, useRef } from 'react'
import { CircleMarker, GeoJSON, MapContainer, Pane, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { detectionAge } from '../bands'
import Basemap from '../ops/Basemap'
import { FIRE_BANDS } from '../ops/constants'
import { title } from './incident'

const LOWER_48 = [[25, -124.5], [49.2, -67]]

// A 2 km risk region is smaller than a pixel at zoom 4, so every fire also
// gets a marker. The polygons are the answer; the marker is how you find it,
// and its size carries the fire's reported acreage -- a 50,000-acre incident
// and a 30-acre one are not the same dot. Square-rooted because acreage is an
// area and the marker is read as one, capped so a megafire does not swallow a
// state.
function radiusFor(incident, selected) {
  const acres = incident.acres ?? 0
  const base = acres > 0 ? 5 + Math.min(11, Math.sqrt(acres) / 11) : 6
  return selected ? base + 3 : base
}

function Frame({ bbox, resetKey }) {
  const map = useMap()
  const first = useRef(true)
  useEffect(() => {
    const wide = map.getSize().x > 900
    const bounds = bbox ? [[bbox[1], bbox[0]], [bbox[3], bbox[2]]] : LOWER_48
    const options = { maxZoom: 11, ...(wide ? { paddingTopLeft: [380, 80], paddingBottomRight: [bbox ? 380 : 30, 90] } : { padding: [8, 8] }) }
    if (first.current || matchMedia('(prefers-reduced-motion: reduce)').matches) map.fitBounds(bounds, { ...options, animate: false })
    else map.flyToBounds(bounds, { ...options, duration: 1.2 })
    first.current = false
  }, [bbox, map, resetKey])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export default function NationalMap({ data, layers, basemap, selected, onSelect, resetKey, onTileError }) {
  const active = data.fires.find(fire => fire.incident.id === selected)
  return <MapContainer className={`ops-map base-${basemap}`} bounds={LOWER_48} zoomSnap={0.25} zoomControl={false} aria-label="Modeled risk regions for active fires in the lower 48 states">
    <Basemap kind={basemap} labels="places" onTileError={onTileError} />
    <Frame bbox={active?.incident.bbox} resetKey={resetKey} />
    <Pane name="bands" className="ops-bands" style={{ zIndex: 300 }}>
      {data.fires.map(fire => FIRE_BANDS.map(({ key, color, fill, weight, dash }) => layers[key] &&
        <GeoJSON key={`${fire.incident.id}-${key}`} data={fire.risk_polygons[key]} style={{ color, weight, fillColor: color, fillOpacity: fill, dashArray: dash }} eventHandlers={{ click: () => onSelect(fire.incident.id) }} />))}
    </Pane>
    <Pane name="detections" style={{ zIndex: 420 }}>
      {layers.detections && active?.fire_points.features.map((feature, i) => {
        const age = detectionAge(feature.properties.acq_time)
        return <CircleMarker key={`${selected}-${i}`} center={[feature.geometry.coordinates[1], feature.geometry.coordinates[0]]} radius={5} pathOptions={{ color: '#17212a', weight: 1.5, fillColor: age.color, fillOpacity: 1 }}><Tooltip className="ops-tip">Seen {age.label}, {feature.properties.frp} MW</Tooltip></CircleMarker>
      })}
    </Pane>
    <Pane name="fires" style={{ zIndex: 450 }}>
      {/* The chosen fire is drawn in full, so its marker would only cover it. */}
      {data.fires.filter(fire => fire !== active).map(fire =>
        <CircleMarker key={fire.incident.id} center={[fire.incident.lat, fire.incident.lon]} radius={radiusFor(fire.incident)} pathOptions={{ color: '#fff', weight: 1.75, fillColor: '#f4431c', fillOpacity: 0.95 }} eventHandlers={{ click: () => onSelect(fire.incident.id) }}>
          <Tooltip className="ops-tip">{title(fire.incident)}{fire.incident.acres ? `, ${fire.incident.acres.toLocaleString()} acres` : ''}. {fire.summary.area_km2.h6} km² in 6 h</Tooltip></CircleMarker>)}
    </Pane>
  </MapContainer>
}
