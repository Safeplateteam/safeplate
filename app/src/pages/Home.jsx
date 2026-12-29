import React, { useMemo, useState, useCallback, useEffect } from 'react'
import PGCard from '../components/PGCard.jsx'
import MapView from '../components/MapView.jsx'
import { Sheet, Toast } from '../components/ui.jsx'
import FilterSheet, { DEFAULT_FILTERS, countFilters } from '../components/FilterSheet.jsx'
import LocationGate from '../components/LocationGate.jsx'
import { savedLocation, saveLocation, skippedRecently, currentLocation } from '../lib/location.js'
import { pushBack } from '../lib/back.js'
import { track, requestArea, owner as ownerApi } from '../lib/api.js'
import { OWNER_STEPS } from '../lib/constants.js'
import { go } from '../App.jsx'

const PAGE = 30

export function km(a, b) {
  const R = 6371, t = x => x * Math.PI / 180
  const h = Math.sin(t(b[0] - a[0]) / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(t(b[1] - a[1]) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// how much real detail a listing has (used to rank PGs at the same distance)
const goodPhoto = (u) => /supabase\.co\/storage|streetviewpixels/.test(u || '')
export function richness(p) {
  const photos = p.photos || []
  return (p.verified ? 6 : 0) + Math.min(3, p.score?.review_count || 0)
    + (photos.some(goodPhoto) ? 2.5 : photos.length ? 0.5 : 0) + Math.min(1.5, photos.length * 0.3)
    + (p.rent_min ? 1 : 0) + (p.gender ? 0.5 : 0) + (p.meals ? 0.5 : 0) + Math.min(2, (p.amenities || []).length * 0.25)
    + Math.min(2, Math.log10(1 + (p.web_review_count || 0))) + (p.web_rating ? 0.5 : 0)
}

export default function Home({ pgs, err, user, onSignOut, onHome }) {
  const [q, setQ] = useState('')
  const [view, setView] = useState('list')
  const [active, setActive] = useState(null)
  useEffect(() => (active ? pushBack(() => setActive(null)) : undefined), [active])
  useEffect(() => (view === 'map' ? pushBack(() => setView('list')) : undefined), [view])
  // where the user is looking: asked when the app opens (like delivery apps), remembered on the phone
  const [loc, setLoc] = useState(savedLocation)
  const [gate, setGate] = useState(() => !savedLocation() && !skippedRecently())
  const me = loc ? [loc.lat, loc.lng] : null
  // every time the app opens: fetch where the phone is now (like delivery apps), not the last saved place
  const [locating, setLocating] = useState(false)
  useEffect(() => {
    let alive = true
    const run = () => {
      setLocating(true)
      currentLocation(savedLocation()).then(l => {
        if (!alive || !l) return
        saveLocation(l); setLoc(l); setFilt(x => ({ ...x, sort: x.sort === 'best' && !loc ? 'near' : x.sort }))
      }).catch(() => {}).finally(() => alive && setLocating(false))
    }
    run()
    window.addEventListener('sp-relocate', run)
    return () => { alive = false; window.removeEventListener('sp-relocate', run) }
  }, []) // eslint-disable-line
  const [filt, setFilt] = useState(() => ({ ...DEFAULT_FILTERS, sort: savedLocation() ? 'near' : 'best' }))
  const [showFilters, setShowFilters] = useState(false)
  const nf = countFilters(filt)
  const [shown, setShown] = useState(PAGE)
  const [ask, setAsk] = useState(false)
  const [myLeads, setMyLeads] = useState([])
  useEffect(() => { ownerApi.myLeads().then(setMyLeads).catch(() => {}) }, [])
  const [toast, setToast] = useState('')
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 3500) }
  const open = useCallback((pg) => { track('view_pg', pg.id, { verified: pg.verified, from: view }); go('/pg/' + pg.id) }, [view])

  const rating = (p) => (p.verified || (p.score?.review_count || 0) > 0) ? p.score?.trust_score : p.web_rating
  const list = useMemo(() => {
    if (!pgs) return []
    const t = q.trim().toLowerCase()
    const sectorQ = t.match(/^(?:sector\s*|sec\s*)?(\d{1,3})$/)
    const has = (p, k) => (p.amenities || []).includes(k)
    return pgs.map(p => me && p.lat ? { ...p, dist: km(me, [p.lat, p.lng]) } : p).filter(p =>
      (!t || (sectorQ ? p.sector === sectorQ[1] : [p.name, p.address, p.sector && 'sector ' + p.sector].join(' ').toLowerCase().includes(t))) &&
      (!filt.trust.includes('verified') || p.verified) &&
      (!filt.trust.includes('rated') || (p.score?.review_count || 0) > 0) &&
      (!filt.who.length || filt.who.includes(p.gender)) &&
      (!filt.min || (rating(p) ?? 0) >= filt.min) &&
      (!filt.km || (p.dist != null && p.dist <= filt.km)) &&
      (!filt.amen.length || filt.amen.every(k => has(p, k))) &&
      (!filt.budget || (p.rent_min && p.rent_min <= 12000)) &&
      (!filt.meals || has(p, 'meals') || (p.meals && !/^no meals?$/i.test(p.meals.trim()))))
  }, [pgs, q, filt, me]) // eslint-disable-line

  // web listings: confidence-weighted rating so 5★ from 2 reviews doesn't beat 4.6★ from 400
  const conf = (p) => ((p.web_rating || 0) * (p.web_review_count || 0) + 3.5 * 8) / ((p.web_review_count || 0) + 8)
  const near = filt.sort === 'near' && me
  // "Near me": closer distance bands first; inside a band, the PG with the most real detail comes first
  const band = (d) => d == null ? 9 : d <= 0.5 ? 0 : d <= 1 ? 1 : d <= 2 ? 2 : d <= 4 ? 3 : d <= 8 ? 4 : 5
  const byDist = (a, b) => (band(a.dist) - band(b.dist)) || (richness(b) - richness(a)) || ((a.dist ?? 99) - (b.dist ?? 99))
  const byReviews = (a, b) => ((b.score?.review_count || 0) - (a.score?.review_count || 0)) || ((b.web_review_count || 0) - (a.web_review_count || 0))
  const sorter = near ? byDist : filt.sort === 'reviews' ? byReviews : (a, b) => conf(b) - conf(a)
  const verified = list.filter(p => p.verified).sort(near ? byDist : filt.sort === 'reviews' ? byReviews : (a, b) => (b.score?.trust_score ?? 0) - (a.score?.trust_score ?? 0))
  // not verified yet, but rated by residents on SafePlate → own section
  const rated = list.filter(p => !p.verified && (p.score?.review_count || 0) > 0)
    .sort(near ? byDist : filt.sort === 'reviews' ? byReviews : (a, b) => (b.score.trust_score ?? 0) - (a.score.trust_score ?? 0) || b.score.review_count - a.score.review_count)
  const others = list.filter(p => !p.verified && !((p.score?.review_count || 0) > 0)).sort(sorter)

  if (gate) return <LocationGate canClose={!!loc}
    onDone={(l) => { setLoc(l); setGate(false); setFilt(x => ({ ...x, sort: 'near' })); setShown(PAGE) }}
    onSkip={() => setGate(false)} />

  return (
    <div className={'page home' + (view === 'map' ? ' map-mode' : '')}>
      <header className="top loc-top">
        <img className="brand-dot" src="./icon.svg" alt="SafePlate" onClick={onHome} />
        <button className="loc-btn" onClick={() => { setGate(true); track('location_change') }}>
          <b>📍 {loc ? loc.label : 'Set your location'} <span className="caret">▾</span></b>
          <small>{locating ? 'Finding your current location…' : loc ? (loc.source === 'gps' ? 'Your current location' : 'Showing PGs near here') : 'See PGs near you first'}</small>
        </button>
        <div className="seg">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>List</button>
          <button className={view === 'map' ? 'on' : ''} onClick={() => { setView('map'); track('map_open') }}>Map</button>
        </div>
      </header>

      <div className="search-row">
        <div className="search">
          <span>🔎</span>
          <input value={q} onChange={e => { setQ(e.target.value); setShown(PAGE) }} placeholder="Search PG, area or sector" />
          {q && <button className="icon-btn" onClick={() => setQ('')}>✕</button>}
        </div>
        <button className={'filter-btn' + (nf ? ' on' : '')} onClick={() => { setShowFilters(true); track('filters_open') }} aria-label="Filters">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
          {nf > 0 && <i>{nf}</i>}
        </button>
      </div>

      {view === 'list' && <div className="actions">
        <button className="action a-resident" onClick={() => { track('resident_cta'); go('/review') }}>
          <span>🏠</span><b>Live in a PG?</b><small>Rate it in 1 min</small>
        </button>
        <button className="action a-owner" onClick={() => { track('owner_cta'); go(myLeads.length ? '/my-pg' : '/owner') }}>
          <span>🏢</span><b>{myLeads.length ? 'My PG' : 'Own a PG?'}</b><small>{myLeads.length ? 'See status' : 'Get verified free'}</small>
        </button>
        <button className="action a-area" onClick={() => { setAsk(true); track('area_request_open') }}>
          <span>📍</span><b>Area missing?</b><small>Request it</small>
        </button>
      </div>}

      {view === 'list' && myLeads[0] && myLeads[0].status !== 'verified' && myLeads[0].status !== 'rejected' && (
        <div className="mypg-strip" onClick={() => go('/my-pg')}>
          🏢 <b>{myLeads[0].pg_name}</b>: {(OWNER_STEPS.find(x => x[0] === myLeads[0].status) || [])[1]} <span>›</span>
        </div>
      )}

      {err && <div className="notice error">Couldn't load PGs. Check your internet and reopen the app.</div>}
      {!pgs && !err && <div className="skeleton-list">{[1, 2, 3].map(i => <div key={i} className="skeleton" />)}</div>}

      {pgs && view === 'map' && (
        <div className="map-wrap">
          <MapView pgs={list} activeId={active?.id} onSelect={setActive} center={me} height="100%" />
          <div className="legend"><span className="pin pin-verified">4.2</span> Verified <span className="pin pin-web">★4.0</span> Not yet verified</div>
          {active && <div className="map-card"><button className="map-card-x" onClick={() => setActive(null)}>✕</button><PGCard pg={active} onOpen={open} compact /></div>}
        </div>
      )}

      {pgs && view === 'list' && (
        <main className="list">
          {verified.length > 0 && (
            <section>
              <div className="section-head">
                <h2>Trusted PGs</h2>
                <p>Checked in person by our team</p>
              </div>
              {verified.map(p => <PGCard key={p.id} pg={p} onOpen={open} />)}
            </section>
          )}
          {rated.length > 0 && (
            <section>
              <div className="section-head">
                <h2>Rated by residents <small className="count">{rated.length}</small></h2>
                <p>Real residents · not checked by our team yet</p>
              </div>
              <div className="grid-2">{rated.map(p => <PGCard key={p.id} pg={p} onOpen={open} compact />)}</div>
            </section>
          )}
          {others.length > 0 && (
            <section>
              <div className="section-head">
                <h2>{near ? 'Near you' : 'More options'} <small className="count">{others.length}</small></h2>
                <p>Web ratings · not verified by SafePlate yet</p>
              </div>
              <div className="grid-2">{others.slice(0, shown).map(p => <PGCard key={p.id} pg={p} onOpen={open} compact />)}</div>
              {others.length > shown && <button className="btn btn-outline btn-block" onClick={() => setShown(shown + PAGE)}>Show more ({others.length - shown} left)</button>}
            </section>
          )}
          {list.length === 0 && (filt.trust.includes('verified') ? (
            <div className="empty">
              <p><b>No PG is verified by our team yet.</b><br />"Verified" means the SafePlate team visited and checked the kitchen, water, hygiene and security. Resident ratings show in "Rated by residents".</p>
              <button className="btn btn-outline" onClick={() => setFilt(x => ({ ...x, trust: ['rated'] }))}>See PGs rated by residents</button>
            </div>
          ) : <div className="empty"><p>No PGs match this yet.</p>{nf > 0 && <button className="btn btn-outline" onClick={() => setFilt(x => ({ ...DEFAULT_FILTERS, sort: x.sort }))}>Clear filters</button>}</div>)}

          <footer className="foot">
            {user && <div>Signed in as {user} · <a onClick={onSignOut}>Sign out</a></div>}
            SafePlate · Gurgaon · Made by Group 11
          </footer>
        </main>
      )}
      <FilterSheet open={showFilters} value={filt} count={countFilters} hasLocation={!!me} onClose={() => setShowFilters(false)}
        onApply={(v) => { setFilt(v); setShown(PAGE); setShowFilters(false); track('filters_apply', null, { n: countFilters(v), sort: v.sort }) }} />
      <AreaSheet open={ask} onClose={() => setAsk(false)} onDone={(m) => { setAsk(false); flash(m) }} initial={q} />
      <Toast msg={toast} />
    </div>
  )
}

function AreaSheet({ open, onClose, onDone, initial }) {
  const [area, setArea] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (open) { setArea(/\d|sector|lok|phase/i.test(initial || '') ? initial : ''); setErr('') } }, [open]) // eslint-disable-line
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { const m = await requestArea(area); track('area_request', null, { area }); setArea(''); onDone(m) }
    catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Request an area">
      <form className="form" onSubmit={send}>
        <p className="muted small">Which area or sector are you looking for a PG in? Our team adds approved areas in the next weekly update.</p>
        <label>Area or sector<input className="input" required autoFocus placeholder="e.g. Sector 56, Sushant Lok 2" value={area} onChange={e => setArea(e.target.value)} /></label>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Request this area'}</button>
      </form>
    </Sheet>
  )
}
