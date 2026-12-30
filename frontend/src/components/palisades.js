export const IGNIS = 'Ignis'
export const FARSITE = 'FARSITE-class'
// The payload's colours are picked for a white page. These are the same three
// models on a dark map.
export const MODEL_COLORS = { [IGNIS]: '#7fe3ff', [FARSITE]: '#ff9248', 'FARSITE-class, no fuel/slope': '#a9b8c2' }

const format = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
export const moment = iso => format.format(new Date(iso))

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
export const compass = degrees => POINTS[Math.round(degrees / 45) % 8]
