import React, { useEffect, useState } from 'react'
import { admin, uploadPhoto } from '../lib/api.js'
import { mapsLink } from '../components/LocationPicker.jsx'
import { PILLARS, AMENITIES, CHECKLIST, ISSUE_LABEL, POSITIVE, OWNER_STEPS } from '../lib/constants.js'
import { VerifiedBadge, Toast, timeAgo } from '../components/ui.jsx'
import { go } from '../App.jsx'

// Team-only page: #/admin  (protected by the passphrase stored in the database)
export default function Admin({ pgs, refresh }) {
  const [pass, setPass] = useState(() => sessionStorage.getItem('sp_admin') || '')
  const [dash, setDash] = useState(null)
  const [tab, setTab] = useState('dash')
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [q, setQ] = useState('')
  const [funnel, setFunnel] = useState(null)
  useEffect(() => { if (dash) admin.ownerFunnel(pass).then(setFunnel).catch(() => {}) }, [dash]) // eslint-disable-line

  const load = async (p = pass) => {
    try { const d = await admin.dashboard(p); setDash(d); sessionStorage.setItem('sp_admin', p); setErr('') }
    catch (x) { setErr(x.message); setDash(null) }
  }
  useEffect(() => { if (pass) load() }, []) // eslint-disable-line
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2500) }

  if (!dash) return (
    <div className="page center">
      <form className="done" onSubmit={e => { e.preventDefault(); load() }}>
        <img src="./icon.svg" alt="" style={{ width: 56 }} />
        <h2>SafePlate team</h2>
        <p className="muted">Enter the team passphrase</p>
        <input className="input" type="password" value={pass} onChange={e => setPass(e.target.value)} autoFocus />
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block">Open admin</button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => go('/')}>Back to app</button>
      </form>
    </div>
  )

  if (edit) return <PgEditor pass={pass} pg={edit} onClose={async (saved, id) => {
    const lead = edit.__lead; setEdit(null)
    if (saved) {
      if (lead && id) { try { await admin.linkOwnerLead(pass, lead.id, id) } catch (x) { flash(x.message) } }
      await refresh(); await load(); flash(lead ? 'Saved and linked to the owner request ✓' : 'Saved ✓')
      if (lead) setTab('owners')
    }
  }} />

  const helpedTotal = dash.helped_yes + dash.helped_no
  const allTags = Object.entries(dash.issue_counts || {}).sort((a, b) => b[1] - a[1])
  const issues = allTags.filter(([k]) => !POSITIVE.has(k))
  const goods = allTags.filter(([k]) => POSITIVE.has(k))
  const t = q.toLowerCase()

  return (
    <div className="page admin">
      <header className="top simple">
        <button className="icon-btn" onClick={() => go('/')}>‹</button><b>SafePlate Admin</b>
        <button className="icon-btn" onClick={() => { sessionStorage.removeItem('sp_admin'); setDash(null); setPass('') }}>⎋</button>
      </header>
      <div className="tabs">
        {[['dash', 'Dashboard'], ['pgs', 'PGs'], ['owners', 'Owners'], ['areas', 'Areas'], ['reviews', 'Reviews'], ['visits', 'Visits']].map(([k, l]) =>
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'dash' && (
        <div className="pad">
          <div className="kpis">
            <Kpi n={dash.sessions} l="Unique visitors" />
            <Kpi n={helpedTotal ? Math.round(100 * dash.helped_yes / helpedTotal) + '%' : '–'} l={`"Helped me decide" (${helpedTotal} answers)`} />
            <Kpi n={dash.reviews} l={`Reviews (${dash.resident_reviews} via QR)`} />
            <Kpi n={dash.visit_requests} l="Visit requests" />
            <Kpi n={dash.pgs_verified} l={`Verified PGs (of ${dash.pgs_total})`} />
          </div>
          {funnel && (
            <>
              <h3>PG owner funnel</h3>
              <div className="funnel">
                {[['Tapped "Own a PG?"', funnel.clicked], ['Started form', funnel.started], ['Sent request', funnel.submitted], ['Added details', funnel.details], ['Verified', funnel.verified]].map(([l, n], i, arr) => (
                  <div key={l} className="funnel-row"><span>{l}</span><div className="bar"><div className="bar-fill" style={{ width: (arr[0][1] ? 100 * n / Math.max(...arr.map(a => a[1])) : 0) + '%', background: '#93370D' }} /></div><b>{n}</b></div>
                ))}
              </div>
            </>
          )}
          <h3>Problems reported by residents</h3>
          {issues.length === 0 && <p className="muted">No reviews yet.</p>}
          {issues.map(([k, n]) => (
            <div key={k} className="issue-row"><span>{ISSUE_LABEL[k] || k}</span><div className="bar"><div className="bar-fill" style={{ width: (100 * n / issues[0][1]) + '%', background: '#B42318' }} /></div><b>{n}</b></div>
          ))}
          <h3>What residents like</h3>
          {goods.length === 0 && <p className="muted">No positives tagged yet.</p>}
          {goods.map(([k, n]) => (
            <div key={k} className="issue-row"><span>{ISSUE_LABEL[k] || k}</span><div className="bar"><div className="bar-fill" style={{ width: (100 * n / goods[0][1]) + '%', background: '#0E7C66' }} /></div><b>{n}</b></div>
          ))}
          <p className="muted small">Tip: these numbers are your “grading” evidence — which share of problems are food vs hygiene vs amenities vs security.</p>
        </div>
      )}

      {tab === 'pgs' && (
        <div className="pad">
          <button className="btn btn-primary btn-block" onClick={() => setEdit({ verified: true, amenities: [], photos: [], audit_checklist: {} })}>＋ Onboard a new PG</button>
          <input className="input" placeholder="Search PGs…" value={q} onChange={e => setQ(e.target.value)} style={{ margin: '12px 0' }} />
          {(pgs || []).filter(p => !t || p.name.toLowerCase().includes(t)).sort((a, b) => (b.source === 'resident' && !b.verified) - (a.source === 'resident' && !a.verified)).map(p => (
            <div key={p.id} className="admin-row">
              <div><b>{p.name}</b><small>{p.verified ? '✓ Verified' : p.source === 'resident' ? '🏠 Added by resident' : 'Web listing'} · {p.score?.review_count || 0} reviews</small></div>
              <div className="admin-actions">
                {p.verified && <button className="btn btn-small btn-ghost" onClick={() => go('/poster/' + p.id)}>QR poster</button>}
                <button className="btn btn-small btn-outline" onClick={() => setEdit(p)}>{p.verified ? 'Edit' : 'Verify'}</button>
                {p.source === 'resident' && !p.verified && <button className="btn btn-small btn-ghost" onClick={async () => {
                  if (!window.confirm(`Delete "${p.name}" and its reviews? This cannot be undone.`)) return
                  try { await admin.deletePg(pass, p.id); refresh() } catch (x) { alert(x.message) }
                }}>Delete</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'areas' && <Areas pass={pass} flash={flash} />}
      {tab === 'owners' && <Owners pass={pass} flash={flash} pgs={pgs} onEdit={setEdit} />}

      {tab === 'reviews' && (
        <div className="pad">
          <ReviewChecks pass={pass} flash={flash} onChange={async () => { await load(); await refresh() }} />
          <h3>All recent reviews</h3>
          {dash.recent_reviews.length === 0 && <p className="muted">No reviews yet.</p>}
          {dash.recent_reviews.map(r => (
            <div key={r.id} className={'admin-review' + (r.hidden ? ' hidden' : '')}>
              <div className="row-between"><b>{r.pg}</b><small>{timeAgo(r.created_at)}</small></div>
              <div className="small">{r.name}{r.anonymous ? ' (anonymous)' : ''} · {r.phone} · {r.proof ? `proof: ${r.proof}` : 'no proof'}{r.status !== 'published' ? ` · ${r.status}` : ''}</div>
              <div className="small">🥘{r.food} 🧹{r.hygiene} 🛠️{r.amenities} 🔒{r.security}</div>
              {r.comment && <p className="small">{r.comment}</p>}
              <button className="btn btn-small btn-ghost" onClick={async () => { await admin.hideReview(pass, r.id, !r.hidden); await load(); await refresh() }}>
                {r.hidden ? 'Show again' : 'Hide (fake/abusive)'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'visits' && (
        <div className="pad">
          {dash.visits.length === 0 && <p className="muted">No visit requests yet.</p>}
          {dash.visits.map(v => (
            <div key={v.id} className="admin-review">
              <div className="row-between"><b>{v.pg}</b><small>{timeAgo(v.created_at)}</small></div>
              <div>{v.name} · <a href={'tel:' + v.phone}>{v.phone}</a></div>
              <div className="small muted">Moving: {v.move_in}{v.message ? ' · ' + v.message : ''}</div>
            </div>
          ))}
        </div>
      )}
      <Toast msg={toast} />
    </div>
  )
}

function Owners({ pass, flash, pgs, onEdit }) {
  const [leads, setLeads] = useState(null)
  const [show, setShow] = useState('open')
  const load = () => admin.ownerLeads(pass).then(setLeads).catch(e => flash(e.message))
  useEffect(() => { load() }, []) // eslint-disable-line
  const set = async (l, st) => { await admin.setOwnerLead(pass, l.id, st); load() }
  // open the PG editor pre-filled from the request (existing Google listing or a new PG)
  const coords = (l) => { const m = String(l.message || '').match(/(\d{2}\.\d+),\s*(\d{2}\.\d+)/); return m ? { lat: +m[1], lng: +m[2] } : null }
  const openEditor = (l) => {
    const base = (l.pg_id && pgs?.find(p => p.id === l.pg_id)) || { name: l.pg_name, address: l.area, sector: (String(l.area || '').match(/\d{1,3}/) || [])[0], amenities: [], photos: [], audit_checklist: {} }
    const c = coords(l)
    onEdit({ ...base, verified: true, lat: base.lat ?? c?.lat, lng: base.lng ?? c?.lng,
      rent_min: base.rent_min ?? l.rent_min, rent_max: base.rent_max ?? l.rent_max, gender: base.gender || l.gender, meals: base.meals || l.meals,
      amenities: [...new Set([...(base.amenities || []), ...(l.amenities || [])])],
      photos: [...(l.photos || []), ...(base.photos || [])].slice(0, 10),
      audit_checklist: base.audit_checklist || {}, __lead: l })
  }
  if (!leads) return <div className="pad muted">Loading…</div>
  const open = leads.filter(l => !['verified', 'rejected', 'cancelled'].includes(l.status))
  const list = show === 'open' ? open : leads
  const wa = (l) => `https://wa.me/91${l.phone}?text=${encodeURIComponent(`Hi ${l.owner_name}, this is the SafePlate team about verifying ${l.pg_name}. When can we visit? (You chose: ${l.visit_time || 'any time'})`)}`
  return (
    <div className="pad">
      <div className="tabs-mini">
        <button className={show === 'open' ? 'on' : ''} onClick={() => setShow('open')}>Open ({open.length})</button>
        <button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>All ({leads.length})</button>
      </div>
      {list.length === 0 && <p className="muted">No owner requests here.</p>}
      {list.map(l => (
        <div key={l.id} className="admin-review owner-lead">
          <div className="row-between"><b>{l.pg_name}{l.status === 'cancelled' && <span className="issue" style={{ marginLeft: 6 }}>Cancelled by owner</span>}</b><small>{timeAgo(l.created_at)}</small></div>
          <div className="small">{l.claimed_name ? <>🔗 Claimed listing: <b>{l.claimed_name}</b></> : '🆕 New PG (not on SafePlate yet)'}{l.area ? ' · ' + l.area : ''}{l.beds ? ' · ' + l.beds + ' beds' : ''}</div>
          <div>{l.owner_name} · <a href={'tel:' + l.phone}>{l.phone}</a>{l.email ? <small className="muted"> · {l.email}</small> : null}</div>
          <div className="small muted">
            {[l.visit_time && 'Visit: ' + l.visit_time, l.rent_min && `₹${l.rent_min}–${l.rent_max || l.rent_min}`, l.gender, l.meals, (l.amenities || []).length && l.amenities.length + ' amenities', l.message].filter(Boolean).join(' · ')}
          </div>
          {coords(l) && <a className="btn btn-small btn-outline" style={{ marginTop: 6 }} href={mapsLink(coords(l).lat, coords(l).lng)} target="_blank" rel="noreferrer">📍 Open in Google Maps</a>}
          {l.photos?.length > 0 && <div className="thumbs">{l.photos.map(u => <img key={u} src={u} alt="" />)}</div>}
          <div className="chips wrap" style={{ marginTop: 8 }}>
            {OWNER_STEPS.map(([st, label]) => (
              <button key={st} className={'chip small' + (l.status === st ? ' on' : '')} onClick={() => set(l, st)}>{label.replace(' ✓', '')}</button>
            ))}
            <button className={'chip small' + (l.status === 'rejected' ? ' on bad' : '')} onClick={() => set(l, 'rejected')}>Rejected</button>
          </div>
          <div className="admin-actions" style={{ marginTop: 8 }}>
            <a className="btn btn-small btn-wa" href={wa(l)} target="_blank" rel="noreferrer">WhatsApp</a>
            <button className="btn btn-small btn-primary" onClick={() => openEditor(l)}>{l.pg_verified ? 'Edit listing' : 'Audit & verify listing'}</button>
          </div>
        </div>
      ))}
    </div>
  )
}

function Areas({ pass, flash }) {
  const [areas, setAreas] = useState(null)
  const [name, setName] = useState('')
  const load = () => admin.areas(pass).then(setAreas).catch(e => flash(e.message))
  useEffect(() => { load() }, []) // eslint-disable-line
  const set = async (a, st) => { await admin.setArea(pass, a.id, st, st === 'active' ? 10 : null); flash(st === 'active' ? a.name + ' approved' : a.name + ' removed'); load() }
  const add = async (e) => { e.preventDefault(); await admin.addArea(pass, name); setName(''); flash('Added'); load() }
  if (!areas) return <div className="pad muted">Loading…</div>
  const req = areas.filter(a => a.status === 'requested')
  const act = areas.filter(a => a.status === 'active')
  const swept = act.filter(a => a.basic_at).length, full = act.filter(a => a.full_at).length
  const d = (x) => x ? new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'
  return (
    <div className="pad">
      <div className="kpis">
        <Kpi n={`${swept}/${act.length}`} l="Areas listed (basic sweep)" />
        <Kpi n={`${full}/${act.length}`} l="Areas with photos + reviews" />
      </div>
      <p className="muted small">The scraper runs every Sunday on the free Apify credit and works through this list. Approved requests go first.</p>
      <h3>Requested by users ({req.length})</h3>
      {req.length === 0 && <p className="muted small">No new requests.</p>}
      {req.map(a => (
        <div key={a.id} className="area-row">
          <div><b>{a.name}</b><small>{a.request_count} request{a.request_count > 1 ? 's' : ''}</small></div>
          <div className="admin-actions">
            <button className="btn btn-small btn-primary" onClick={() => set(a, 'active')}>Approve</button>
            <button className="btn btn-small btn-ghost" onClick={() => set(a, 'rejected')}>Reject</button>
          </div>
        </div>
      ))}
      <form onSubmit={add} className="decide-more" style={{ margin: '16px 0' }}>
        <input className="input" placeholder="Add an area, e.g. Sector 57" value={name} onChange={e => setName(e.target.value)} required />
        <button className="btn btn-primary">Add</button>
      </form>
      <h3>In rotation ({act.length})</h3>
      {act.map(a => (
        <div key={a.id} className="area-row">
          <div><b>{a.name}</b><small>Listed {d(a.basic_at)} · Full {d(a.full_at)}{a.last_found != null ? ` · ${a.last_found} PGs` : ''}</small></div>
          <button className="btn btn-small btn-ghost" onClick={() => set(a, 'rejected')}>Remove</button>
        </div>
      ))}
    </div>
  )
}

const Kpi = ({ n, l }) => <div className="kpi"><b>{n}</b><span>{l}</span></div>

function PgEditor({ pass, pg, onClose }) {
  const [p, setP] = useState({ ...pg, audit_checklist: { ...(pg.audit_checklist || {}) }, amenities: [...(pg.amenities || [])], photos: [...(pg.photos || [])] })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k, v) => setP(x => ({ ...x, [k]: v }))
  const toggleAmenity = (k) => set('amenities', p.amenities.includes(k) ? p.amenities.filter(a => a !== k) : [...p.amenities, k])

  const here = () => navigator.geolocation.getCurrentPosition(
    pos => setP(x => ({ ...x, lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) })),
    () => setErr('Could not get location. Allow location access or type it in.'), { enableHighAccuracy: true })

  const addPhotos = async (files) => {
    for (const f of [...files]) { try { const u = await uploadPhoto(f, 'reviews'); setP(x => ({ ...x, photos: [...x.photos, u] })) } catch (x) { setErr(x.message) } }
  }

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const out = { ...p }
    ;['lat', 'lng', 'rent_min', 'rent_max', ...PILLARS.map(x => 'audit_' + x.key)].forEach(k => { out[k] = out[k] === '' || out[k] == null ? null : Number(out[k]) })
    ;['score', 'created_at', 'verified_at', 'source', 'web_rating', 'web_review_count', 'ext_ref', '__lead', 'dist'].forEach(k => delete out[k])
    try { const id = await admin.savePg(pass, out); onClose(true, id) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  return (
    <div className="page admin">
      <header className="top simple"><button className="icon-btn" onClick={() => onClose(false)}>‹</button><b>{pg.id ? 'Edit PG' : 'Onboard PG'}</b><span /></header>
      <form className="pad form" onSubmit={save}>
        <label className="switch-row"><span>{p.verified ? <VerifiedBadge small /> : 'Mark as Verified by SafePlate'}</span>
          <input type="checkbox" checked={!!p.verified} onChange={e => set('verified', e.target.checked)} /></label>

        <label>PG name<input className="input" required value={p.name || ''} onChange={e => set('name', e.target.value)} /></label>
        <label>Address<input className="input" value={p.address || ''} onChange={e => set('address', e.target.value)} /></label>
        <div className="two">
          <label>Sector<input className="input" value={p.sector || ''} onChange={e => set('sector', e.target.value)} /></label>
          <label>For
            <select className="input" value={p.gender || ''} onChange={e => set('gender', e.target.value || null)}>
              <option value="">—</option><option value="boys">Boys</option><option value="girls">Girls</option><option value="coed">Co-ed</option>
            </select>
          </label>
        </div>
        <div className="two">
          <label>Rent from (₹)<input className="input" inputMode="numeric" value={p.rent_min ?? ''} onChange={e => set('rent_min', e.target.value)} /></label>
          <label>Rent up to (₹)<input className="input" inputMode="numeric" value={p.rent_max ?? ''} onChange={e => set('rent_max', e.target.value)} /></label>
        </div>
        <label>Meals<input className="input" placeholder="e.g. Breakfast + Dinner" value={p.meals || ''} onChange={e => set('meals', e.target.value)} /></label>
        <div className="two">
          <label>Latitude<input className="input" value={p.lat ?? ''} onChange={e => set('lat', e.target.value)} /></label>
          <label>Longitude<input className="input" value={p.lng ?? ''} onChange={e => set('lng', e.target.value)} /></label>
        </div>
        <button type="button" className="btn btn-small btn-outline" onClick={here}>📍 Use my current location (stand at the PG gate)</button>

        <h3>Team audit scores (1–5)</h3>
        {PILLARS.map(x => (
          <label key={x.key} className="slider-row">{x.icon} {x.label}
            <input type="range" min="1" max="5" step="0.5" value={p['audit_' + x.key] ?? 3} onChange={e => set('audit_' + x.key, e.target.value)} />
            <b>{p['audit_' + x.key] ?? '–'}</b>
          </label>
        ))}

        <h3>Checklist</h3>
        {CHECKLIST.map(([k, l]) => (
          <div key={k} className="check3">
            <span>{l}</span>
            <div>
              <button type="button" className={'chip small' + (p.audit_checklist[k] === true ? ' on' : '')} onClick={() => set('audit_checklist', { ...p.audit_checklist, [k]: true })}>Yes</button>
              <button type="button" className={'chip small' + (p.audit_checklist[k] === false ? ' on bad' : '')} onClick={() => set('audit_checklist', { ...p.audit_checklist, [k]: false })}>No</button>
            </div>
          </div>
        ))}
        <label>Team notes (shown publicly)<textarea className="input" rows={2} value={p.audit_notes || ''} onChange={e => set('audit_notes', e.target.value)} /></label>

        <h3>Amenities</h3>
        <div className="chips wrap">{AMENITIES.map(([k, l]) => <button type="button" key={k} className={'chip small' + (p.amenities.includes(k) ? ' on' : '')} onClick={() => toggleAmenity(k)}>{l}</button>)}</div>

        <h3>Photos</h3>
        <div className="thumbs">
          {p.photos.map(u => <div key={u} className="thumb-x"><img src={u} alt="" referrerPolicy="no-referrer" /><button type="button" onClick={() => set('photos', p.photos.filter(x => x !== u))}>✕</button></div>)}
          <label className="add-photo">＋<input type="file" accept="image/*" multiple hidden onChange={e => addPhotos(e.target.files)} /></label>
        </div>

        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Saving…' : 'Save PG'}</button>
      </form>
    </div>
  )
}

// Team checks: rent-receipt reviews waiting, reported reviews, older reviews without proof
function ReviewChecks({ pass, flash, onChange }) {
  const [q, setQ] = useState(null)
  const [img, setImg] = useState({})
  const load = () => admin.reviewQueue(pass).then(setQ).catch(e => flash(e.message))
  useEffect(() => { load() }, []) // eslint-disable-line
  if (!q) return <p className="muted">Loading checks…</p>
  const decide = async (id, ok) => { await admin.decideReview(pass, id, ok); flash(ok ? 'Review published, receipt deleted' : 'Review rejected, receipt deleted'); await load(); await onChange() }
  const verify = async (id) => { await admin.teamVerify(pass, id); flash('Marked as checked by team'); await load(); await onChange() }
  const hide = async (id) => { await admin.hideReview(pass, id, true); flash('Review hidden'); await load(); await onChange() }
  return (
    <div className="checks">
      <h3>📄 Rent receipts to check ({q.pending.length})</h3>
      {q.pending.length === 0 && <p className="muted small">Nothing waiting.</p>}
      {q.pending.map(r => (
        <div key={r.id} className="admin-review">
          <div className="row-between"><b>{r.pg}</b><small>{timeAgo(r.created_at)}</small></div>
          <div className="small">{r.name} · {r.email} · moved in {r.moved_in?.slice(0, 7)}{r.still_living === false ? ' (moved out)' : ''}</div>
          <div className="small">🥘{r.food} 🧹{r.hygiene} 🛠️{r.amenities} 🔒{r.security}</div>
          {r.comment && <p className="small">{r.comment}</p>}
          {img[r.id] ? <img className="proof-img" src={img[r.id]} alt="Rent receipt" /> :
            <button className="btn btn-small btn-outline" onClick={async () => setImg({ ...img, [r.id]: await admin.reviewProof(pass, r.id) })}>View receipt</button>}
          <p className="small muted">Check: PG name or address matches, a date in the last few months, a name. Don't save the photo.</p>
          <div className="admin-actions">
            <button className="btn btn-small btn-primary" onClick={() => decide(r.id, true)}>✓ Real resident, publish</button>
            <button className="btn btn-small btn-ghost" onClick={() => decide(r.id, false)}>✕ Reject</button>
          </div>
        </div>
      ))}
      <h3>⚑ Reported reviews ({q.reported.length})</h3>
      {q.reported.length === 0 && <p className="muted small">No reports.</p>}
      {q.reported.map(r => (
        <div key={r.id} className={'admin-review' + (r.hidden ? ' hidden' : '')}>
          <div className="row-between"><b>{r.pg}</b><small>{r.n} report{r.n > 1 ? 's' : ''}</small></div>
          <div className="small">{r.name} · {r.email} · proof: {r.proof || 'none'}</div>
          {r.comment && <p className="small">{r.comment}</p>}
          {r.reasons?.length > 0 && <div className="small">Reasons: {r.reasons.join(' · ')}</div>}
          {!r.hidden && <button className="btn btn-small btn-ghost" onClick={() => hide(r.id)}>Hide this review</button>}
        </div>
      ))}
      {q.unverified.length > 0 && <>
        <h3>🕰️ Older reviews without proof ({q.unverified.length})</h3>
        <p className="muted small">Written before resident checks. They don't count in scores until your team confirms them (e.g. you called the person).</p>
        {q.unverified.map(r => (
          <div key={r.id} className="admin-review">
            <div className="row-between"><b>{r.pg}</b><small>{timeAgo(r.created_at)}</small></div>
            <div className="small">{r.name} · {r.email}</div>
            {r.comment && <p className="small">{r.comment}</p>}
            <div className="admin-actions">
              <button className="btn btn-small btn-outline" onClick={() => verify(r.id)}>✓ Team checked, count it</button>
              <button className="btn btn-small btn-ghost" onClick={() => hide(r.id)}>Hide</button>
            </div>
          </div>
        ))}
      </>}
    </div>
  )
}
