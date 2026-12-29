import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react'
import PGCard from '../components/PGCard.jsx'
import MapView from '../components/MapView.jsx'
import BottomNav from '../components/BottomNav.jsx'
import { Sheet, Toast, Cover } from '../components/ui.jsx'
import FilterSheet, { DEFAULT_FILTERS, countFilters } from '../components/FilterSheet.jsx'
import LocationGate from '../components/LocationGate.jsx'
import { IconSearch, IconSliders, IconPin, IconMap, IconList, IconX, IconCheck, IconChevron, IconPen, IconBuilding, IconShield } from '../components/icons.jsx'
import { savedLocation, saveLocation, skippedRecently, currentLocation } from '../lib/location.js'
import { pushBack } from '../lib/back.js'
import { track, requestArea, owner as ownerApi } from '../lib/api.js'
import { OWNER_STEPS } from '../lib/constants.js'
import { km, recommended, byDistance, byRating, byReviews, tier, rating, reviews, lasting, useSaved } from '../lib/rank.js'
import { go } from '../App.jsx'

export { km }
const PAGE = 20

// quick chips under the search box: one tap, no sheet
const CHIPS = [
  ['boys', 'Boys', f => f.who.includes('boys'), f => ({ ...f, who: f.who.includes('boys') ? f.who.filter(x => x !== 'boys') : [...f.who, 'boys'] })],
  ['girls', 'Girls', f => f.who.includes('girls'), f => ({ ...f, who: f.who.includes('girls') ? f.who.filter(x => x !== 'girls') : [...f.who, 'girls'] })],
  ['coed', 'Co-ed', f => f.who.includes('coed'), f => ({ ...f, who: f.who.includes('coed') ? f.who.filter(x => x !== 'coed') : [...f.who, 'coed'] })],
  ['near', 'Within 3 km', f => f.km === 3, f => ({ ...f, km: f.km === 3 ? 0 : 3 }), true],
  ['top', '4★ & above', f => f.min === 4, f => ({ ...f, min: f.min === 4 ? 0 : 4 })],
  ['verified', 'Verified', f => f.trust.includes('verified'), f => ({ ...f, trust: f.trust.includes('verified') ? f.trust.filter(x => x !== 'verified') : [...f.trust, 'verified'] })],
  ['rated', 'Resident rated', f => f.trust.includes('rated'), f => ({ ...f, trust: f.trust.includes('rated') ? f.trust.filter(x => x !== 'rated') : [...f.trust, 'rated'] })],
  ['meals', 'With meals', f => f.meals, f => ({ ...f, meals: !f.meals })],
]
const SORT_LABEL = { rec: 'Best match', near: 'Nearest first', best: 'Best rated', reviews: 'Most reviews' }

