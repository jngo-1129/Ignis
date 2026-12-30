import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import { CircleMarker, GeoJSON, ImageOverlay, MapContainer, Marker, Pane, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import fuel from '../../../demo_data/fuel_overlay.json'
import fuelImage from '../../../demo_data/fuel_overlay.png'
import Basemap from './Basemap'
import { FIRE_BANDS } from './constants'

// Paradise, the view when there is no route to frame.
const TOWN = [[39.738, -121.662], [39.786, -121.588]]

const latlng = ([lon, lat]) => [lat, lon]
const icon = (className, html = '') => L.divIcon({ className: `ops-icon ${className}`, html, iconSize: [28, 28] })
const ORIGIN_ICON = icon('is-origin', '<span></span>')
const SHELTER_ICON = icon('is-shelter', '<svg viewBox="0 0 20 20"><path d="M3 10 10 4l7 6v7H3z"/></svg>')
const GOAL_ICON = icon('is-goal', SHELTER_ICON.options.html)
const CUT_ICON = icon('is-cut', '<svg viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg>')

// What the floating panels cover: [left, top], [right, bottom].
// The top clears the "Use my location" panel.
const PANELS = [[330, 270], [370, 230]]

function fit(map, focus, panels, animate) {
  const wide = map.getSize().x > 900
  // Padded by half again, so the fire around the route stays in view.
  map.fitBounds(focus ? L.latLngBounds(focus.map(latlng)).pad(0.5) : TOWN, wide
    ? { paddingTopLeft: panels[0], paddingBottomRight: panels[1], animate }
    : { padding: [12, 12], animate })
}

function Behaviour({ onPick, focus, panels, resetKey }) {
  const map = useMap()
  useMapEvents({ click: event => onPick?.(event.latlng) })
  // Frames the first plan and each Recenter, never a new starting point: the
  // map must not jump away from where someone just clicked.
  const latest = useRef(focus)
  useEffect(() => { latest.current = focus }, [focus])
  useEffect(() => { fit(map, latest.current, panels, resetKey > 0) }, [map, panels, resetKey])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export default function OpsMap({ frame, fire, layers, basemap, origin, route, ghost, cuts, shelters, goalId, onPick, focus, resetKey, onTileError, panels = PANELS }) {
  // Several hundred detections: canvas, so scrubbing stays smooth.
  const dots = useMemo(() => L.canvas({ pane: 'detections', padding: 0.3 }), [])
  return <MapContainer className={`ops-map base-${basemap}${onPick ? ' is-pickable' : ''}`} center={[39.762, -121.625]} zoom={13} zoomSnap={0.25} zoomControl={false} aria-label="Map of modeled fire risk and the evacuation route">
    <Behaviour onPick={onPick} focus={focus} panels={panels} resetKey={resetKey} />
    <Basemap kind={basemap} labels="roads" onTileError={onTileError} />
    <Pane name="fuel" style={{ zIndex: 250 }}>{layers.fuel && <ImageOverlay url={fuelImage} bounds={fuel.bounds} opacity={0.55} />}</Pane>
    <Pane name="bands" className="ops-bands" style={{ zIndex: 300 }}>
      {FIRE_BANDS.map(({ key, label, color, fill, weight, dash }) => layers[key] &&
        <GeoJSON key={`${frame}-${key}`} data={fire.risk_polygons[key]} interactive={false}
          style={{ color, weight, fillColor: color, fillOpacity: fill, dashArray: dash }} aria-label={label} />)}
    </Pane>
    <Pane name="detections" style={{ zIndex: 380, pointerEvents: 'none' }}>
      {layers.detections && fire.fire_points.features.map(({ geometry, properties }, i) => {
        // Sized by fire radiative power, the heat the satellite measured. The
        // wide faint stroke is the glow.
        const radius = Math.min(6, 2 + Math.sqrt(properties.frp ?? 0) / 4)
        return <CircleMarker key={`${frame}-${i}`} center={latlng(geometry.coordinates)} renderer={dots} interactive={false} radius={radius}
          pathOptions={{ color: '#ffb35c', weight: radius * 3, opacity: 0.28, fillColor: '#fff3cf', fillOpacity: 0.95 }} />
      })}
    </Pane>
    <Pane name="routes" style={{ zIndex: 450 }}>
      {layers.route && <>
        {ghost && <Polyline key={`ghost-${frame}`} positions={ghost.map(latlng)} interactive={false} pathOptions={{ color: '#e8eef2', weight: 3, opacity: 0.75, dashArray: '2 8' }} />}
        {cuts.map((cut, i) => <Polyline key={`cut-${frame}-${i}`} positions={cut.map(latlng)} interactive={false} pathOptions={{ color: '#ffffff', weight: 6 }} />)}
        {route && <>
          <Polyline key={`casing-${frame}-${route.length}-${route[0]}`} positions={route.map(latlng)} interactive={false} pathOptions={{ color: '#06222e', weight: 11, opacity: 0.85 }} />
          <Polyline key={`route-${frame}-${route.length}-${route[0]}`} positions={route.map(latlng)} interactive={false} pathOptions={{ color: '#7fe3ff', weight: 5.5, className: 'ops-route' }} />
        </>}
      </>}
    </Pane>
    {layers.route && cuts.length > 0 && <Marker key={`x-${frame}`} position={latlng(cuts[0][Math.floor(cuts[0].length / 2)])} icon={CUT_ICON} interactive={false} />}
    {layers.shelters && shelters.map(shelter => <Marker key={shelter.id} position={[shelter.lat, shelter.lon]} icon={shelter.id === goalId ? GOAL_ICON : SHELTER_ICON} title={shelter.name}>
      <Tooltip key={String(shelter.id === goalId)} permanent={shelter.id === goalId} direction="left" offset={[-16, 0]} className="ops-tip">{shelter.name}</Tooltip>
    </Marker>)}
    <Marker position={[origin.lat, origin.lon]} icon={ORIGIN_ICON} interactive={false} zIndexOffset={500} />
  </MapContainer>
}
