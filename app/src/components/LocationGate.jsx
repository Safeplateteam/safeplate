import React, { useEffect, useState } from 'react'
import LocationPicker from './LocationPicker.jsx'
import { pushBack } from '../lib/back.js'
import { gps, areaName, saveLocation, skipLocation } from '../lib/location.js'
import { track } from '../lib/api.js'

// Full-screen "Find PGs near you" step shown when the app opens and we don't know the user's location yet.
export default function LocationGate({ onDone, onSkip, canClose }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [picking, setPicking] = useState(false)
  useEffect(() => (canClose ? pushBack(onSkip) : undefined), []) // eslint-disable-line

  const useMine = async () => {
    setBusy(true); setErr('')
    try {
      const p = await gps({ accurate: true, fresh: true })
      const loc = { ...p, label: await areaName(p.lat, p.lng), source: 'gps' }
      saveLocation(loc); track('location_gps'); onDone(loc)
    } catch (x) { setErr(x.message + '. You can search an area instead.'); track('location_denied') } finally { setBusy(false) }
  }
  if (picking) return <LocationPicker title="Where are you looking?" onClose={() => setPicking(false)} onPick={(l) => {
    const loc = { lat: l.lat, lng: l.lng, label: l.address.split(',').slice(0, 2).join(','), source: 'manual' }
    saveLocation(loc); track('location_manual'); onDone(loc)
  }} />

  return (
    <div className="loc-gate">
      <div className="lg-art" aria-hidden="true">
        <div className="lg-ring r1" /><div className="lg-ring r2" />
        <div className="lg-pin">📍</div>
        <span className="lg-house h1">🏠</span><span className="lg-house h2">🏢</span><span className="lg-house h3">🏠</span>
      </div>
      <h1>Find PGs near you</h1>
      <p>Allow location to see trusted PGs around you first, with distance from where you are.</p>
      {err && <div className="notice error">{err}</div>}
      <button className="btn btn-primary btn-block btn-lg" disabled={busy} onClick={useMine}>{busy ? 'Finding you…' : '📍 Use my current location'}</button>
      <button className="btn btn-outline btn-block btn-lg" onClick={() => setPicking(true)}>🔎 Search an area or sector</button>
      <button className="btn btn-ghost btn-block" onClick={() => { skipLocation(); track('location_skip'); onSkip() }}>Not now</button>
      <small className="muted">Your location stays on your phone. It is only used to sort PGs by distance.</small>
    </div>
  )
}
