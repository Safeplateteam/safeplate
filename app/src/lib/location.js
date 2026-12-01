// Where the user is looking for a PG: their phone location, or an area they picked. Remembered on the device.
const KEY = 'sp_loc'
export function savedLocation() {
  try { const l = JSON.parse(localStorage.getItem(KEY) || 'null'); return l && l.lat ? l : null } catch { return null }
}
export function saveLocation(l) { try { localStorage.setItem(KEY, JSON.stringify({ ...l, at: Date.now() })) } catch {} }
export function skipLocation() { try { localStorage.setItem(KEY + '_skip', String(Date.now())) } catch {} }
export function skippedRecently() { try { return Date.now() - Number(localStorage.getItem(KEY + '_skip') || 0) < 7 * 86400000 } catch { return false } }

export function gps({ accurate = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this phone'))
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => reject(new Error(e.code === 1 ? 'Location permission was not allowed' : 'Could not get your location')),
      { enableHighAccuracy: accurate, timeout: 12000, maximumAge: 120000 })
  })
}
// already allowed? then we can refresh silently without a popup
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
