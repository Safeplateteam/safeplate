import React, { useEffect, useMemo, useRef, useState } from 'react'
import { owner, uploadPhoto, track } from '../lib/api.js'
import { AMENITIES, CHECKLIST, GENDER_LABEL, OWNER_STEPS, VISIT_TIMES, DEMAND_MIN, MEAL_OPTIONS } from '../lib/constants.js'
import { VerifiedBadge, Toast } from '../components/ui.jsx'
import { go, goBack } from '../App.jsx'
import LocationPicker, { sectorOf } from '../components/LocationPicker.jsx'

// PG owner flow: intro → find your PG (claim) → contact → optional details → done
const SAVE = 'sp_owner_flow'
export const MIN_PHOTOS = 5   // owners must show at least 5 real photos; there is no upper limit
const blank = { step: 'intro', pg_id: null, isNew: false, lead: null, c: { owner_name: '', phone: '', visit_time: '', pg_name: '', area: '', loc: null },
  d: { rent_min: '', rent_max: '', gender: '', meals: '', amenities: [], photos: [] } }

export default function Owner({ pgs, query, onRefresh }) {
  // Back into a form step of a request that was already sent → skip it (handled in an effect below)
  const [stale] = useState(() => {
    if (query?.lead || !window.history.state?.ownerStep) return false
    try {
      const s = JSON.parse(localStorage.getItem(SAVE) || 'null')
      return !(s && Date.now() - s.at < 86400000 && ['intro', 'find', 'contact'].includes(s.step))
    } catch { return true }
  })
  useEffect(() => { if (stale) window.history.back() }, [stale])
  const [f, setF] = useState(() => {
    // resume an unfinished flow (e.g. Android closed the app) or jump to details from "My PG"
    if (query?.lead) return { ...blank, step: 'details', lead: query.lead }
    // only an unsent form is resumed; once sent, rent & photos are added from "My PG"
    try { const s = JSON.parse(localStorage.getItem(SAVE) || 'null'); if (s && Date.now() - s.at < 86400000 && ['intro', 'find', 'contact'].includes(s.step)) return s } catch {}
    return blank
  })
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [demand, setDemand] = useState(null)
  const [mine, setMine] = useState([])
  const [picking, setPicking] = useState(false)

  useEffect(() => { if (!stale) try { localStorage.setItem(SAVE, JSON.stringify({ ...f, at: Date.now() })) } catch {} }, [f]) // eslint-disable-line
  useEffect(() => { track('owner_open'); owner.myLeads().then(setMine).catch(() => {}) }, [])
  useEffect(() => { window.scrollTo(0, 0); setErr('') }, [f.step])
  // Steps live in browser history (added only when the owner taps, never on their own — Chrome skips
  // pages that add history without a tap), so the phone / browser back button walks back step by step.
  const fRef = useRef(f); fRef.current = f
  const goStep = (step, patch = {}) => {
    if (step === 'find') onRefresh?.()   // a PG the team just added shows up at once
    window.history.pushState({ ...(window.history.state || {}), ownerStep: step }, '', window.location.href)
    setF(x => ({ ...x, ...patch, step }))
  }
  const replaceStep = (step, patch = {}) => {
    window.history.replaceState({ ...(window.history.state || {}), ownerStep: step }, '', window.location.href)
    setF(x => ({ ...x, ...patch, step }))
  }
  useEffect(() => {
    window.history.replaceState({ ...(window.history.state || {}), ownerStep: fRef.current.step }, '', window.location.href)
    const onPop = (e) => {
      if (!window.location.hash.startsWith('#/owner')) return          // leaving the owner screen
      if (stale) { window.history.back(); return }                       // still skipping old form steps
      const step = e.state?.ownerStep || 'intro'
      // once the request is sent, back skips the form steps and leaves the flow
      if (fRef.current.lead && ['intro', 'find', 'contact'].includes(step)) { window.history.back(); return }
      setF(x => ({ ...x, step }))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // leave the flow for "My PG": back if we came from there, otherwise replace this screen
  const toMyPg = () => { try { localStorage.removeItem(SAVE) } catch {} query?.lead ? goBack('/my-pg') : go('/my-pg', { replace: true }) }

  const pg = useMemo(() => (f.pg_id && pgs ? pgs.find(p => p.id === f.pg_id) : null), [f.pg_id, pgs])
  const sector = pg?.sector || (f.c.area.match(/\d{1,3}/) || [])[0]
  useEffect(() => { if (sector) owner.demand(sector).then(setDemand).catch(() => {}) }, [sector])

  const set = (patch) => setF(x => ({ ...x, ...patch }))
  const setC = (k, v) => setF(x => ({ ...x, c: { ...x.c, [k]: v } }))
  const setD = (k, v) => setF(x => ({ ...x, d: { ...x.d, [k]: v } }))

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!pgs || t.length < 2) return []
    const sec = t.match(/^(?:sector\s*|sec\s*)?(\d{1,3})$/)
    if (sec) return pgs.filter(p => p.sector === sec[1]).slice(0, 25)
    // every word must appear somewhere: "phogat 46" finds "Phogat PG, Sector 46"
    const words = t.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !['pg', 'sector', 'sec'].includes(w))
    if (!words.length) return []
    const hay = (p) => [p.name, p.address, p.sector && 'sector ' + p.sector].join(' ').toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
    return pgs.filter(p => { const h = hay(p); return words.every(w => h.includes(w)) }).slice(0, 25)
  }, [q, pgs])

  const submitContact = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const phone = f.c.phone.replace(/\D/g, '').slice(-10)
    if (!/^[6-9]\d{9}$/.test(phone)) { setErr('Please enter a valid 10-digit mobile number.'); setBusy(false); return }
    if (!f.c.visit_time) { setErr('Please pick a good time for our visit.'); setBusy(false); return }
    try {
      const id = await owner.submit({
        owner_name: f.c.owner_name, phone, visit_time: f.c.visit_time, pg_id: f.pg_id || '',
        pg_name: pg ? pg.name : f.c.pg_name, area: pg ? (pg.sector ? 'Sector ' + pg.sector : pg.address) : f.c.area,
        // location goes to the team as text + coordinates (Admin shows an "Open in Google Maps" link)
        message: !pg && f.c.loc ? `📍 ${f.c.loc.address} · ${f.c.loc.lat},${f.c.loc.lng}` : '',
      })
      track('owner_submit', f.pg_id, { claimed: !!f.pg_id })
      replaceStep('details', { lead: id })
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  const submitDetails = async () => {
    setBusy(true); setErr('')
    // rent is per bed per month: catch typos (an extra zero, min above max) before sending
    const rent = f.d.rent_min ? Number(f.d.rent_min) : null   // one box: rent per bed per month
    if (rent != null && (rent < 1000 || rent > 100000)) { setErr('Rent should be between ₹1,000 and ₹1,00,000 per month. Please check the number.'); setBusy(false); return }
    if (f.d.photos.length < MIN_PHOTOS) { setErr(`Please add at least ${MIN_PHOTOS} photos (room, kitchen, food, washroom, building). Or tap "Skip for now" and add them later from My PG.`); setBusy(false); return }
    try {
      await owner.submit({ id: f.lead, ...f.d, rent_max: f.d.rent_min })
      track('owner_details', f.pg_id, { photos: f.d.photos.length })
      replaceStep('done')
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  const [uploading, setUploading] = useState(0)   // photos still uploading
  const addPhotos = async (files) => {
    const list = [...files]; setUploading(list.length)
    for (const file of list) {
      try { const u = await uploadPhoto(file, 'owners'); setF(x => ({ ...x, d: { ...x.d, photos: [...x.d.photos, u] } })) } catch (x) { setErr(x.message) }
      setUploading(n => n - 1)
    }
  }

  const header = (title, back) => (
    <header className="top simple"><button className="icon-btn" onClick={back}>‹</button><b>{title}</b><span /></header>
  )
  const showDemand = demand && demand.views + demand.visits >= DEMAND_MIN

  if (stale) return <div className="page" />

  // ── 1. Intro ──
  if (f.step === 'intro') return (
    <div className="page owner">
      {header('For PG owners', () => goBack('/'))}
      <div className="pad">
        <div className="owner-hero">
          <VerifiedBadge />
          <h1>Get your PG verified by SafePlate</h1>
          <p>People moving to Gurgaon trust verified PGs first. Show them your PG is clean, safe and serves good food.</p>
        </div>
        <div className="owner-perks">
          <div>✓ <b>"Verified by SafePlate"</b> badge on your listing</div>
          <div>✓ Shown <b>first</b>, above unverified PGs</div>
          <div>✓ Visit requests from people moving to Gurgaon</div>
          <div>✓ Real resident ratings that build trust</div>
          <div className="free">Free during our pilot</div>
        </div>
        <h3 className="mt">What our team checks on the visit</h3>
        <ul className="checklist">{CHECKLIST.map(([k, l]) => <li key={k} className="ok">☑ {l}</li>)}</ul>
        <p className="muted small">Our team visits once (about 20 minutes). We never charge for verification during the pilot and owners cannot edit or remove resident reviews. <a className="link" onClick={() => go('/verification')}>What verification means →</a></p>
        <button className="btn btn-primary btn-block btn-lg" onClick={() => { goStep('find'); track('owner_form_start') }}>Find your PG</button>
        {mine.length > 0 && <button className="btn btn-ghost btn-block" onClick={() => go('/my-pg')}>Already applied? See your status ({mine.length})</button>}
      </div>
    </div>
  )

  // ── 2. Find your PG ──
  if (f.step === 'find') return (
    <div className="page owner">
      {header('Find your PG', () => window.history.back())}
      <div className="pad">
        <Progress at={1} />
        <p className="muted">Your PG may already be on SafePlate. Search by name or sector.</p>
        <input className="input" autoFocus placeholder="PG name or sector, e.g. 30" value={q} onChange={e => setQ(e.target.value)} />
        <div className="pick-list">
          {results.map(p => (
            <div key={p.id} className="pick row-between">
              <div><b>{p.name}</b><small>{p.sector ? 'Sector ' + p.sector : ''}{p.address ? ' · ' + p.address.split(',').slice(0, 2).join(',') : ''}</small></div>
              {p.verified ? <span className="badge badge-sm badge-muted">Verified</span>
                : <button className="btn btn-small btn-primary" onClick={() => { goStep('contact', { pg_id: p.id, isNew: false }); track('owner_claim', p.id) }}>This is my PG</button>}
            </div>
          ))}
          {q.trim().length >= 2 && results.length === 0 && <p className="muted small">No match. You can add it as a new PG.</p>}
        </div>
        <button className="btn btn-outline btn-block" onClick={() => goStep('contact', { pg_id: null, isNew: true })}>My PG isn't listed, add it</button>
      </div>
    </div>
  )

  // ── 3. Contact (required) ──
  if (f.step === 'contact' && picking) return (
    <LocationPicker initial={f.c.loc} onClose={() => setPicking(false)} onPick={(loc) => {
      setPicking(false)
      setF(x => ({ ...x, c: { ...x.c, loc, area: x.c.area || (sectorOf(loc.address) ? 'Sector ' + sectorOf(loc.address) : loc.address.split(',')[0]) } }))
    }} />
  )
  if (f.step === 'contact') return (
    <div className="page owner">
      {header('Your details', () => window.history.back())}
      <form className="pad form" onSubmit={submitContact}>
        <Progress at={2} />
        {pg ? (
          <div className="claimed"><small>Your PG</small><b>{pg.name}</b><span>{pg.sector ? 'Sector ' + pg.sector : pg.address}</span></div>
        ) : (
          <>
            <label>PG name<input className="input" required maxLength={100} value={f.c.pg_name} onChange={e => setC('pg_name', e.target.value)} /></label>
            <label>Area / sector<input className="input" required maxLength={120} placeholder="e.g. Sector 30" value={f.c.area} onChange={e => setC('area', e.target.value)} /></label>
            <div className="field">
              <span className="field-label">PG location <small className="muted">(helps our team reach you)</small></span>
              <button type="button" className={'loc-field' + (f.c.loc ? ' set' : '')} onClick={() => setPicking(true)}>
                <span>📍</span>
                <span><b>{f.c.loc ? f.c.loc.address : 'Set location on map'}</b><small>{f.c.loc ? 'Tap to change' : 'Search or move the pin on the map'}</small></span>
              </button>
            </div>
          </>
        )}
        {showDemand && (
          <div className="demand">📈 In Sector {sector} this week: <b>{demand.views}</b> PG views and <b>{demand.visits}</b> visit requests on SafePlate.</div>
        )}
        <label>Your name<input className="input" required maxLength={60} value={f.c.owner_name} onChange={e => setC('owner_name', e.target.value)} /></label>
        <label>Mobile number<input className="input" required inputMode="numeric" placeholder="10-digit mobile" value={f.c.phone} onChange={e => setC('phone', e.target.value)} />
          <small className="muted">Only the SafePlate team sees this.</small></label>
        <div className="field">
          <span className="field-label">Best time for our visit</span>
          <div className="chips wrap">{VISIT_TIMES.map(t => (
            <button type="button" key={t} className={'chip' + (f.c.visit_time === t ? ' on' : '')} onClick={() => setC('visit_time', t)}>{t}</button>
          ))}</div>
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Sending…' : 'Request verification visit'}</button>
      </form>
    </div>
  )

  // ── 4. Details (optional, speeds up the visit) ──
  if (f.step === 'details') return (
    <div className="page owner">
      {header('PG details (optional)', toMyPg)}
      <div className="pad form">
        <Progress at={3} />
        <div className="notice ok small">✓ Request sent! Add a few details now and our visit will be quicker. You can skip this.</div>
        <div className="two">
          <label style={{ gridColumn: '1 / -1' }}>Rent per month (₹)<input className="input" inputMode="numeric" placeholder="e.g. 9000" value={f.d.rent_min} onChange={e => setD('rent_min', e.target.value.replace(/\D/g, '').slice(0, 6))} />
            <small className="muted">Lowest rent for one bed. Tell our team about other room types on the call.</small></label>
        </div>
        <div className="field"><span className="field-label">For</span>
          <div className="chips wrap">{Object.entries(GENDER_LABEL).map(([k, l]) => (
            <button type="button" key={k} className={'chip' + (f.d.gender === k ? ' on' : '')} onClick={() => setD('gender', k)}>{l}</button>
          ))}</div>
        </div>
        <label>Meals
          <select className="input" value={f.d.meals} onChange={e => setD('meals', e.target.value)}>
            <option value="">Select</option>{MEAL_OPTIONS.map(m => <option key={m}>{m}</option>)}
          </select>
        </label>
        <div className="field"><span className="field-label">Amenities</span>
          <div className="chips wrap">{AMENITIES.map(([k, l]) => (
            <button type="button" key={k} className={'chip small' + (f.d.amenities.includes(k) ? ' on' : '')}
              onClick={() => setD('amenities', f.d.amenities.includes(k) ? f.d.amenities.filter(a => a !== k) : [...f.d.amenities, k])}>{l}</button>
          ))}</div>
        </div>
        <div className="photo-pick">
          <b>Photos (at least {MIN_PHOTOS})</b><small>Room, kitchen, food, washroom, building. Add as many as you like. Real photos only.</small>
          <div className="thumbs">
            {f.d.photos.map(u => <div key={u} className="thumb-x"><img src={u} alt="" /><button type="button" onClick={() => setD('photos', f.d.photos.filter(x => x !== u))}>✕</button></div>)}
            <label className="add-photo">＋<input type="file" accept="image/*" multiple hidden onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>
          </div>
          <small className={'photo-count' + (f.d.photos.length >= MIN_PHOTOS ? ' ok' : '')}>
            {uploading > 0 ? `Uploading ${uploading} photo${uploading > 1 ? 's' : ''}…` : f.d.photos.length >= MIN_PHOTOS ? `✓ ${f.d.photos.length} photos added` : `${f.d.photos.length} of ${MIN_PHOTOS} photos added`}
          </small>
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy || uploading > 0} onClick={submitDetails}>{busy ? 'Saving…' : 'Save details'}</button>
        <button className="btn btn-ghost btn-block" onClick={() => replaceStep('done')}>Skip for now</button>
      </div>
      <Toast msg={toast} />
    </div>
  )

  // ── 5. Done ──
  return (
    <div className="page center">
      <div className="done">
        <div className="done-icon">🎉</div>
        <h2>Thank you!</h2>
        <p>The SafePlate team will call you within 2 days to schedule the visit.</p>
        <Tracker status="new" />
        <p className="small muted">Before the visit, keep proof that you own or manage the PG ready: electricity bill, rent agreement or ID. <a className="link" onClick={() => go('/verification')}>What we check</a></p>
        <button className="btn btn-primary btn-block" onClick={toMyPg}>See my PG status</button>
        <button className="btn btn-ghost btn-block" onClick={() => { try { localStorage.removeItem(SAVE) } catch {} go('/', { replace: true }) }}>Back to home</button>
      </div>
    </div>
  )
}

function Progress({ at }) {
  return (
    <div className="steps">
      {['Find PG', 'Your details', 'PG details'].map((l, i) => <div key={l} className={i + 1 <= at ? 'on' : ''}><i>{i + 1}</i>{l}</div>)}
    </div>
  )
}

export function Tracker({ status }) {
  if (status === 'rejected') return <div className="notice error small">Not approved this time. Our team will tell you why on call.</div>
  // "verified" is the finish line: every step shows as done
  const idx = status === 'verified' ? OWNER_STEPS.length : OWNER_STEPS.findIndex(s => s[0] === status)
  return (
    <ol className="tracker">
      {OWNER_STEPS.map(([k, l, d], i) => (
        <li key={k} className={i < idx ? 'step-done' : i === idx ? 'now' : ''}><b>{l}</b><small>{d}</small></li>
      ))}
    </ol>
  )
}