export default function Home({ pgs, err, user }) {
  const [q, setQ] = useState('')
  const [view, setView] = useState('list')
  const [active, setActive] = useState(null)
  useEffect(() => (active ? pushBack(() => setActive(null)) : undefined), [active])
  useEffect(() => (view === 'map' ? pushBack(() => setView('list')) : undefined), [view])
  // where the user is looking: asked when the app opens, remembered on the phone
  const [loc, setLoc] = useState(savedLocation)
  const [gate, setGate] = useState(() => !savedLocation() && !skippedRecently())
  const me = loc ? [loc.lat, loc.lng] : null
  const [locating, setLocating] = useState(false)
  useEffect(() => {
    let alive = true
    const run = () => {
      setLocating(true)
      currentLocation(savedLocation()).then(l => { if (alive && l) { saveLocation(l); setLoc(l) } })
        .catch(() => {}).finally(() => alive && setLocating(false))
    }
    run()
    window.addEventListener('sp-relocate', run)
    return () => { alive = false; window.removeEventListener('sp-relocate', run) }
  }, [])
  const [filt, setFilt] = useState(() => ({ ...DEFAULT_FILTERS }))
  const [showFilters, setShowFilters] = useState(false)
  const nf = countFilters(filt)
  const [shown, setShown] = useState(PAGE)
  const [ask, setAsk] = useState(false)
  const [myLeads, setMyLeads] = useState([])
  useEffect(() => { ownerApi.myLeads().then(setMyLeads).catch(() => {}) }, [])
  const [toast, setToast] = useState('')
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 3500) }
  const saved = useSaved()
  const open = useCallback((pg) => { track('view_pg', pg.id, { verified: pg.verified, from: view }); go('/pg/' + pg.id) }, [view])
  const feedTop = useRef(null)

  // every PG with its distance from the chosen spot
  const all = useMemo(() => (pgs || []).map(p => me && p.lat ? { ...p, dist: km(me, [p.lat, p.lng]) } : p), [pgs, me?.[0], me?.[1]]) // eslint-disable-line

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const sectorQ = t.match(/^(?:sector\s*|sec\s*)?(\d{1,3})$/)
    const has = (p, k) => (p.amenities || []).includes(k)
    const out = all.filter(p =>
      (!t || (sectorQ ? p.sector === sectorQ[1] : [p.name, p.address, p.sector && 'sector ' + p.sector].join(' ').toLowerCase().includes(t))) &&
      (!filt.trust.includes('verified') || p.verified) &&
      (!filt.trust.includes('rated') || reviews(p) > 0) &&
      (!filt.who.length || filt.who.includes(p.gender)) &&
      (!filt.min || (rating(p) ?? 0) >= filt.min) &&
      (!filt.km || (p.dist != null && p.dist <= filt.km)) &&
      (!filt.amen.length || filt.amen.every(k => has(p, k))) &&
      (!filt.budget || (p.rent_min && p.rent_min <= 12000)) &&
      (!filt.meals || has(p, 'meals') || (p.meals && !/^no meals?$/i.test(p.meals.trim()))))
    const sort = filt.sort === 'near' && me ? byDistance : filt.sort === 'best' ? byRating : filt.sort === 'reviews' ? byReviews : recommended
    return out.sort(sort)
  }, [all, q, filt]) // eslint-disable-line

  const browsing = !q.trim() && !nf
  // curated rows for the browse screen
  const verifiedRow = useMemo(() => all.filter(p => p.verified).sort(recommended).slice(0, 12), [all])
  const residentRow = useMemo(() => all.filter(p => !p.verified && reviews(p) > 0).sort(recommended).slice(0, 12), [all])
  // complete, nearby PGs with real photos (not already shown in the rows above)
  const picks = useMemo(() => {
    const shownIds = new Set([...verifiedRow, ...residentRow].map(p => p.id))
    const near = all.filter(p => !shownIds.has(p.id) && (p.photos || []).some(lasting) && (p.dist == null || p.dist <= 6))
    let best = near.filter(p => tier(p) <= 2).sort(recommended)
    if (best.length < 6) best = best.concat(near.filter(p => tier(p) === 3).sort(recommended))
    return best.slice(0, 10)
  }, [all, verifiedRow, residentRow])
  const areas = useMemo(() => {
    const by = {}
    all.forEach(p => { if (!p.sector) return; (by[p.sector] = by[p.sector] || []).push(p) })
    return Object.entries(by).map(([sector, ps]) => {
      const withPhoto = ps.filter(p => (p.photos || []).some(lasting)).sort(recommended)[0]
      const d = me ? Math.min(...ps.map(p => p.dist ?? 99)) : null
      return { sector, n: ps.length, photo: withPhoto && withPhoto.photos.find(lasting), d }
    }).filter(a => a.n >= 3).sort((a, b) => me ? a.d - b.d : b.n - a.n).slice(0, 14)
  }, [all]) // eslint-disable-line

  const sectors = useMemo(() => new Set((pgs || []).map(p => p.sector).filter(Boolean)).size, [pgs])
  const pickArea = (s) => { setQ('Sector ' + s); setShown(PAGE); track('area_tile', null, { sector: s }); setTimeout(() => feedTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }

  if (gate) return <LocationGate canClose={!!loc}
    onDone={(l) => { setLoc(l); setGate(false); setShown(PAGE) }}
    onSkip={() => setGate(false)} />

  const lead = myLeads[0]
  const header = (
    <header className="h-top">
      <button className="h-loc" onClick={() => { setGate(true); track('location_change') }}>
        <span className="h-loc-ic"><IconPin size={20} /></span>
        <span className="h-loc-txt">
          <b>{loc ? loc.label : 'Set your location'} <IconChevron size={14} sw={2.6} className="down" /></b>
          <small>{locating ? 'Finding where you are…' : loc ? (loc.source === 'gps' ? 'Your current location' : 'Showing PGs near here') : 'See the closest PGs first'}</small>
        </span>
      </button>
      <button className="h-avatar" onClick={() => go('/me')} aria-label="Your profile">{(user || '?')[0].toUpperCase()}</button>
    </header>
  )
  const searchBar = (
    <div className="h-searchwrap">
      <div className="h-search">
        <IconSearch size={20} />
        <input value={q} onChange={e => { setQ(e.target.value); setShown(PAGE) }} placeholder="Search a PG, area or sector" enterKeyHint="search" />
        {q && <button className="h-clear" onClick={() => setQ('')} aria-label="Clear"><IconX size={16} /></button>}
        <button className={'h-filter' + (nf ? ' on' : '')} onClick={() => { setShowFilters(true); track('filters_open') }} aria-label="Filters">
          <IconSliders size={20} />{nf > 0 && <i>{nf}</i>}
        </button>
      </div>
      <div className="h-chips">
        {CHIPS.filter(c => !c[4] || me).map(([k, label, isOn, flip]) => {
          const on = isOn(filt)
          return <button key={k} className={'h-chip' + (on ? ' on' : '')} onClick={() => { setFilt(flip); setShown(PAGE); track('chip', null, { k, on: !on }) }}>{on && <IconCheck size={14} sw={3} />}{label}</button>
        })}
      </div>
    </div>
  )

  if (view === 'map') return (
    <div className="page home2 map-mode">
      {header}
      {searchBar}
      <div className="map-wrap">
        {pgs && <MapView pgs={list} activeId={active?.id} onSelect={setActive} center={me} height="100%" />}
        {active && <div className="map-card"><button className="map-card-x" onClick={() => setActive(null)} aria-label="Close"><IconX size={14} /></button><PGCard pg={active} onOpen={open} variant="row" /></div>}
      </div>
      <button className="float-toggle" onClick={() => setView('list')}><IconList size={18} /> List</button>
    </div>
  )

  return (
    <div className="page home2">
      {header}
      <div className="h-hero">
        <h1>Find a PG you can <em>trust</em>.</h1>
        <p>{pgs ? `${pgs.length} PGs across ${sectors} sectors of Gurgaon` : 'Loading PGs in Gurgaon…'}</p>
      </div>
      {searchBar}

      {lead && lead.status !== 'verified' && lead.status !== 'rejected' && (
        <button className="h-strip" onClick={() => go('/my-pg')}>
          <IconBuilding size={18} /><span><b>{lead.pg_name}</b> · {(OWNER_STEPS.find(x => x[0] === lead.status) || [])[1]}</span><IconChevron size={16} />
        </button>
      )}

      {err && <div className="notice error pad-x">Couldn't load PGs. Check your internet and reopen the app.</div>}
      {!pgs && !err && <div className="h-skel">{[1, 2, 3].map(i => <div key={i}><div className="skeleton sk-photo" /><div className="skeleton sk-line" /><div className="skeleton sk-line short" /></div>)}</div>}

      {pgs && browsing && <>
        {verifiedRow.length > 0 && <Row title="Verified by SafePlate" sub="Kitchen, water, hygiene & security checked in person" icon={<IconShield size={18} />}>
          {verifiedRow.map(p => <PGCard key={p.id} pg={p} onOpen={open} variant="mini" saved={saved.includes(p.id)} />)}
        </Row>}
        {residentRow.length > 0 && <Row title="Rated by residents" sub="Real reviews from people living there">
          {residentRow.map(p => <PGCard key={p.id} pg={p} onOpen={open} variant="mini" saved={saved.includes(p.id)} />)}
        </Row>}
        {picks.length > 0 && <Row title={me ? 'Top picks near you' : 'Top picks in Gurgaon'} sub="Full details, real photos, well reviewed">
          {picks.map(p => <PGCard key={p.id} pg={p} onOpen={open} variant="mini" saved={saved.includes(p.id)} />)}
        </Row>}
        {areas.length > 0 && <Row title="Explore by area" sub={me ? 'Closest areas first' : 'Most PGs first'}>
          {areas.map(a => (
            <button key={a.sector} className="area-tile" onClick={() => pickArea(a.sector)}>
              <div className="area-img">{a.photo ? <img src={a.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Cover name={'s' + a.sector} small />}</div>
              <b>Sector {a.sector}</b><small>{a.n} PGs{a.d != null ? ` · ${a.d < 1 ? '<1' : a.d.toFixed(0)} km` : ''}</small>
            </button>
          ))}
        </Row>}
        <div className="promo-duo">
          <button className="promo promo-rate" onClick={() => { track('resident_cta'); go('/review') }}>
            <IconPen size={22} /><b>Live in a PG?</b><small>Rate it in 1 minute. Help the next person.</small>
          </button>
          <button className="promo promo-own" onClick={() => { track('owner_cta'); go(myLeads.length ? '/my-pg' : '/owner') }}>
            <IconBuilding size={22} /><b>{myLeads.length ? 'My PG' : 'Own a PG?'}</b><small>{myLeads.length ? 'See your request status' : 'Get the Verified badge free'}</small>
          </button>
        </div>
      </>}

      {pgs && (
        <main className="feed" ref={feedTop}>
          <div className="feed-head">
            <div>
              <h2>{browsing ? (me ? 'All PGs near you' : 'All PGs in Gurgaon') : `${list.length} PG${list.length === 1 ? '' : 's'} found`}</h2>
              <small>{SORT_LABEL[filt.sort] || 'Best match'}{filt.sort === 'rec' ? ' · complete & nearby first' : ''}</small>
            </div>
            {!browsing && <button className="link-btn" onClick={() => { setQ(''); setFilt(x => ({ ...DEFAULT_FILTERS, sort: x.sort })) }}>Clear all</button>}
          </div>
          {list.slice(0, shown).map(p => <PGCard key={p.id} pg={p} onOpen={open} saved={saved.includes(p.id)} />)}
          {list.length > shown && <button className="btn btn-soft btn-block" onClick={() => setShown(shown + PAGE)}>Show more · {list.length - shown} left</button>}
          {list.length === 0 && (
            <div className="empty-state">
              <Cover name="empty" small />
              <b>{filt.trust.includes('verified') ? 'No PG is verified by our team yet' : 'No PGs match this yet'}</b>
              <p>{filt.trust.includes('verified') ? 'Verified means our team visited and checked the kitchen, water, hygiene and security.' : 'Try a nearby sector, or remove a filter.'}</p>
              {nf > 0 && <button className="btn btn-soft" onClick={() => setFilt(x => ({ ...DEFAULT_FILTERS, sort: x.sort }))}>Clear filters</button>}
              {q && <button className="btn btn-soft" onClick={() => { setAsk(true); track('area_request_open') }}>Ask us to add this area</button>}
            </div>
          )}
          <button className="area-ask" onClick={() => { setAsk(true); track('area_request_open') }}>
            <IconPin size={18} /><span><b>Can't find your area?</b><small>Tell us. We add new areas every week.</small></span><IconChevron size={16} />
          </button>
        </main>
      )}

      {pgs && <button className="float-toggle" onClick={() => { setView('map'); track('map_open') }}><IconMap size={18} /> Map</button>}
      <BottomNav at="home" />
      <FilterSheet open={showFilters} value={filt} count={countFilters} hasLocation={!!me} onClose={() => setShowFilters(false)}
        onApply={(v) => { setFilt(v); setShown(PAGE); setShowFilters(false); track('filters_apply', null, { n: countFilters(v), sort: v.sort }) }} />
      <AreaSheet open={ask} onClose={() => setAsk(false)} onDone={(m) => { setAsk(false); flash(m) }} initial={q} />
      <Toast msg={toast} />
    </div>
  )
}

function Row({ title, sub, icon, children }) {
  return (
    <section className="row-sec">
      <div className="row-head"><h2>{icon}{title}</h2>{sub && <small>{sub}</small>}</div>
      <div className="row-scroll">{children}</div>
    </section>
  )
}

export function AreaSheet({ open, onClose, onDone, initial }) {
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
