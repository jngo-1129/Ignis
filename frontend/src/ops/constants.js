// Fire is the only warm colour on this screen and the way out is the only
// bright cold one. Drawn largest first so the inner bands stay on top.
export const FIRE_BANDS = [
  { key: 'h6', label: 'Risk in 6 h', color: '#ffd48a', fill: 0.07, weight: 1.25, dash: '3 5' },
  { key: 'h3', label: 'Risk in 3 h', color: '#ffb04d', fill: 0.18, weight: 1.25 },
  { key: 'h1', label: 'Risk in 1 h', color: '#ff842b', fill: 0.34, weight: 1.5 },
  { key: 'current', label: 'Fire now', color: '#f4431c', fill: 0.62, weight: 1.75 },
]

const clockFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
export const clock = iso => clockFormat.format(new Date(iso))

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'
export const TILES = {
  satellite: { url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, credit: 'Imagery &copy; Esri, Maxar, Earthstar Geographics', native: 18 },
  terrain: { url: `${ESRI}/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}`, credit: 'Terrain &copy; Esri, USGS', native: 15 },
}
export const LABELS = {
  roads: `${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`,
  places: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
}
export const BASEMAPS = [['satellite', 'Satellite'], ['terrain', 'Terrain'], ['none', 'No basemap']]
export const FIRST_BASEMAP = import.meta.env?.VITE_OFFLINE === 'true' ? 'none' : 'satellite'
