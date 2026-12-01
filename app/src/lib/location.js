// Where the user is looking for a PG: their phone location, or an area they picked. Remembered on the device.
const KEY = 'sp_loc'
export function savedLocation() {
  try { const l = JSON.parse(localStorage.getItem(KEY) || 'null'); return l && l.lat ? l : null } catch { return null }
}
export function saveLocation(l) { try { localStorage.setItem(KEY, JSON.stringify({ ...l, at: Date.now() })) } catch {} }
export function skipLocation() { try { localStorage.setItem(KEY + '_skip', String(Date.now())) } catch {} }
export function skippedRecently() { try { return Date.now() - Number(localStorage.getItem(KEY + '_skip') || 0) < 7 * 86400000 } catch { return false } }

export function gps({ accurate = false, fresh = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this phone'))
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => reject(new Error(e.code === 1 ? 'Location permission was not allowed' : 'Could not get your location')),
      { enableHighAccuracy: accurate, timeout: accurate ? 15000 : 12000, maximumAge: fresh ? 0 : 120000 })
  })
}
// already allowed? then we can refresh silently without a popup
export async function permissionState() {
  try { return (await navigator.permissions?.query({ name: 'geolocation' }))?.state || 'unknown' } catch { return 'unknown' }
}
// once per app open: refresh to where the phone is right now (no popup if location was allowed before)
let checkedThisOpen = false
let hiddenAt = 0
// coming back to the app after 5+ minutes counts as opening it again
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now()
  else if (hiddenAt && Date.now() - hiddenAt > 5 * 60000) { checkedThisOpen = false; window.dispatchEvent(new Event('sp-relocate')) }
})
export async function currentLocation(saved) {
  if (checkedThisOpen) return null
  checkedThisOpen = true
  if (saved?.source === 'manual' && Date.now() - (saved.at || 0) < 30 * 60000) return null   // just picked an area by hand
  if (!saved || saved.source !== 'gps') { if ((await permissionState()) !== 'granted') return null }   // don't pop up uninvited
  if ((await permissionState()) === 'denied') return null
  const p = await gps({ accurate: true, fresh: true })
  if (saved && saved.source === 'gps' && distKm(p, saved) < 0.15) return { ...saved, ...p, at: Date.now() }
  return { ...p, label: await areaName(p.lat, p.lng), source: 'gps' }
}
function distKm(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r
  return 6371 * Math.sqrt(x * x + y * y)
}
export async function permissionGranted() {
  try { return (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted' } catch { return false }
}

// short area name for the header, e.g. "Sector 30, Gurugram"
export async function areaName(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=en&lat=${lat}&lon=${lng}`)
    const d = await r.json(), a = d.address || {}
    const sec = (d.display_name || '').match(/sector[\s-]*\d{1,3}/i)?.[0]
    const first = sec || a.suburb || a.neighbourhood || a.quarter || a.residential || a.road || 'Your location'
    const city = a.city || a.town || a.state_district || ''
    return [first.replace(/^sector/i, 'Sector'), city && !first.includes(city) ? city.replace(/ District$/, '') : ''].filter(Boolean).join(', ')
  } catch { return 'Your location' }
}
