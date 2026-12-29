import React, { useEffect, useState } from 'react'
import { owner, track, uploadPhoto, currentUser, signOutEmail } from '../lib/api.js'
import { vacancyText } from '../lib/constants.js'
import { Tracker } from './Owner.jsx'
import { timeAgo } from '../components/ui.jsx'
import { go, goBack } from '../App.jsx'

// "My PG" for owners: progress of each verification request
export default function MyPG() {
  const [leads, setLeads] = useState(null)
  const [err, setErr] = useState('')
  const [asking, setAsking] = useState(null)   // id of the request waiting for "Yes, cancel"
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(null) // id of the request whose listing is open for editing
  const [me, setMe] = useState('')             // the signed-in email: only its own requests are listed
  useEffect(() => { currentUser().then(e => setMe(e || '')).catch(() => {}) }, [])
  const switchAccount = async () => { await signOutEmail(); try { localStorage.removeItem('sp_owner_flow') } catch {} window.location.replace('./#/my-pg'); window.location.reload() }
  const load = () => owner.myLeads().then(setLeads).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  const cancel = async (l) => {
    setBusy(true); setErr('')
    try {
      await owner.cancel(l.id); track('owner_cancel')
      setAsking(null); setNote(`Request for ${l.pg_name} cancelled.`); await load()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="page owner">
      <header className="top simple"><button className="icon-btn" onClick={() => goBack('/')}>‹</button><b>My PG</b><span /></header>
      <div className="pad">
        {me && (
          <div className="account-line">
            <span>Signed in as <b>{me}</b>Only requests sent from this email are shown here, and only this email can cancel them.</span>
            <button className="link-btn small" onClick={switchAccount}>Switch account</button>
          </div>
        )}
        {err && <div className="notice error">{err}</div>}
        {note && <div className="notice">{note}</div>}
        {!leads && !err && <div className="skeleton" style={{ height: 180 }} />}
        {leads && leads.length === 0 && (
          <div className="empty">You haven't registered a PG yet.
            <button className="btn btn-primary btn-block" onClick={() => go('/owner')}>Get your PG verified</button></div>
        )}
        {leads?.map(l => (
          <div key={l.id} className="mypg-card">
            <div className="row-between"><h3>{l.pg_name}</h3><small className="muted">{timeAgo(l.created_at)}</small></div>
            {l.visit_time && <p className="muted small">Preferred visit time: {l.visit_time}</p>}
            {me && <p className="muted small">Sent from {me}</p>}
            <Tracker status={l.status} />
            <div className="admin-actions">
              {!l.has_details && l.status !== 'verified' && <button className="btn btn-small btn-outline" onClick={() => go('/owner?lead=' + l.id)}>Add rent & photos</button>}
              {l.listing && editing !== l.id && <button className="btn btn-small btn-primary" onClick={() => setEditing(l.id)}>Update rent, beds & photos</button>}
              {l.pg_id && l.pg_verified && <button className="btn btn-small btn-outline" onClick={() => go('/pg/' + l.pg_id)}>{l.listing ? 'View listing & reply to reviews' : 'View your listing'}</button>}
              {l.status !== 'verified' && asking !== l.id && <button className="btn btn-small btn-ghost cancel-link" onClick={() => setAsking(l.id)}>Cancel request</button>}
            </div>
            {l.listing && vacancyText(l.listing) && editing !== l.id && <p className="small muted">Shown to students: 🛏️ {vacancyText(l.listing)}</p>}
            {editing === l.id && <ListingEditor lead={l} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); setNote('Listing updated ✓ Students see the changes now.'); await load() }} />}
            {asking === l.id && (
              <div className="confirm-box">
                <p>Cancel the verification request for <b>{l.pg_name}</b>? Our team will not visit. You can register again any time.</p>
                <div className="admin-actions">
                  <button className="btn btn-small btn-danger" disabled={busy} onClick={() => cancel(l)}>{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
                  <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => setAsking(null)}>Keep it</button>
                </div>
              </div>
            )}
          </div>
        ))}
        {leads && leads.length > 0 && <button className="btn btn-ghost btn-block" onClick={() => { try { localStorage.removeItem('sp_owner_flow') } catch {} go('/owner') }}>＋ Register another PG</button>}
      </div>
    </div>
  )
}

// Verified owners keep their listing fresh: rent, free beds, photos. The database checks every change.
function ListingEditor({ lead, onClose, onSaved }) {
  const L = lead.listing || {}
  const [v, setV] = useState({ rent_min: L.rent_min ?? '', rent_max: L.rent_max ?? '', beds_free: L.beds_free ?? '', free_from: L.free_from || '' })
  const mine = L.my_photos || []
  const [removed, setRemoved] = useState([])
  const [added, setAdded] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k, x) => setV(o => ({ ...o, [k]: x }))
  const total = (L.photos || []).length - removed.length + added.length
  const addPhotos = async (files) => {
    for (const f of [...files].slice(0, Math.max(0, 10 - total))) {
      try { const u = await uploadPhoto(f, 'owners'); setAdded(a => [...a, u]) } catch (x) { setErr(x.message) }
    }
  }
  const save = async () => {
    setErr('')
    const lo = v.rent_min === '' ? null : Number(v.rent_min), hi = v.rent_max === '' ? null : Number(v.rent_max)
    if ([lo, hi].some(x => x != null && (x < 1000 || x > 100000))) return setErr('Rent should be between ₹1,000 and ₹1,00,000 per month.')
    if (lo != null && hi != null && lo > hi) return setErr('"Rent from" is more than "Rent up to". Please swap them.')
    setBusy(true)
    try {
      await owner.updatePg(lead.pg_id, { ...v, add_photos: added, remove_photos: removed })
      track('owner_update_listing', lead.pg_id); onSaved()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const today = new Date().toISOString().slice(0, 10)
  return (
    <div className="listing-editor">
      <div className="two">
        <label>Rent from (₹/month)<input className="input" inputMode="numeric" value={v.rent_min} onChange={e => set('rent_min', e.target.value.replace(/\D/g, ''))} /></label>
        <label>Rent up to (₹/month)<input className="input" inputMode="numeric" value={v.rent_max} onChange={e => set('rent_max', e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      <div className="two">
        <label>Beds free<input className="input" inputMode="numeric" placeholder="0 = full" value={v.beds_free} onChange={e => set('beds_free', e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
        <label>Free from<input className="input" type="date" min={today} value={v.free_from} onChange={e => set('free_from', e.target.value)} /></label>
      </div>
      <small className="muted">Students see free beds for 30 days after you update. Update again to keep it showing.</small>
      <div className="field"><span className="field-label">Photos ({total}/10)</span>
        <div className="photo-row">
          {(L.photos || []).filter(u => !removed.includes(u)).map(u => (
            <div key={u} className="thumb-x"><img src={u} alt="" />
              {mine.includes(u) && <button type="button" aria-label="Remove photo" onClick={() => setRemoved(r => [...r, u])}>✕</button>}</div>
          ))}
          {added.map(u => <div key={u} className="thumb-x"><img src={u} alt="" /><button type="button" aria-label="Remove photo" onClick={() => setAdded(a => a.filter(x => x !== u))}>✕</button></div>)}
          {total < 10 && <label className="add-photo">＋<input type="file" accept="image/*" multiple hidden onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>}
        </div>
        <small className="muted">You can remove photos you added. Photos from our team's visit stay.</small>
      </div>
      {err && <div className="notice error">{err}</div>}
      <div className="admin-actions">
        <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
