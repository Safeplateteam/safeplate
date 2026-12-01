import React, { useEffect, useState } from 'react'
import { addPg, uploadPhoto, track } from '../lib/api.js'
import ReviewGame from '../components/ReviewGame.jsx'
import { go, goBack } from '../App.jsx'
import { pushBack } from '../lib/back.js'
import LocationPicker, { sectorOf } from '../components/LocationPicker.jsx'


export default function ReviewForm({ pg, pgs, code, onDone }) {
  useEffect(() => { track('review_start', pg?.id || null, { qr: !!code }) }, [pg, code])
  if (!pg) return <PickPg pgs={pgs} onAdded={onDone} />
  return <ReviewGame key={pg.id} pg={pg} pgs={pgs} code={code} onSubmitted={onDone} onBack={() => goBack('/pg/' + pg.id)} />
}

function PickPg({ pgs, onAdded }) {
  const [pick, setPick] = useState('')
  const [add, setAdd] = useState(null) // { name, area, gender, lat, lng }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [picking, setPicking] = useState(false)
  const adding = !!add
  useEffect(() => (adding ? pushBack(() => setAdd(null)) : undefined), [adding]) // phone back closes the add form
  const t = pick.trim().toLowerCase()
  const sec = t.match(/^(?:sector|sec)?\s*-?\s*(\d{1,3})$/)
  const list = (pgs || [])
    .filter(p => !t || (sec ? p.sector === sec[1] : [p.name, p.address, p.sector && 'sector ' + p.sector].join(' ').toLowerCase().includes(t)))
    .sort((a, b) => b.verified - a.verified || a.name.localeCompare(b.name)).slice(0, 40)

  const startAdd = () => { setErr(''); setAdd({ name: sec ? '' : pick.trim(), area: sec ? 'Sector ' + sec[1] : '', gender: '', lat: null, lng: null, photos: [] }); track('add_pg_open') }
  const [uploading, setUploading] = useState(0)
  const addPhotos = async (files) => {
    for (const file of [...files].slice(0, 5 - add.photos.length)) {
      setUploading(n => n + 1)
      try { const u = await uploadPhoto(file, 'reviews'); setAdd(a => ({ ...a, photos: [...a.photos, u].slice(0, 5) })) }
      catch (x) { setErr(x.message) } finally { setUploading(n => n - 1) }
    }
  }
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const id = await addPg({ name: add.name, area: add.area, gender: add.gender, lat: add.lat ?? '', lng: add.lng ?? '', photos: add.photos })
      track('add_pg', id, { located: add.lat != null, photos: add.photos.length })
      await onAdded?.()                       // reload the list so the new PG opens
      go('/review/' + id, { replace: true })
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  if (add && picking) return (
    <LocationPicker initial={add.lat != null ? add : null} onClose={() => setPicking(false)} onPick={(loc) => {
      setPicking(false)
      setAdd(a => ({ ...a, lat: loc.lat, lng: loc.lng, address: loc.address, area: a.area || (sectorOf(loc.address) ? 'Sector ' + sectorOf(loc.address) : loc.address.split(',')[0]) }))
    }} />
  )
  if (add) return (
    <div className="page">
      <header className="top simple"><button className="icon-btn" onClick={() => setAdd(null)}>‹</button><b>Add your PG</b><span /></header>
      <form className="pad form" onSubmit={save}>
        <p className="muted">Add the PG you live in, then rate it. It will show as <b>"Added by a resident"</b> until our team visits and verifies it.</p>
        <label>PG name<input className="input" required autoFocus maxLength={80} placeholder="e.g. Roost PG for Boys" value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} /></label>
        <label>Sector or area<input className="input" required maxLength={60} placeholder="e.g. Sector 30 or DLF Phase 3" value={add.area} onChange={e => setAdd({ ...add, area: e.target.value })} /></label>
        <div className="field-label">For</div>
        <div className="chips wrap">{[['boys', 'Boys'], ['girls', 'Girls'], ['coed', 'Co-ed']].map(([k, l]) => (
          <button type="button" key={k} className={'chip' + (add.gender === k ? ' on' : '')} onClick={() => setAdd({ ...add, gender: add.gender === k ? '' : k })}>{l}</button>))}
        </div>
        <div className="field">
          <span className="field-label">PG location <small className="muted">(optional, puts it on the map)</small></span>
          <button type="button" className={'loc-field' + (add.lat != null ? ' set' : '')} onClick={() => setPicking(true)}>
            <span>📍</span>
            <span><b>{add.lat != null ? (add.address || 'Location set') : 'Set location on map'}</b><small>{add.lat != null ? 'Tap to change' : 'Search or move the pin'}</small></span>
          </button>
        </div>
        <div className="photo-pick">
          <b>Photos <small className="muted">(optional, up to 5)</small></b><small>Building, room, kitchen or food. Real photos only.</small>
          <div className="thumbs">
            {add.photos.map(u => <div key={u} className="thumb-x"><img src={u} alt="" /><button type="button" onClick={() => setAdd({ ...add, photos: add.photos.filter(x => x !== u) })}>✕</button></div>)}
            {uploading > 0 && <div className="thumb-x uploading">…</div>}
            {add.photos.length + uploading < 5 && <label className="add-photo">＋<input type="file" accept="image/*" multiple hidden onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>}
          </div>
        </div>
        <p className="muted small">Location only puts the PG on the map. Your name and email are never shown with it.</p>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy || uploading > 0}>{busy ? 'Adding…' : uploading ? 'Uploading photos…' : 'Add PG and rate it'}</button>
      </form>
    </div>
  )

  return (
    <div className="page">
      <header className="top simple"><button className="icon-btn" onClick={() => goBack('/')}>‹</button><b>Rate your PG</b><span /></header>
      <div className="pad">
        <p className="muted">Which PG do you live in?</p>
        <input className="input" autoFocus placeholder="Search PG name or sector…" value={pick} onChange={e => setPick(e.target.value)} />
        {t.length >= 2 && (
          <button className="pick add-pick" onClick={startAdd}>
            <b>＋ {list.length ? 'Not in the list? Add your PG' : `Add "${pick.trim()}" and rate it`}</b><small>Takes 30 seconds</small>
          </button>
        )}
        <div className="pick-list">
          {list.map(p => (
            <button key={p.id} className="pick" onClick={() => go('/review/' + p.id)}>
              <b>{p.name}</b><small>{p.address || (p.sector && 'Sector ' + p.sector)}</small>
            </button>
          ))}
          {t && !list.length && <p className="muted small">No PG found for "{pick.trim()}".</p>}
        </div>
        {t.length < 2 && <button className="btn btn-ghost btn-block" onClick={startAdd}>＋ My PG isn't listed, add it</button>}
      </div>
    </div>
  )
}
