import React, { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import { IconBack } from '../components/icons.jsx'
import { savedLocation } from '../lib/location.js'
import { km } from '../lib/rank.js'
import { track } from '../lib/api.js'
import { goBack } from '../App.jsx'

// In-app directions on our own map. Free, open-source routing (OpenStreetMap data), no key, no billing.
const ROUTERS = {
  walk: ['https://routing.openstreetmap.de/routed-foot/route/v1/driving/'],
  drive: ['https://routing.openstreetmap.de/routed-car/route/v1/driving/', 'https://router.project-osrm.org/route/v1/driving/'],
}
async function fetchRoute(mode, from, to) {
  let last
  for (const base of ROUTERS[mode]) {
    try {
      const r = await fetch(`${base}${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson&steps=true`)
      const d = await r.json()
      if (d.code === 'Ok' && d.routes?.[0]) return d.routes[0]
      last = new Error('No route found')
    } catch (e) { last = e }
  }
  throw last || new Error('No route found')
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const ARROW = { left: '↰', right: '↱', 'slight left': '↖', 'slight right': '↗', 'sharp left': '↰', 'sharp right': '↱', straight: '↑', uturn: '⤺' }
function stepText(s, pgName) {
  const m = s.maneuver || {}, mod = m.modifier || '', road = s.name ? ` onto ${s.name}` : ''
  switch (m.type) {
    case 'depart': return `Head ${COMPASS[Math.round((m.bearing_after || 0) / 45) % 8]}${s.name ? ` on ${s.name}` : ''}`
    case 'arrive': return `You've arrived at ${pgName}`
    case 'roundabout': case 'rotary': return `At the roundabout, take exit ${m.exit || 1}${road}`
    case 'fork': return `Keep ${mod.replace('slight ', '') || 'straight'}${road}`
    case 'merge': return `Merge ${mod}${road}`
    case 'continue': case 'new name': return mod === 'straight' || !mod ? `Go straight${road}` : `Continue ${mod}${road}`
    case 'end of road': return `At the end of the road, turn ${mod}${road}`
    default: return mod === 'uturn' ? 'Make a U-turn' : mod === 'straight' ? `Go straight${road}` : `Turn ${mod}${road}`
  }
}
const arrow = (s) => s.maneuver?.type === 'arrive' ? '📍' : s.maneuver?.type === 'depart' ? '↑' : (ARROW[s.maneuver?.modifier] || '↑')
const dist = (m) => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`
const mins = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }
// distance (km) from a point to the route line, roughly
function offRoute(p, line) {
  let best = Infinity
  for (let i = 0; i < line.length; i += 2) best = Math.min(best, km(p, line[i]))
  return best
}

export default function Directions({ pg }) {
  const box = useRef(null), map = useRef(null), layers = useRef({})
  const [mode, setMode] = useState('walk')
  const [me, setMe] = useState(null)          // [lat, lng]
  const [from, setFrom] = useState(null)      // where the current route starts
  const [src, setSrc] = useState('')          // 'gps' | 'saved'
  const [route, setRoute] = useState(null)
  const [times, setTimes] = useState({})      // minutes for each way of travel, once known
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(true)
  const [open, setOpen] = useState(false)     // steps list expanded
  const [follow, setFollow] = useState(true)
  const lastRoute = useRef(0)
  const to = pg && pg.lat ? [pg.lat, pg.lng] : null

  // map
  useEffect(() => {
    if (!to) return
    map.current = L.map(box.current, { zoomControl: false, attributionControl: true, zoomSnap: 0.5 }).setView(to, 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map.current)
    layers.current.pg = L.marker(to, { icon: L.divIcon({ className: '', html: `<div class="pin pin-dest">🏠 ${pg.name.length > 18 ? pg.name.slice(0, 17) + '…' : pg.name}</div>`, iconSize: [10, 30], iconAnchor: [5, 30] }) }).addTo(map.current)
    map.current.on('dragstart', () => setFollow(false))
    const fix = () => map.current && map.current.invalidateSize()
    const t = setTimeout(fix, 200)
    return () => { clearTimeout(t); map.current.remove(); map.current = null }
  }, [pg?.id]) // eslint-disable-line

  // live position (stays inside the app); falls back to the area the user picked
  useEffect(() => {
    if (!to) return
    let gotGps = false
    const fallback = () => { const s = savedLocation(); if (!gotGps && s) { setMe([s.lat, s.lng]); setSrc('saved') } else if (!gotGps) { setBusy(false); setErr('Allow location to see the route from where you are.') } }
    if (!navigator.geolocation) { fallback(); return }
    const id = navigator.geolocation.watchPosition(
      p => { gotGps = true; setSrc('gps'); setErr(''); setMe([p.coords.latitude, p.coords.longitude]) },
      () => fallback(),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 })
    const t = setTimeout(fallback, 9000)
    return () => { navigator.geolocation.clearWatch(id); clearTimeout(t) }
  }, [pg?.id]) // eslint-disable-line

  // (re)plan the route: on start, on mode change, and when the user walks off the route
  useEffect(() => {
    if (!me || !to) return
    const line = route?.geometry?.coordinates?.map(([lng, lat]) => [lat, lng])
    const needs = !from || !route || route.mode !== mode || (line && offRoute(me, line) > 0.06 && Date.now() - lastRoute.current > 20000)
    if (!needs) return
    lastRoute.current = Date.now()
    setBusy(true)
    fetchRoute(mode, me, to)
      .then(r => { setRoute({ ...r, mode }); setTimes(t => ({ ...t, [mode]: r.duration })); setFrom(me); setErr(''); track('directions_route', pg.id, { mode, km: Math.round(r.distance / 100) / 10 }) })
      .catch(() => setErr('Could not load the route right now. Check your internet and try again.'))
      .finally(() => setBusy(false))
  }, [me, mode]) // eslint-disable-line

  // draw route + me
  useEffect(() => {
    if (!map.current) return
    const L_ = layers.current
    if (route) {
      const line = route.geometry.coordinates.map(([lng, lat]) => [lat, lng])
      L_.casing && L_.casing.remove(); L_.line && L_.line.remove()
      L_.casing = L.polyline(line, { color: '#fff', weight: 10, opacity: 1 }).addTo(map.current)
      L_.line = L.polyline(line, { color: mode === 'walk' ? '#1E7A5C' : '#2563EB', weight: 6, opacity: .95, dashArray: mode === 'walk' ? '1 10' : null, lineCap: 'round' }).addTo(map.current)
      if (follow && !L_.fitted) { map.current.fitBounds(L_.line.getBounds(), { paddingTopLeft: [40, 150], paddingBottomRight: [40, 40], maxZoom: 17 }); L_.fitted = true }
    }
    if (me) {
      if (!L_.me) L_.me = L.circleMarker(me, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }).addTo(map.current)
      else L_.me.setLatLng(me)
      if (follow && L_.fitted && src === 'gps') map.current.panTo(me, { animate: true })
    }
  }, [route, me]) // eslint-disable-line
  useEffect(() => { if (layers.current) layers.current.fitted = false }, [mode])

  const steps = route?.legs?.[0]?.steps || []
  // which turn is next: at a turn → that turn; after passing it → the one after
  const passed = useRef(0)
  useEffect(() => { passed.current = 0 }, [route])
  const nextIdx = useMemo(() => {
    if (!me || !steps.length) return 0
    let near = -1
    steps.forEach((s, i) => { const [lng, lat] = s.maneuver.location; if (km(me, [lat, lng]) < 0.025) near = i })
    if (near >= 0) { passed.current = Math.max(passed.current, near); return near }
    return Math.min(steps.length - 1, passed.current + (passed.current > 0 || (from && km(me, from) > 0.03) ? 1 : 0))
  }, [me, steps, from])
  const left = to && me ? km(me, to) : null
  const arrived = left != null && left < 0.04 && src === 'gps'
  const next = steps[nextIdx]

  if (!to) return (
    <div className="page"><header className="top simple"><button className="icon-btn" onClick={() => goBack('/')}><IconBack size={20} /></button><b>Directions</b><span /></header>
      <div className="empty-state"><b>Location of this PG isn't known yet</b></div></div>
  )

  return (
    <div className="dir">
      <div className="dir-top">
        <button className="round-btn" onClick={() => goBack('/pg/' + pg.id)} aria-label="Back"><IconBack size={20} sw={2.4} /></button>
        <div className="dir-to"><small>Directions to</small><b>{pg.name}</b></div>
      </div>
      <div className="dir-modes">
        {[['walk', '🚶 Walk'], ['drive', '🛵 Bike / Car']].map(([k, l]) => (
          <button key={k} className={mode === k ? 'on' : ''} onClick={() => { setMode(k); setFollow(true); track('directions_mode', pg.id, { k }) }}>{l}
            {times[k] != null && <small>{mins(times[k])}</small>}</button>
        ))}
      </div>
      <div ref={box} className="dir-map" />
      {!follow && <button className="dir-recenter" onClick={() => { setFollow(true); if (me) map.current.setView(me, 17) }}>◎ Re-centre</button>}

      <div className={'dir-card' + (open ? ' open' : '')}>
        {err && !route && <div className="notice error">{err}</div>}
        {busy && !route && !err && <div className="dir-loading"><span className="spin" /> Finding the best route…</div>}
        {route && <>
          {arrived ? (
            <div className="dir-next arrived"><span>📍</span><div><b>You've arrived</b><small>{pg.name}</small></div></div>
          ) : next && (
            <div className="dir-next"><span>{arrow(next)}</span><div><b>{stepText(next, pg.name)}</b><small>{next.distance ? `then ${dist(next.distance)}` : ''}</small></div></div>
          )}
          <div className="dir-sum">
            <div><b>{mins(route.duration)}</b><small>{dist(route.distance)}{src === 'gps' ? <span className="live"> · ● Live</span> : null}</small></div>
            <button className="btn btn-soft btn-small" onClick={() => setOpen(!open)}>{open ? 'Hide steps' : `All ${steps.length} steps`}</button>
          </div>
          {src === 'saved' && <small className="muted dir-note">Starting from the area you picked. Allow location for live directions.</small>}
          {open && <ol className="dir-steps">{steps.map((s, i) => (
            <li key={i} className={i < nextIdx ? 'done' : i === nextIdx ? 'now' : ''}><span>{arrow(s)}</span><div><b>{stepText(s, pg.name)}</b>{s.distance > 0 && <small>{dist(s.distance)}</small>}</div></li>
          ))}</ol>}
          <small className="dir-credit">Route by OpenStreetMap · times are estimates</small>
        </>}
      </div>
    </div>
  )
}
