import React, { useEffect, useState } from 'react'
import { uploadPhoto, currentUser, signOutEmail } from '../lib/api.js'
import { admin } from '../lib/adminApi.js'
import Login from '../components/Login.jsx'
import { mapsLink } from '../components/LocationPicker.jsx'
import { PILLARS, AMENITIES, CHECKLIST, ISSUE_LABEL, POSITIVE, OWNER_STEPS, MEAL_OPTIONS } from '../lib/constants.js'
import { VerifiedBadge, Toast, timeAgo } from '../components/ui.jsx'
import { go } from '../admin/nav.js'

// Team-only page: #/admin
// Two locks: signed in with an approved team email (email code) + the team passphrase.
// A correct passphrase gives a 12-hour session key; that key (not the passphrase) is used for every admin action.
const KEY = 'sp_admin'
export default function Admin({ pgs, refresh }) {
  const [user, setUser] = useState(undefined)
  useEffect(() => { currentUser().then(setUser) }, [])
  const [pass, setPass] = useState(() => { try { return sessionStorage.getItem(KEY) || '' } catch { return '' } })
  const [phrase, setPhrase] = useState('')
  const [dash, setDash] = useState(null)
  const [tab, setTab] = useState('dash')
  const [edit, setEdit] = useState(null)
  const [finding, setFinding] = useState(false)   // "Find on Google Maps" panel
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')
  const [q, setQ] = useState('')
  const [funnel, setFunnel] = useState(null)
  const [stats, setStats] = useState(null)
  useEffect(() => { if (dash) { admin.ownerFunnel(pass).then(setFunnel).catch(() => {}); admin.stats(pass).then(setStats).catch(() => {}) } }, [dash]) // eslint-disable-line

  const load = async (p = pass) => {
    try { const d = await admin.dashboard(p); setDash(d); setErr('') }
    catch (x) { setErr(x.message); setDash(null); try { sessionStorage.removeItem(KEY) } catch {} setPass('') }
  }
  useEffect(() => { if (pass && user) load() }, [user]) // eslint-disable-line
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2500) }
  const unlock = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const r = await admin.login(phrase); setPhrase('')
      try { sessionStorage.setItem(KEY, r.token) } catch {}
      setPass(r.token); await load(r.token)
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const lock = async () => { try { await admin.logout(pass) } catch {} try { sessionStorage.removeItem(KEY) } catch {} setDash(null); setPass('') }

  if (user === undefined) return <div className="page center"><p className="muted">Loading…</p></div>
  // lock 1: sign in with the team email
  if (!user) return (
    <div className="admin-gate">
      <div className="lock-badge">🔐 Team only · step 1 of 2</div>
      <Login onDone={setUser} />
    </div>
  )
  // lock 2: passphrase (5 wrong tries → locked 15 minutes)
  if (!dash) return (
    <div className="page center">
      <form className="done" onSubmit={unlock}>
        <img src="./icon.svg" alt="" style={{ width: 56 }} />
        <div className="lock-badge">🔐 Team only · step 2 of 2</div>
        <h2>SafePlate admin</h2>
        <p className="muted">Signed in as <b>{user}</b>. Enter the team passphrase.</p>
        <input className="input" type="password" autoComplete="current-password" value={phrase} onChange={e => setPhrase(e.target.value)} autoFocus />
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" disabled={busy || !phrase}>{busy ? 'Checking…' : 'Open admin'}</button>
        <button type="button" className="btn btn-ghost btn-block" onClick={async () => { await signOutEmail(); setUser(null) }}>Use a different email</button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => go('/')}>Back to app</button>
        <p className="small muted">Only approved team emails can open admin. 5 wrong tries locks it for 15 minutes. Every change is logged.</p>
      </form>
    </div>
  )

  if (edit) return <PgEditor pass={pass} pg={edit} onClose={async (saved, id) => {
    const lead = edit.__lead, forClaim = edit.__forClaim; setEdit(null)
    if (saved) {
      if (lead && id) { try { await admin.linkOwnerLead(pass, lead.id, id) } catch (x) { flash(x.message) } }
      await refresh(); await load(); flash(lead ? 'Saved and linked to the owner request ✓' : forClaim ? 'Added ✓ Ask the owner: SafePlate → I own a PG → Find your PG → "This is my PG"' : 'Saved ✓')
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
        <button className="icon-btn" title="Lock admin" onClick={lock}>🔒</button>
      </header>
      <div className="tabs">
        {[['dash', 'Dashboard'], ['pgs', 'PGs'], ['owners', 'Owners'], ['reviews', 'Reviews' + (dash?.pending_reviews ? ` (${dash.pending_reviews})` : '')], ['visits', 'Visits'], ['people', 'People'], ['areas', 'Areas'], ['log', 'Activity'], ['data', 'Data map']].map(([k, l]) =>
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'dash' && (
        <div className="pad">
          {stats && <Waiting s={stats} go={setTab} />}
          {stats && <Trends s={stats} />}
          <Exports pass={pass} flash={flash} />
          <h3>Overview</h3>
          <div className="kpis">
            <Kpi n={dash.sessions} l="Unique visitors" />
            <Kpi n={helpedTotal ? Math.round(100 * dash.helped_yes / helpedTotal) + '%' : '–'} l={`"Helped me decide" (${helpedTotal} answers)`} />
            <Kpi n={dash.reviews} l={`Reviews (${dash.resident_reviews} verified)`} />
            {stats && <Kpi n={stats.users} l={`Signed-up users (+${stats.users_7d} this week)`} />}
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
          {finding ? <GoogleFind pass={pass} pgs={pgs} flash={flash} onClose={() => setFinding(false)} onAdded={async () => { await refresh() }}
                                 onManual={() => { setFinding(false); setEdit({ verified: false, amenities: [], photos: [], audit_checklist: {}, __forClaim: true }) }} />
            : <button className="btn btn-primary btn-block" onClick={() => setFinding(true)}>＋ Add a PG for an owner to claim</button>}
          <button className="btn btn-outline btn-block" style={{ marginTop: 8 }} onClick={() => setEdit({ verified: true, amenities: [], photos: [], audit_checklist: {} })}>＋ Onboard & verify a new PG</button>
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
      {tab === 'data' && <DataMap />}
      {tab === 'people' && <People pass={pass} flash={flash} onChange={async () => { await load(); await refresh() }} />}
      {tab === 'log' && <ActivityTabs pass={pass} />}
      {tab === 'owners' && <Owners pass={pass} flash={flash} pgs={pgs} onEdit={setEdit} />}

      {tab === 'reviews' && (
        <div className="pad">
          <ReviewChecks pass={pass} flash={flash} onChange={async () => { await load(); await refresh() }} />
          <OwnerReplies pass={pass} flash={flash} />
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
  const set = async (l, st) => {
    try { await admin.setOwnerLead(pass, l.id, st); flash('Updated ✓ The owner gets an email within 10 minutes.') } catch (x) { flash(x.message) }
    load()
  }
  // open the PG editor pre-filled from the request (existing Google listing or a new PG)
  const coords = (l) => { const m = String(l.message || '').match(/(\d{2}\.\d+),\s*(\d{2}\.\d+)/); return m ? { lat: +m[1], lng: +m[2] } : null }
  const openEditor = (l) => {
    const base = (l.pg_id && pgs?.find(p => p.id === l.pg_id)) || { name: l.pg_name, address: l.area, sector: (String(l.area || '').match(/\d{1,3}/) || [])[0], amenities: [], photos: [], audit_checklist: {} }
    const c = coords(l)
    onEdit({ ...base, verified: true, lat: base.lat ?? c?.lat, lng: base.lng ?? c?.lng,
      rent_min: base.rent_min ?? l.rent_min, rent_max: base.rent_max ?? l.rent_max, gender: base.gender || l.gender, meals: base.meals || l.meals,
      amenities: [...new Set([...(base.amenities || []), ...(l.amenities || [])])],
      photos: [...new Set([...(l.photos || []), ...(base.photos || [])])],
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
    ;['score', 'created_at', 'verified_at', 'source', 'web_rating', 'web_review_count', 'ext_ref', '__lead', '__forClaim', 'dist'].forEach(k => delete out[k])
    try { const id = await admin.savePg(pass, out); onClose(true, id) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  return (
    <div className="page admin">
      <header className="top simple"><button className="icon-btn" onClick={() => onClose(false)}>‹</button><b>{pg.id ? 'Edit PG' : 'Onboard PG'}</b><span /></header>
      <form className="pad form" onSubmit={save}>
        {pg.__forClaim && <div className="notice">Adding a PG so its owner can claim it. Fill in the <b>name</b>, <b>sector</b> and press <b>📍 Use my current location</b> while you're at the PG. Leave "Verified" off. Then the owner opens SafePlate → I own a PG → Find your PG, searches the name and taps "This is my PG".</div>}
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
        <label>Meals<input className="input" list="meal-options" placeholder="e.g. Breakfast + Dinner" value={p.meals || ''} onChange={e => set('meals', e.target.value)} />
          <datalist id="meal-options">{MEAL_OPTIONS.map(m => <option key={m} value={m} />)}</datalist></label>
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

// ── what needs the team now ──
function Waiting({ s, go }) {
  const items = [
    ['📄', s.reviews_pending, 'rent receipts to check', 'reviews'], ['⚑', s.reports_open, 'reported reviews', 'reviews'],
    ['🏢', s.owners_open, 'owner requests in progress', 'owners'], ['📅', s.visits_new, 'new visit requests', 'visits'],
    ['🏠', s.pgs_resident, 'PGs added by residents', 'pgs'], ['🕰️', s.reviews_unverified, 'older reviews without proof', 'reviews'],
  ].filter(x => x[1] > 0)
  return (
    <div className="waiting">
      <h3>Needs you now</h3>
      {items.length === 0 ? <p className="muted">All clear ✓</p> : items.map(([e, n, l, t]) => (
        <button key={l} className="wait-row" onClick={() => go(t)}><span>{e}</span><b>{n}</b> {l}<i>›</i></button>))}
    </div>
  )
}

// ── last 14 days ──
function Trends({ s }) {
  const Bars = ({ data, color }) => {
    const max = Math.max(1, ...data.map(d => d.n))
    return <div className="mini-bars">{data.map(d => <div key={d.day} title={`${d.day}: ${d.n}`}><i style={{ height: (100 * d.n / max) + '%', background: color }} /><small>{new Date(d.day).getDate()}</small></div>)}</div>
  }
  return (
    <div className="trends">
      <div className="kpis">
        <Kpi n={s.reviews_verified} l="Verified reviews" />
        <Kpi n={s.active_7d} l="Active users (7 days)" />
      </div>
      <h3>Visitors per day</h3><Bars data={s.views_by_day} color="#3B5BDB" />
      <h3>Reviews per day</h3><Bars data={s.reviews_by_day} color="#0F5132" />
      {s.top_sectors.length > 0 && <>
        <h3>Most searched sectors (30 days)</h3>
        {s.top_sectors.map(x => <div key={x.sector} className="issue-row"><span>Sector {x.sector}</span><div className="bar"><div className="bar-fill" style={{ width: (100 * x.views / s.top_sectors[0].views) + '%', background: '#B7791F' }} /></div><b>{x.views}</b></div>)}
      </>}
    </div>
  )
}

// ── download data as Excel-friendly CSV ──
function Exports({ pass, flash }) {
  const [busy, setBusy] = useState('')
  const dl = async (what) => {
    setBusy(what)
    try {
      const rows = await admin.exportData(pass, what)
      if (!rows.length) { flash('Nothing to export yet'); return }
      const cols = Object.keys(rows[0])
      const cell = (v) => { const t = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t }
      const csv = '\ufeff' + [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\n')
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      a.download = `safeplate-${what}-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
      flash(`Downloaded ${rows.length} rows`)
    } catch (x) { flash(x.message) } finally { setBusy('') }
  }
  return (
    <div className="exports">
      <h3>Download data (Excel / CSV)</h3>
      <div className="fs-pills">{[['reviews', 'Reviews'], ['owners', 'Owner requests'], ['visits', 'Visit requests'], ['feedback', 'Feedback'], ['users', 'Users'], ['pgs', 'PGs']].map(([k, l]) =>
        <button key={k} disabled={!!busy} onClick={() => dl(k)}>{busy === k ? '…' : '⬇'} {l}</button>)}</div>
      <p className="small muted">Contains emails and phone numbers. Keep files private and delete them after use.</p>
    </div>
  )
}

// ── people: find someone, see their data, delete it on request ──
function People({ pass, flash, onChange }) {
  const [q, setQ] = useState('')
  const [list, setList] = useState(null)
  const [open, setOpen] = useState(null)
  const [data, setData] = useState(null)
  const [confirm, setConfirm] = useState('')
  const search = async (e) => { e?.preventDefault(); try { setList(await admin.users(pass, q)) } catch (x) { flash(x.message) } }
  useEffect(() => { search() }, []) // eslint-disable-line
  const show = async (em) => { setOpen(em); setData(null); setConfirm(''); try { setData(await admin.userData(pass, em)) } catch (x) { flash(x.message) } }
  const del = async () => {
    try { const r = await admin.deletePerson(pass, open, confirm); flash(`Deleted: ${r.reviews} reviews, ${r.owner_requests} owner requests, account removed`); setOpen(null); await search(); await onChange() }
    catch (x) { flash(x.message) }
  }
  return (
    <div className="pad">
      <form className="search" onSubmit={search}><span>🔎</span><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by email" /><button className="btn btn-small btn-outline">Search</button></form>
      {list && <p className="small muted">{list.length} {list.length === 1 ? 'person' : 'people'}{list.length === 100 ? ' (first 100)' : ''}</p>}
      {list?.map(u => (
        <div key={u.email} className="admin-review">
          <div className="row-between"><b>{u.email}{u.is_admin && <span className="proof-tag">admin</span>}</b><small>{u.last_seen ? 'seen ' + timeAgo(u.last_seen) : 'never signed in'}</small></div>
          <div className="small">Joined {timeAgo(u.joined)} · {u.reviews} review{u.reviews === 1 ? '' : 's'} · {u.owner_requests} owner request{u.owner_requests === 1 ? '' : 's'}</div>
          {open === u.email ? (
            <div className="person">
              {!data ? <p className="muted small">Loading…</p> : <>
                {data.reviews.map(r => <div key={r.id} className="small">⭐ {r.pg} · {r.proof || 'no proof'} · {r.status}{r.hidden ? ' · hidden' : ''}{r.anonymous ? ' · anonymous' : ''}{r.comment ? ` · “${r.comment.slice(0, 60)}”` : ''}</div>)}
                {data.owner_requests.map(o => <div key={o.id} className="small">🏢 {o.pg_name} · {o.phone} · {o.status}</div>)}
                {data.pgs_added.length > 0 && <div className="small">🏠 Added PGs: {data.pgs_added.join(', ')}</div>}
                <div className="small muted">{data.reports} reports made · {data.photos_added} photos added</div>
                {!u.is_admin && <div className="danger-zone">
                  <b>Delete this person's data</b>
                  <p className="small">Removes their reviews, owner requests, reports and their sign-in account. This can't be undone. Type the email to confirm.</p>
                  <input className="input" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={u.email} />
                  <button className="btn btn-small btn-danger" disabled={confirm.trim().toLowerCase() !== u.email.toLowerCase()} onClick={del}>Delete everything</button>
                </div>}
              </>}
              <button className="btn btn-small btn-ghost" onClick={() => setOpen(null)}>Close</button>
            </div>
          ) : <button className="btn btn-small btn-outline" onClick={() => show(u.email)}>View data</button>}
        </div>
      ))}
    </div>
  )
}

// ── who did what, when ──
const ACTION_LABEL = { 'update pgs': 'Edited PG', 'insert pgs': 'Added PG', 'delete pgs': 'Deleted PG', 'update reviews': 'Changed review',
  'delete reviews': 'Deleted review', 'update owner_leads': 'Updated owner request', 'delete owner_leads': 'Deleted owner request',
  'update scrape_areas': 'Changed area', 'insert scrape_areas': 'Added area', 'update visit_requests': 'Updated visit request',
  'admin login': '🔓 Signed in to admin', 'admin login refused: not a team email': '⛔ Refused: not a team email', exported: '⬇ Exported data',
  'deleted person data': "🗑 Deleted a person's data", 'viewed person data': "👁 Viewed a person's data",
  'owner updated listing': '🏠 Owner updated listing', 'update review_replies': 'Hid / showed an owner reply' }
function Activity({ pass }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { admin.activity(pass).then(setRows).catch(() => setRows([])) }, []) // eslint-disable-line
  if (!rows) return <div className="pad"><p className="muted">Loading…</p></div>
  return (
    <div className="pad">
      <p className="small muted">Every admin sign-in, change, export and deletion. Kept permanently.</p>
      {rows.length === 0 && <p className="muted">Nothing yet.</p>}
      {rows.map(r => (
        <div key={r.id} className="log-row">
          <div className="row-between"><b>{ACTION_LABEL[r.action] || r.action}</b><small>{timeAgo(r.at)}</small></div>
          <div className="small muted">{r.email}{r.target ? ` · ${r.detail?._name || r.detail?.name || r.target}` : ''}</div>
          {r.detail && Object.keys(r.detail).filter(k => !k.startsWith('_')).length > 0 &&
            <div className="small">{Object.entries(r.detail).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ').slice(0, 220)}</div>}
        </div>
      ))}
    </div>
  )
}

// What we store, where, and who can see it, grouped by whose data it is. The database rules enforce this.
const DATA_MAP = {
  'Customers (students & residents)': [
    ['Sign-in accounts: email, joined, last sign-in', 'Supabase Auth', 'Never', 'Yes (People tab)'],
    ['Reviews: stars, tags, comment, photos', 'reviews', 'Yes, published ones only', 'Yes, all'],
    ['Reviewer name', 'reviews', 'Only if they chose to show it', 'Yes'],
    ['Reviewer email', 'reviews', 'Never', 'Yes'],
    ['Rent receipt / agreement photo', 'private.review_proofs', 'Never', 'Until you approve or reject, then deleted'],
    ['Visit requests: name, phone, move-in', 'visit_requests', 'Never (not even the sender can read it back)', 'Yes'],
    ['Review reports', 'review_reports', 'Never', 'Yes'],
    ['Photos and PGs they added', 'pg_photo_log, pgs', 'Photos yes; who added them never', 'Yes'],
    ['"Did this help?" answers, page views', 'feedback, events', 'Never', 'Totals on the dashboard'],
  ],
  'Owners': [
    ['Verification requests: name, phone, email, PG details', 'owner_leads', 'Owner sees only their own status', 'Yes'],
    ['Replies to reviews', 'review_replies', 'Yes, unless the team hides it', 'Yes, and can hide (Reviews tab)'],
    ['Rent, free beds and photo updates', 'pgs (each change logged)', 'Yes (free beds hide after 30 days)', 'Yes, every change in Activity → Owners'],
    ['PG QR code', 'pgs.qr_code', 'Only on the printed poster', 'Yes (QR poster)'],
  ],
  'Listings (public)': [
    ['PG listing: name, area, map pin, rent, food, amenities, photos', 'pgs', 'Yes', 'Yes, and can edit'],
    ['SafePlate scores and visit checklist / notes', 'pgs, pg_scores', 'Yes', 'Yes, and can edit'],
    ['Web rating and web reviews (marked "not verified")', 'pgs, web_reviews', 'Yes', 'Yes'],
  ],
  'Team only': [
    ['Emails to owners and the team', 'private.outbox', 'Never', 'Yes (Activity → Emails), deleted after 30 days'],
    ['Admin log, admin sessions, passphrase, scraper key', 'private schema', 'Never', 'Log yes; passphrase and keys never shown'],
  ],
}
function DataMap() {
  return (
    <div className="card">
      <h3>Where our data lives and who sees it</h3>
      <div className="where-box">
        <div><b>Live data</b><span>Supabase project "safeplate" (servers in Tokyo, Japan): the database, plus the "photos" storage bucket for pictures.</span></div>
        <div><b>Weekly copy</b><span>Every Monday 08:47 IST, emailed to safeplateindia.team@gmail.com as two separate files: <i>safeplate-customers-DATE.zip</i> and <i>safeplate-owners-DATE.zip</i>. Search Gmail for "SafePlate backup".</span></div>
        <div><b>Any time</b><span>Export tab on the dashboard downloads a CSV of each kind of data.</span></div>
      </div>
      <p className="muted small">Phone numbers and emails are never shown to customers. These rules are enforced by the database itself, so a mistake on a screen can't leak them.</p>
      {Object.entries(DATA_MAP).map(([group, rows]) => (
        <div key={group} className="data-map">
          <h4 className="dm-group">{group}</h4>
          <div className="dm-row dm-head"><b>Data</b><b>Stored in</b><b>Customers see</b><b>Team sees</b></div>
          {rows.map(([d, w, c, t]) => (
            <div className="dm-row" key={d}><span>{d}</span><code>{w}</code><span className={c.startsWith('Never') ? 'dm-no' : 'dm-yes'}>{c}</span><span>{t}</span></div>
          ))}
        </div>
      ))}
    </div>
  )
}

// Owners' public replies under reviews: the team can hide one that is rude or untrue
function OwnerReplies({ pass, flash }) {
  const [rows, setRows] = useState(null)
  const load = () => admin.replies(pass).then(setRows).catch(() => setRows([]))
  useEffect(() => { load() }, []) // eslint-disable-line
  if (!rows || rows.length === 0) return null
  const toggle = async (r) => { try { await admin.setReplyHidden(pass, r.review_id, !r.hidden); flash(r.hidden ? 'Reply shown again' : 'Reply hidden'); load() } catch (x) { flash(x.message) } }
  return (
    <>
      <h3>Owner replies</h3>
      <p className="small muted">Verified owners can post one public reply per review. Hide replies that are rude, threatening or reveal private details.</p>
      {rows.map(r => (
        <div key={r.review_id} className={'admin-review' + (r.hidden ? ' hidden' : '')}>
          <div className="row-between"><b>{r.pg}</b><small>{timeAgo(r.updated_at)}</small></div>
          <div className="small muted">Review: “{String(r.review || '').slice(0, 120)}”</div>
          <p className="pre">🏠 {r.body}</p>
          <div className="small muted">{r.email}{r.hidden ? ' · hidden' : ''}</div>
          <button className="btn btn-small btn-outline" onClick={() => toggle(r)}>{r.hidden ? 'Show reply' : 'Hide reply'}</button>
        </div>
      ))}
    </>
  )
}

// Emails waiting or sent (owner status updates, team alerts)
function Emails({ pass }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { admin.outbox(pass).then(setRows).catch(() => setRows([])) }, []) // eslint-disable-line
  if (!rows) return null
  return (
    <div className="pad">
      <h3>Emails</h3>
      <p className="small muted">Sent every 10 minutes. Kept for 30 days.</p>
      {rows.length === 0 && <p className="muted">No emails yet.</p>}
      {rows.map(r => (
        <div key={r.id} className="log-row">
          <div className="row-between"><b>{r.subject}</b><small>{timeAgo(r.created_at)}</small></div>
          <div className="small muted">{r.to_email} · {r.sent_at ? '✓ sent' : r.last_error ? '⚠ ' + r.last_error : r.tries ? 'retrying' : 'waiting to send'}</div>
        </div>
      ))}
    </div>
  )
}

// Activity, split by whose activity it is
function ActivityTabs({ pass }) {
  const [who, setWho] = useState('customers')
  return (
    <>
      <div className="pad" style={{ paddingBottom: 0 }}>
        <div className="tabs-mini">
          {[['customers', 'Customers'], ['owners', 'Owners'], ['team', 'Team'], ['emails', 'Emails']].map(([k, l]) => (
            <button key={k} className={who === k ? 'on' : ''} onClick={() => setWho(k)}>{l}</button>
          ))}
        </div>
      </div>
      {who === 'team' && <Activity pass={pass} />}
      {who === 'emails' && <Emails pass={pass} />}
      {(who === 'customers' || who === 'owners') && <PeopleActivity key={who} pass={pass} who={who} />}
    </>
  )
}
const KIND_ICON = { account: '👤', review: '⭐', visit: '📅', report: '⚑', photo: '📷', pg: '🏠', request: '📝', status: '🔄', listing: '🛏️', reply: '💬' }
function PeopleActivity({ pass, who }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { admin.peopleActivity(pass, who).then(setRows).catch(() => setRows([])) }, []) // eslint-disable-line
  if (!rows) return <div className="pad"><p className="muted">Loading…</p></div>
  return (
    <div className="pad">
      <p className="small muted">{who === 'customers'
        ? 'Everything students and residents did: sign-ups, reviews, visit requests, reports, photos, PGs added. Latest 300.'
        : 'Everything PG owners did: requests, status changes, listing updates, replies, photos. Latest 300.'} "Stored in" shows the database table.</p>
      {rows.length === 0 && <p className="muted">Nothing yet.</p>}
      {rows.map((r, i) => (
        <div key={i} className="log-row">
          <div className="row-between"><b>{KIND_ICON[r.kind] || '•'} {r.what}</b><small>{timeAgo(r.at)}</small></div>
          <div className="small muted">{[r.person, r.pg].filter(Boolean).join(' · ')}</div>
          <div className="small"><code>{r.stored_in}</code></div>
        </div>
      ))}
    </div>
  )
}

// One tap: find a PG on Google Maps and add it (details, rating, recent reviews, lasting photo copies)
function GoogleFind({ pass, pgs, flash, onClose, onAdded, onManual }) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState('')
  const [done, setDone] = useState({})   // place_id -> message
  const km = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * 6371 }
  const onSafePlate = (x) => (pgs || []).find(p => p.lat && p.name.trim().toLowerCase() === x.name.trim().toLowerCase() && km(p, x) < 0.15)
  const search = async (e) => {
    e?.preventDefault(); setErr(''); setRes(null); setBusy(true)
    try { setRes(await admin.findOnGoogle(pass, q)) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const add = async (x) => {
    setAdding(x.place_id); setErr('')
    try {
      let photos = x.photos
      try { const kept = await admin.keepPhotos(pass, x.place_id, x.photos); if (kept.length) photos = kept } catch {}
      const r = await admin.importPlace(pass, { ...x, photos })
      const msg = r.existed ? `Already on SafePlate as "${r.name}". The owner can find it.` : 'Added ✓ Ask the owner: SafePlate → I own a PG → Find your PG → "This is my PG"'
      setDone(d => ({ ...d, [x.place_id]: msg })); flash(msg); await onAdded()
    } catch (e2) { setErr(e2.message) } finally { setAdding('') }
  }
  return (
    <div className="gfind">
      <div className="row-between"><b>Find the PG on Google Maps</b><button className="link-btn small" onClick={onClose}>Close</button></div>
      <form onSubmit={search} className="gfind-form">
        <input className="input" placeholder="PG name and area, or paste a Google Maps link" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || q.trim().length < 3}>{busy ? 'Searching…' : 'Search'}</button>
      </form>
      {busy && <p className="small muted">Searching Google Maps. This takes about 30–60 seconds.</p>}
      {err && <div className="notice error">{err}</div>}
      {res && res.length === 0 && <p className="muted">Nothing found. Try the exact name from Google Maps, or paste its link.</p>}
      {res && res.map(x => {
        const have = onSafePlate(x)
        return (
          <div key={x.place_id} className="gfind-item">
            {x.photos?.[0] ? <img src={x.photos[0]} alt="" referrerPolicy="no-referrer" /> : <div className="gfind-noimg">🏠</div>}
            <div>
              <b>{x.name}</b>
              <small>{x.address}</small>
              <small>{[x.rating && `★ ${x.rating} (${x.review_count || 0})`, x.sector && 'Sector ' + x.sector, x.gender, x.photos?.length && `${x.photos.length} photos`, x.closed && '⚠ marked closed'].filter(Boolean).join(' · ')}</small>
              {done[x.place_id] ? <small className="ok">{done[x.place_id]}</small>
                : have ? <small className="ok">✓ Already on SafePlate as "{have.name}"</small>
                : <button className="btn btn-small btn-primary" disabled={!!adding} onClick={() => add(x)}>{adding === x.place_id ? 'Adding…' : 'Add this PG'}</button>}
            </div>
          </div>
        )
      })}
      <button className="link-btn small" onClick={onManual}>Not on Google Maps? Add it by hand</button>
    </div>
  )
}
