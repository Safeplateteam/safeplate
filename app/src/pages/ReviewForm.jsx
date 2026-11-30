import React, { useEffect, useState } from 'react'
import { submitReview, addPg, uploadPhoto, track, EMAIL_OTP, verifiedEmail, sendEmailCode, checkEmailCode, signOutEmail } from '../lib/api.js'
import { PILLARS } from '../lib/constants.js'
import { StarsInput, VerifiedBadge } from '../components/ui.jsx'
import { go, goBack } from '../App.jsx'
import { pushBack } from '../lib/back.js'
import LocationPicker, { sectorOf } from '../components/LocationPicker.jsx'

const LABELS = ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Excellent']

export default function ReviewForm({ pg, pgs, code, onDone }) {
  const [r, setR] = useState({ food: 0, hygiene: 0, amenities: 0, security: 0, issues: [], comment: '', name: '', phone: '', months_stayed: '', notes: {} })
  const [photos, setPhotos] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const [vEmail, setVEmail] = useState(null) // email verified with a one-time code
  useEffect(() => { if (EMAIL_OTP) verifiedEmail().then(setVEmail) }, [])

  useEffect(() => { track('review_start', pg?.id || null, { qr: !!code }) }, [pg, code])

  // keep a draft on the phone so nothing is lost if the user leaves the app (e.g. to copy the email code)
  const draftKey = pg ? 'sp_draft_' + pg.id : null
  const [draftLoaded, setDraftLoaded] = useState(false)
  useEffect(() => {
    if (!draftKey) return
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null')
      if (d && Date.now() - d.at < 7 * 86400000) { setR(x => ({ ...x, ...d.r })); setPhotos(d.photos || []) }
    } catch {}
    setDraftLoaded(true)
  }, [draftKey])
  useEffect(() => {
    if (!draftKey || !draftLoaded || done) return
    try { localStorage.setItem(draftKey, JSON.stringify({ r, photos, at: Date.now() })) } catch {}
  }, [r, photos, draftKey, draftLoaded, done])

  // no PG chosen yet → let them pick one (or add theirs)
  if (!pg) return <PickPg pgs={pgs} onAdded={onDone} />

  if (done) return (
    <div className="page center">
      <div className="done">
        <div className="done-icon">🎉</div>
        <h2>Thank you!</h2>
        <p>Your review of <b>{pg.name}</b> is live. You just helped someone moving to Gurgaon pick a safer PG.</p>
        <button className="btn btn-primary btn-block" onClick={() => go('/pg/' + pg.id)}>See the PG page</button>
        <button className="btn btn-ghost btn-block" onClick={() => go('/')}>Explore other PGs</button>
      </div>
    </div>
  )

  const set = (k, v) => setR({ ...r, [k]: v })
  const toggleIssue = (k) => set('issues', r.issues.includes(k) ? r.issues.filter(x => x !== k) : [...r.issues, k])
  const phoneOk = EMAIL_OTP ? !!vEmail : /^[6-9]\d{9}$/.test(r.phone.replace(/\D/g, '').slice(-10))
  const ready = PILLARS.every(p => r[p.key] > 0) && r.name.trim().length >= 2 && phoneOk

  const addPhotos = async (files) => {
    setErr('')
    for (const f of [...files].slice(0, 4 - photos.length)) {
      try { const url = await uploadPhoto(f); setPhotos(p => [...p, url]) } catch (x) { setErr(x.message) }
    }
  }

  const send = async (e) => {
    e.preventDefault()
    if (!ready) { setErr(EMAIL_OTP && !vEmail ? 'Please rate all four sections, add your name and verify your email.' : 'Please rate all four sections and add your name and a valid mobile number.'); return }
    setBusy(true); setErr('')
    try {
      await submitReview({
        pg_id: pg.id, qr: code || null, name: r.name.trim(), phone: EMAIL_OTP ? null : r.phone.replace(/\D/g, '').slice(-10),
        food: r.food, hygiene: r.hygiene, amenities: r.amenities, security: r.security,
        issues: r.issues, comment: [r.comment.trim(), ...PILLARS.filter(p => (r.notes?.[p.key] || '').trim()).map(p => `${p.icon} ${p.label}: ${r.notes[p.key].trim()}`)].filter(Boolean).join('\n').slice(0, 800) || null, photos, months_stayed: r.months_stayed ? Number(r.months_stayed) : null,
      })
      track('review_submit', pg.id, { qr: !!code, photos: photos.length, issues: r.issues.length })
      try { localStorage.removeItem(draftKey) } catch {}
      onDone && onDone(); setDone(true); window.scrollTo(0, 0)
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  return (
    <div className="page review-page">
      <header className="top simple"><button className="icon-btn" onClick={() => goBack('/pg/' + pg.id)}>‹</button><b>Rate your PG</b><span /></header>
      <form className="pad form" onSubmit={send}>
        <div className="review-pg">
          <h2>{pg.name}</h2>
          {pg.verified && <VerifiedBadge small />}
          {code && <div className="notice ok small">📍 You scanned this PG's SafePlate poster. Your review will be tagged as a <b>Resident</b> review.</div>}
        </div>

        {PILLARS.map(p => (
          <div key={p.key} className="rate-block" style={{ '--c': p.color }}>
            <div className="rate-head"><span>{p.icon}</span><div><b>{p.label}</b><small>{p.question}</small></div></div>
            <StarsInput value={r[p.key]} onChange={v => set(p.key, v)} />
            <div className="rate-label">{LABELS[r[p.key]] || 'Tap to rate'}</div>
            <div className="issue-pick">
              <small className="good-label">👍 What's good?</small>
              <div>
                {p.positives.map(([k, l]) => (
                  <button type="button" key={k} className={'chip small' + (r.issues.includes(k) ? ' on good' : '')} onClick={() => toggleIssue(k)}>{l}</button>
                ))}
              </div>
              <small className="bad-label">👎 Any problems?</small>
              <div>
                {p.issues.map(([k, l]) => (
                  <button type="button" key={k} className={'chip small' + (r.issues.includes(k) ? ' on bad' : '')} onClick={() => toggleIssue(k)}>{l}</button>
                ))}
                <button type="button" className={'chip small' + (r.notes?.[p.key] != null ? ' on' : '')}
                  onClick={() => set('notes', { ...(r.notes || {}), [p.key]: r.notes?.[p.key] != null ? undefined : '' })}>✏️ Other</button>
              </div>
              {r.notes?.[p.key] != null && (
                <input className="input other-input" maxLength={200} autoFocus placeholder={`Write about the ${p.label.toLowerCase()}…`}
                  value={r.notes[p.key]} onChange={e => set('notes', { ...r.notes, [p.key]: e.target.value })} />
              )}
            </div>
          </div>
        ))}

        <label>Anything else people should know? (optional)
          <textarea className="input" rows={3} maxLength={800} value={r.comment} onChange={e => set('comment', e.target.value)}
            placeholder="e.g. Paneer every day, RO not serviced, owner fixes things fast…" />
        </label>

        <div className="photo-pick">
          <b>Add photos</b><small>Food, kitchen, room — real photos make reviews trusted (max 4)</small>
          <div className="thumbs">
            {photos.map(u => <img key={u} src={u} alt="" />)}
            {photos.length < 4 && (
              <label className="add-photo">＋<input type="file" accept="image/*" multiple hidden onChange={e => addPhotos(e.target.files)} /></label>
            )}
          </div>
        </div>

        <div className="two">
          <label>Your name<input className="input" required maxLength={40} placeholder="e.g. Rahul S." value={r.name} onChange={e => set('name', e.target.value)} /></label>
          <label>Months stayed<input className="input" inputMode="numeric" maxLength={3} value={r.months_stayed} onChange={e => set('months_stayed', e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        {EMAIL_OTP ? <EmailVerify email={vEmail} onChange={setVEmail} pgId={pg.id} /> : (
          <label>Mobile number<input className="input" required inputMode="numeric" placeholder="10-digit mobile" value={r.phone} onChange={e => set('phone', e.target.value)} />
            <small className="muted">Only used to stop fake and duplicate reviews. Never shown publicly.</small>
          </label>
        )}

        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Posting…' : 'Post review'}</button>
      </form>
    </div>
  )
}

// Email + one-time code. No password, no account screens; stays signed in on this device.
function EmailVerify({ email, onChange, pgId }) {
  const [addr, setAddr] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState('email')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (email) return (
    <div className="pe-box">
      <div className="pe-done">✓ Verified as {email}</div>
      <button type="button" className="btn btn-small btn-ghost" onClick={async () => { await signOutEmail(); onChange(null) }}>Use a different email</button>
    </div>
  )
  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.trim())) { setErr('Please enter a valid email address.'); return }
    setBusy(true); setErr('')
    try { await sendEmailCode(addr); setStep('code'); track('email_code_sent', pgId) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const verify = async () => {
    setBusy(true); setErr('')
    try { const e = await checkEmailCode(addr, code); onChange(e); track('email_verified', pgId) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="pe-box">
      <b>Verify your email</b>
      <small className="muted">We send a one-time code. Stops fake reviews. Your email is never shown publicly.</small>
      {step === 'email' ? (
        <div className="decide-more" style={{ marginTop: 10 }}>
          <input className="input" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={addr} onChange={e => setAddr(e.target.value)} />
          <button type="button" className="btn btn-primary" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send code'}</button>
        </div>
      ) : (
        <>
          <p className="small muted" style={{ margin: '8px 0' }}>Code sent to <b>{addr}</b>. Check your inbox and spam folder.</p>
          <div className="decide-more">
            <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={10} placeholder="Enter code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
            <button type="button" className="btn btn-primary" disabled={busy || code.length < 6} onClick={verify}>{busy ? 'Checking…' : 'Verify'}</button>
          </div>
          <button type="button" className="btn btn-small btn-ghost" onClick={() => { setStep('email'); setCode('') }}>Change email / resend</button>
        </>
      )}
      {err && <div className="notice error">{err}</div>}
    </div>
  )
}

// "Which PG do you live in?" — search by name, sector or area; add the PG if it isn't listed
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
