export const coordinates = ({ lat, lon }) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`
// Most small fires have no official record, so where they are is their name.
export const title = incident => incident.name ?? coordinates(incident)
