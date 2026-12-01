import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { pushBack } from '../lib/back.js'

// Location picker that stays inside the app (pin in the middle, move the map):
// move the map under the fixed pin, search a place, or use the phone's location.
// Free: OpenStreetMap tiles + Nominatim (OpenStreetMap) search, limited to Gurgaon.
const GURGAON = [28.4595, 77.0266]
const BOX = '76.85,28.56,77.15,28.30' // left,top,right,bottom
const NOM = 'https://nominatim.openstreetmap.org'

export const sectorOf = (text) => (String(text || '').match(/sector[\s-]*(\d{1,3})/i) || [])[1]
// short, readable address: first 3 parts of the OpenStreetMap address, without the country/state/PIN
const shortAddr = (d) => (d?.display_name || '').split(', ')
  .filter(s => !/^(india|haryana|\d{6}|.*district)$/i.test(s.trim())).slice(0, 4).join(', ')
export const mapsLink = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`

export default function LocationPicker({ initial, onPick, onClose, title = 'Set PG location', label = 'PG location' }) {
  const el = useRef(null)
  const map = useRef(null)
  const [addr, setAddr] = useState('')
  const [moving, setMoving] = useState(false)
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [locating, setLocating] = useState(false)
  const [msg, setMsg] = useState('')
  const reverseT = useRef(null)

  useEffect(() => pushBack(onClose), []) // eslint-disable-line  — phone back closes the picker

  // reverse-geocode the point under the pin (debounced, as Nominatim asks for ≤1 request/second)
  const lookup = () => {
    clearTimeout(reverseT.current)
    reverseT.current = setTimeout(async () => {
      const c = map.current?.getCenter(); if (!c) return
      try {
        const r = await fetch(`${NOM}/reverse?format=jsonv2&zoom=18&accept-language=en&lat=${c.lat}&lon=${c.lng}`)
        setAddr(shortAddr(await r.json()) || 'Pinned location')
      } catch { setAddr('Pinned location') }
    }, 700)
  }

  const locate = (quiet) => {
    if (!navigator.geolocation) { if (!quiet) setMsg('Location is not available on this phone.'); return }
    setLocating(true); setMsg('')
    navigator.geolocation.getCurrentPosition(
      p => { setLocating(false); map.current?.setView([p.coords.latitude, p.coords.longitude], 18) },
      () => { setLocating(false); if (!quiet) setMsg('Could not get your location. Allow location for this app, or search / move the map.') },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 })
  }

  useEffect(() => {
    const start = initial?.lat ? [initial.lat, initial.lng] : GURGAON
    map.current = L.map(el.current, { zoomControl: false, attributionControl: true, tapTolerance: 20 }).setView(start, initial?.lat ? 18 : 13)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current)
    map.current.on('movestart', () => setMoving(true))
    map.current.on('moveend', () => { setMoving(false); lookup() })
    const fix = () => map.current && map.current.invalidateSize()
    const t = setTimeout(fix, 200)
    if (initial?.lat) lookup(); else locate(true) // start at the phone's location when we can
    return () => { clearTimeout(t); clearTimeout(reverseT.current); map.current.remove(); map.current = null }
  }, []) // eslint-disable-line

  // place search (debounced)
  useEffect(() => {
    const t = q.trim()
    if (t.length < 3) { setResults([]); return }
    const h = setTimeout(async () => {
      try {
        const r = await fetch(`${NOM}/search?format=jsonv2&limit=6&countrycodes=in&bounded=1&viewbox=${BOX}&accept-language=en&q=${encodeURIComponent(t)}`)
        const data = await r.json()
        setResults(data); if (!data.length) setMsg('No place found. Try a society, landmark or sector.'); else setMsg('')
      } catch { setMsg('Search is not working right now. Move the map instead.') }
    }, 600)
    return () => clearTimeout(h)
  }, [q])

  const choose = (d) => { setResults([]); setQ(''); map.current?.setView([+d.lat, +d.lon], 18) }
  const confirm = () => {
    const c = map.current.getCenter()
    onPick({ lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6), address: addr })
  }

  return (
    <div className="picker">
      <header className="top simple"><button type="button" className="icon-btn" onClick={onClose}>‹</button><b>{title}</b><span /></header>
      <div className="picker-search">
        <input className="input" placeholder="🔎 Search society, landmark or sector…" value={q} onChange={e => setQ(e.target.value)} />
        {results.length > 0 && (
          <div className="picker-results">
            {results.map(d => <button type="button" key={d.place_id} onClick={() => choose(d)}><b>{d.name || d.display_name.split(',')[0]}</b><small>{shortAddr(d)}</small></button>)}
          </div>
        )}
      </div>
      <div className="picker-map">
        <div ref={el} className="picker-leaflet" />
        <div className={'picker-pin' + (moving ? ' up' : '')}><svg viewBox="-1 -1 26 38" width="40" height="60"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.4 12 36 12 36s12-15.6 12-24.3C24 5.2 18.6 0 12 0z" fill="#0F5132" stroke="#fff" strokeWidth="1.5" /><circle cx="12" cy="12" r="5" fill="#fff" /></svg></div>
        <button type="button" className="picker-me" onClick={() => locate(false)} disabled={locating}>{locating ? '…' : '◎'} Use my location</button>
      </div>
      <div className="picker-card">
        <small>{label}</small>
        <b>{moving ? 'Locating…' : addr || 'Move the map to place the pin'}</b>
        {msg && <div className="notice error small">{msg}</div>}
        <button type="button" className="btn btn-primary btn-block btn-lg" disabled={moving || !addr} onClick={confirm}>Confirm location</button>
      </div>
    </div>
  )
}
