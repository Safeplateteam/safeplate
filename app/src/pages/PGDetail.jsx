import React, { useEffect, useMemo, useState } from 'react'
import { loadPgDetail, requestVisit, sendFeedback, track, uploadPhoto, addPgPhotos, reportReview, owner } from '../lib/api.js'
import { showEmail, PILLARS, ISSUE_LABEL, POSITIVE, AMENITY_LABEL, CHECKLIST, GENDER_LABEL, rentText, scoreColor, vacancyText } from '../lib/constants.js'
import { Gallery, ScorePill, Stars, Sheet, Toast, timeAgo } from '../components/ui.jsx'
import MapView from '../components/MapView.jsx'
import { SaveButton } from '../components/PGCard.jsx'
import { IconBack, IconShare, IconPin, IconShield, IconRupee, IconPeople, IconPlate, IconBed, IconDirections, IconStar, IconInfo } from '../components/icons.jsx'
import { PUBLIC_URL } from '../lib/api.js'
import { savedLocation } from '../lib/location.js'
import { km, distText, useSaved } from '../lib/rank.js'
import { go, goBack } from '../App.jsx'

export default function PGDetail({ pg, loading, onChange }) {
  const [d, setD] = useState(null)
  const [visit, setVisit] = useState(false)
  const [toast, setToast] = useState('')
  const [added, setAdded] = useState([])      // photos this user just added (shown at once)
  const [allTags, setAllTags] = useState(false)
  const [older, setOlder] = useState(false)
  const [how, setHow] = useState(false)
  const [reporting, setReporting] = useState(null)
  const [uploading, setUploading] = useState(0)
  const [isOwner, setIsOwner] = useState(false)   // the verified owner of this PG can reply to reviews
  const saved = useSaved()
  useEffect(() => { if (pg) loadPgDetail(pg.id).then(setD) }, [pg])
  useEffect(() => {
    if (pg?.verified) owner.myLeads().then(ls => setIsOwner(ls.some(l => l.pg_id === pg.id && l.status === 'verified'))).catch(() => {})
  }, [pg])
  const reload = () => loadPgDetail(pg.id).then(setD)

  // count how often each problem is mentioned by residents
  const issueCounts = useMemo(() => {
    const c = {}
    ;(d?.reviews || []).forEach(r => (r.issues || []).forEach(i => { c[i] = (c[i] || 0) + 1 }))
    return c
  }, [d])

  const verifiedReviews = (d?.reviews || []).filter(r => r.proof)
  const olderReviews = (d?.reviews || []).filter(r => !r.proof)
  const topTags = useMemo(() => PILLARS.flatMap(p => [...p.positives, ...p.issues]).filter(([k]) => issueCounts[k])
    .sort((a, b) => issueCounts[b[0]] - issueCounts[a[0]]), [issueCounts])
  if (loading) return <div className="page"><div className="skeleton" style={{ height: 260 }} /></div>
  if (!pg) return <div className="page"><div className="empty">PG not found. <a onClick={() => go('/')}>Back to list</a></div></div>

  const s = pg.score || {}
  const here = savedLocation()
  const dist = here && pg.lat ? km([here.lat, here.lng], [pg.lat, pg.lng]) : null
  const share = async () => {
    const url = PUBLIC_URL + '#/pg/' + pg.id
    track('share_pg', pg.id)
    try { if (navigator.share) { await navigator.share({ title: pg.name, text: `${pg.name} on SafePlate`, url }); return } } catch { return }
    try { await navigator.clipboard.writeText(url); flash('Link copied') } catch { flash(url) }
  }
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2600) }
  const photos = [...(pg.photos || []), ...added.filter(u => !(pg.photos || []).includes(u))]
  const addPhotos = async (files) => {
    const list = [...files].slice(0, 5); if (!list.length) return
    setUploading(list.length)
    try {
      const urls = []
      for (const f of list) { urls.push(await uploadPhoto(f, 'reviews')); setUploading(n => n - 1) }
      await addPgPhotos(pg.id, urls)
      setAdded(a => [...a, ...urls]); track('add_pg_photos', pg.id, { n: urls.length })
      flash(`📷 ${urls.length} photo${urls.length > 1 ? 's' : ''} added. Thank you!`)
      onChange?.()
    } catch (x) { flash(x.message) } finally { setUploading(0) }
  }

  return (
    <div className="page detail detail2">
      <div className="detail-media">
        <Gallery photos={photos} alt={pg.name} counter eager cover={{ name: pg.name, sector: pg.sector }} />
        <div className="dm-bar">
          <button className="round-btn" onClick={() => goBack('/')} aria-label="Back"><IconBack size={20} sw={2.4} /></button>
          <span />
          <button className="round-btn" onClick={share} aria-label="Share"><IconShare size={19} /></button>
          <SaveButton id={pg.id} saved={saved.includes(pg.id)} light />
        </div>
        {!pg.verified && (
          <label className={'add-photos-btn' + (uploading ? ' busy' : '')}>
            {uploading ? 'Uploading…' : photos.length ? '＋ Add photos' : '＋ Add the first photo'}
            <input type="file" accept="image/*" multiple hidden disabled={!!uploading} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} />
          </label>
        )}
      </div>

      <div className="detail-body">
        <div className="d-badges">
          {pg.verified
            ? <button className="tt tt-verified" onClick={() => go('/verification')}><IconShield size={13} sw={2.4} /> Verified by SafePlate <IconInfo size={13} /></button>
            : <span className="tt tt-muted">Not verified by SafePlate yet</span>}
          {GENDER_LABEL[pg.gender] && <span className="tt tt-plain">{GENDER_LABEL[pg.gender]} PG</span>}
        </div>
        {isOwner && <div className="notice owner-note">🏠 This is your PG. You can reply to reviews below. <a className="link" onClick={() => go('/my-pg')}>Update rent & free beds</a></div>}
        <h1>{pg.name}</h1>
        <div className="d-where"><IconPin size={16} /><span>{pg.address || (pg.sector && `Sector ${pg.sector}, Gurgaon`)}{dist != null ? <b> · {distText(dist)} away</b> : null}</span></div>
        {pg.lat && <button className="d-dir" onClick={() => { track('directions', pg.id, { from: 'top' }); go('/directions/' + pg.id) }}><IconDirections size={16} /> Get directions</button>}

        <div className="d-facts">
          <Fact icon={<IconRupee size={18} />} label="Rent" value={rentText(pg)} />
          <Fact icon={<IconPeople size={18} />} label="For" value={GENDER_LABEL[pg.gender]} />
          <Fact icon={<IconPlate size={18} />} label="Meals" value={pg.meals} />
          <Fact icon={<IconBed size={18} />} label="Beds" value={vacancyText(pg)} good={vacancyText(pg) && pg.beds_free > 0} />
        </div>
        {vacancyText(pg) && <small className="muted owner-updated">Rent and free beds updated by the verified owner {timeAgo(pg.owner_updated_at)}</small>}
        {!pg.verified && !rentText(pg) && <small className="muted owner-updated">Details not listed yet are confirmed by our team when you request a visit.</small>}

        {(pg.verified || s.review_count > 0) && (
          <section className="block trust">
            <div className="trust-head">
              <ScorePill value={s.trust_score} big label="/5" />
              <div>
                <h2>{pg.verified ? 'SafePlate Trust Score' : 'Resident score'}</h2>
                <p className="muted">{!pg.verified ? `From ${s.review_count} resident review${s.review_count > 1 ? 's' : ''} on SafePlate · not yet checked by our team` : s.review_count ? `From ${s.review_count} resident review${s.review_count > 1 ? 's' : ''} + our team's visit` : "From our team's on-site audit"}{pg.verified_at ? ` · verified ${timeAgo(pg.verified_at)}` : ''}</p>
              </div>
            </div>
            <div className="rings">
              {PILLARS.map(p => { const v = s[p.key] ?? pg['audit_' + p.key]; return <Ring key={p.key} icon={p.icon} label={p.label} value={v} /> })}
            </div>
            {topTags.length > 0 && (
              <div className="say">
                <small>What residents say</small>
                <div className="issue-tags">
                  {(allTags ? topTags : topTags.slice(0, 6)).map(([k, l]) => <span key={k} className={'issue' + (POSITIVE.has(k) ? ' good' : '')}>{POSITIVE.has(k) ? '👍' : '⚠️'} {l} · {issueCounts[k]}</span>)}
                  {topTags.length > 6 && <button className="link-btn" onClick={() => setAllTags(!allTags)}>{allTags ? 'Show less' : `See all ${topTags.length}`}</button>}
                </div>
              </div>
            )}
          </section>
        )}
        {!pg.verified && (
          <section className="block unverified-box">
            {pg.source === 'resident' ? <div className="web-big"><span>🏠</span><small>Added by a resident of this PG</small></div> : <div className="web-big">
              <span className="wb-num"><IconStar size={22} /> {pg.web_rating != null ? Number(pg.web_rating).toFixed(1) : '–'}</span>
              <div><b>Public web rating</b><small>{pg.web_review_count ? `From ${pg.web_review_count} reviews on the web` : 'From the web'}</small></div>
            </div>}
            <p>This PG is <b>not yet onboarded or verified by SafePlate</b>. We haven't checked its kitchen, water, hygiene or security.{pg.source === 'resident' ? '' : ' Ratings below are public reviews from the web.'}</p>
            {s.review_count > 0 && <p className="muted">{s.review_count} SafePlate user review{s.review_count > 1 ? 's' : ''} below.</p>}
          </section>
        )}

        {pg.verified && pg.audit_checklist && Object.keys(pg.audit_checklist).length > 0 && (
          <section className="block">
            <h3>What our team checked</h3>
            <ul className="checklist">
              {CHECKLIST.filter(([k]) => k in pg.audit_checklist).map(([k, l]) => (
                <li key={k} className={pg.audit_checklist[k] ? 'ok' : 'bad'}>{pg.audit_checklist[k] ? '✓' : '✕'} {l}</li>
              ))}
            </ul>
            {pg.audit_notes && <p className="audit-note">“{pg.audit_notes}” — SafePlate team</p>}
          </section>
        )}

        {pg.amenities?.length > 0 && (
          <section className="block">
            <h3>Amenities</h3>
            <div className="amen">{pg.amenities.map(a => <span key={a}>{AMENITY_LABEL[a] || a}</span>)}</div>
          </section>
        )}

        <DecisionPrompt pg={pg} onDone={() => flash('Thanks! That helps us a lot 🙏')} />

        <section className="block">
          <div className="row-between">
            <h3>Resident reviews {verifiedReviews.length ? `(${verifiedReviews.length})` : ''}</h3>
            <button className="btn btn-small btn-outline" onClick={() => go('/review/' + pg.id)}>Write a review</button>
          </div>
          <button className="trust-line" onClick={() => { setHow(true); track('how_verify_open', pg.id) }}>🛡️ Only verified residents can review · <u>How we check</u></button>
          {d && verifiedReviews.length === 0 && <p className="muted">No verified reviews yet. Live here? Be the first, it takes about a minute.</p>}
          {verifiedReviews.map(r => <Review key={r.id} r={r} onReport={() => setReporting(r)} isOwner={isOwner} onReplied={(m) => { reload(); flash(m) }} />)}
          {olderReviews.length > 0 && (
            <>
              <button className="link-btn" onClick={() => setOlder(!older)}>{older ? 'Hide' : 'Show'} {olderReviews.length} older unverified review{olderReviews.length > 1 ? 's' : ''}</button>
              {older && <p className="small muted">Posted before resident checks started. Not counted in the score.</p>}
              {older && olderReviews.map(r => <Review key={r.id} r={r} onReport={() => setReporting(r)} />)}
            </>
          )}
        </section>

        {d?.web?.length > 0 && (
          <section className="block">
            <h3>Public reviews from the web</h3>
            <p className="muted small">Not verified by SafePlate. Shown so you have more to go on.</p>
            {d.web.map(w => (
              <div key={w.id} className="review web">
                <div className="review-head">
                  <div className="avatar grey">{(w.author || '?')[0]}</div>
                  <div><b>{w.author || 'Anonymous'}</b><small><Stars value={w.rating} /> {w.posted}</small></div>
                </div>
                {w.body && <p className="pre">{w.body.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')}</p>}
                {w.photos?.length > 0 && <div className="thumbs">{w.photos.map(u => <img key={u} src={u} alt="" referrerPolicy="no-referrer" />)}</div>}
              </div>
            ))}
          </section>
        )}

        {pg.lat && (
          <section className="block">
            <div className="row-between"><h3>Location</h3>
              <button className="btn btn-small btn-soft" onClick={() => { track('directions', pg.id); go('/directions/' + pg.id) }}><IconDirections size={16} /> Directions</button></div>
            <div className="d-map"><MapView pgs={[pg]} single height="200px" /></div>
          </section>
        )}
      </div>

      <div className="sticky-bar d-cta">
        <div>
          <b>{rentText(pg) || 'Rent on request'}</b>
          <small>{pg.verified ? 'Verified by SafePlate' : 'Free visit, arranged by our team'}</small>
        </div>
        <button className="btn btn-cta" onClick={() => { setVisit(true); track('visit_open', pg.id) }}>Request a visit</button>
      </div>

      <HowSheet open={how} onClose={() => setHow(false)} />
      <ReportSheet review={reporting} onClose={() => setReporting(null)} onDone={() => { setReporting(null); flash('Thanks. Our team will check this review.') }} />
      <VisitSheet pg={pg} open={visit} onClose={() => setVisit(false)} onDone={() => { setVisit(false); flash('Request sent! Our team will call you within 24h.') }} />
      <Toast msg={toast} />
    </div>
  )
}

function Fact({ icon, label, value, good }) {
  return (
    <div className={'fact' + (value ? '' : ' missing') + (good ? ' good' : '')}>
      <span className="fact-ic">{icon}</span>
      <div><small>{label}</small><b>{value || 'Ask on visit'}</b></div>
    </div>
  )
}

function DecisionPrompt({ pg, onDone }) {
  const key = 'sp_fb_' + pg.id
  const [state, setState] = useState(() => { try { return localStorage.getItem(key) } catch { return null } })
  const [reason, setReason] = useState('')
  const [helped, setHelped] = useState(null)
  if (state === 'done') return null
  const submit = async (h, why = '') => {
    await sendFeedback({ pg_id: pg.id, helped: h, reason: why || null })
    track(h ? 'helped_yes' : 'helped_no', pg.id)
    try { localStorage.setItem(key, 'done') } catch {}
    setState('done'); onDone()
  }
  return (
    <section className="block decide">
      <h3>Did this help you decide about this PG?</h3>
      {helped === null ? (
        <div className="decide-btns">
          <button className="btn btn-outline" onClick={() => setHelped(true)}>👍 Yes</button>
          <button className="btn btn-outline" onClick={() => setHelped(false)}>👎 Not really</button>
        </div>
      ) : (
        <div className="decide-more">
          <input className="input" value={reason} onChange={e => setReason(e.target.value)} maxLength={300}
            placeholder={helped ? 'What helped the most? (optional)' : 'What was missing? (optional)'} />
          <button className="btn btn-primary" onClick={() => submit(helped, reason)}>Send</button>
        </div>
      )}
    </section>
  )
}

function VisitSheet({ pg, open, onClose, onDone }) {
  const [v, setV] = useState({ name: '', phone: '', move_in: 'This month', message: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      await requestVisit({ pg_id: pg.id, ...v, phone: v.phone.replace(/\D/g, '').slice(-10) })
      track('visit_request', pg.id); onDone()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Request a visit">
      <form onSubmit={send} className="form">
        <p className="muted small">The SafePlate team will arrange a visit to <b>{pg.name}</b> and call you back. Your number is never shown publicly.</p>
        <label>Your name<input className="input" required value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></label>
        <label>Mobile number<input className="input" required inputMode="numeric" placeholder="10-digit mobile" value={v.phone} onChange={e => setV({ ...v, phone: e.target.value })} /></label>
        <label>When are you moving?
          <select className="input" value={v.move_in} onChange={e => setV({ ...v, move_in: e.target.value })}>
            <option>This week</option><option>This month</option><option>Next month</option><option>Just exploring</option>
          </select>
        </label>
        <label>Anything to ask? (optional)<input className="input" maxLength={300} value={v.message} onChange={e => setV({ ...v, message: e.target.value })} /></label>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
      </form>
    </Sheet>
  )
}

// score as a coloured ring (fills up to the score)
function Ring({ icon, label, value }) {
  const v = value == null ? null : Number(value)
  const c = 2 * Math.PI * 26, col = scoreColor(v)
  return (
    <div className="ring">
      <svg viewBox="0 0 64 64" width="64" height="64">
        <circle cx="32" cy="32" r="26" fill="none" stroke="#EEF0F3" strokeWidth="7" />
        <circle cx="32" cy="32" r="26" fill="none" stroke={col} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${v ? (c * v / 5).toFixed(1) : 0} ${c}`} transform="rotate(-90 32 32)" />
        <text x="32" y="37" textAnchor="middle" fontSize="16" fontWeight="800" fill={col}>{v != null ? v.toFixed(1) : '–'}</text>
      </svg>
      <span>{icon} {label}</span>
    </div>
  )
}

const PROOF = { qr: ['🔳', 'Scanned in PG'], location: ['📍', 'Checked in at PG'], document: ['📄', 'Rent receipt checked'], team: ['✅', 'Checked by team'] }
const AVATAR_COLORS = ['#0F5132', '#B7791F', '#3B5BDB', '#B42318', '#7A5AF8', '#0E7C66']
function stayText(r) {
  if (r.moved_in) {
    const m = Math.max(1, Math.round((Date.now() - new Date(r.moved_in)) / (30.4 * 86400000)))
    const t = m >= 12 ? `${Math.floor(m / 12)} yr${m >= 24 ? 's' : ''}${m % 12 ? ` ${m % 12} mo` : ''}` : `${m} mo`
    return r.still_living === false ? `Lived here ${t}` : `Living here ${t}`
  }
  return r.months_stayed ? `Stayed ${r.months_stayed} mo` : ''
}
function Review({ r, onReport, isOwner, onReplied }) {
  const [replying, setReplying] = useState(false)
  const [text, setText] = useState(r.owner_reply || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const send = async (body) => {
    setBusy(true); setErr('')
    try { await owner.reply(r.id, body); setReplying(false); track('owner_reply', r.pg_id); onReplied?.(body ? 'Reply posted ✓' : 'Reply removed') }
    catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const anon = !r.name
  const col = AVATAR_COLORS[(r.id || '').charCodeAt(0) % AVATAR_COLORS.length]
  const [pe, pl] = PROOF[r.proof] || ['', '']
  return (
    <div className="review">
      <div className="review-head">
        <div className="avatar" style={{ background: anon ? '#344054' : col }}>{anon ? '🕶️' : r.name[0].toUpperCase()}</div>
        <div>
          <b>{anon ? 'Verified resident' : r.name.includes('@') ? showEmail(r.name) : r.name}</b>
          {r.proof ? <span className="proof-tag">{pe} {pl}</span> : <span className="proof-tag grey">Unverified</span>}
          <small>{[stayText(r), timeAgo(r.created_at)].filter(Boolean).join(' · ')}</small>
        </div>
        <button className="report-btn" onClick={onReport} aria-label="Report review">⚑</button>
      </div>
      <div className="review-scores">{PILLARS.map(p => <span key={p.key} style={{ color: scoreColor(r[p.key]) }}>{p.icon} {r[p.key]}</span>)}</div>
      {r.issues?.length > 0 && <div className="issue-tags">{[...r.issues].sort((a, b) => POSITIVE.has(b) - POSITIVE.has(a)).slice(0, 6).map(i => <span key={i} className={'issue' + (POSITIVE.has(i) ? ' good' : '')}>{ISSUE_LABEL[i] || i}</span>)}</div>}
      {r.comment && <p className="pre">{r.comment}</p>}
      {r.photos?.length > 0 && <div className="thumbs">{r.photos.map(u => <img key={u} src={u} alt="" />)}</div>}
      {r.owner_reply && !replying && (
        <div className="owner-reply"><div className="row-between"><b>🏠 Reply from the owner</b><small>{timeAgo(r.owner_reply_at)}</small></div><p className="pre">{r.owner_reply}</p></div>
      )}
      {isOwner && !replying && <button className="link-btn small" onClick={() => { setText(r.owner_reply || ''); setReplying(true) }}>{r.owner_reply ? 'Edit your reply' : 'Reply as the owner'}</button>}
      {replying && (
        <div className="reply-box">
          <textarea className="input" rows={3} maxLength={500} value={text} onChange={e => setText(e.target.value)} placeholder="Thank them, and say what you've done about it. Be polite: everyone can read this." />
          <div className="row-between"><small className="muted">{text.length}/500 · one public reply per review</small></div>
          {err && <div className="notice error">{err}</div>}
          <div className="admin-actions">
            <button className="btn btn-small btn-primary" disabled={busy || text.trim().length < 2} onClick={() => send(text.trim())}>{busy ? 'Posting…' : 'Post reply'}</button>
            {r.owner_reply && <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => send('')}>Remove reply</button>}
            <button className="btn btn-small btn-ghost" disabled={busy} onClick={() => setReplying(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

function HowSheet({ open, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} title="How SafePlate verifies reviews">
      <div className="how">
        <p>Only people who really live in a PG can review it. Each review shows how it was checked:</p>
        <div><span>🔳</span><p><b>Scanned in PG</b>Scanned the SafePlate QR poster inside the PG.</p></div>
        <div><span>📍</span><p><b>Checked in at PG</b>Phone location was inside the PG when reviewing.</p></div>
        <div><span>📄</span><p><b>Rent receipt checked</b>Our team checked a rent receipt or agreement, then deleted it.</p></div>
        <div><span>🕶️</span><p><b>Anonymous by default</b>Reviewers can hide their name. Our team still knows who wrote it, so fake reviews can be removed.</p></div>
        <div><span>⚑</span><p><b>Report anything odd</b>Tap the flag on a review. Our team checks every report.</p></div>
        <p className="muted small">One review per person per PG, after living there at least a month. Owners can't review their own PG.</p>
      </div>
    </Sheet>
  )
}

function ReportSheet({ review, onClose, onDone }) {
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const reasons = ['Fake or paid review', "Doesn't live there", 'Abusive or personal', 'Wrong PG', 'Something else']
  const send = async () => {
    setBusy(true); setErr('')
    try { await reportReview(review.id, why); track('review_report'); setWhy(''); onDone() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={!!review} onClose={onClose} title="Report this review">
      <div className="fs-pills report-reasons">{reasons.map(r => <button key={r} className={why === r ? 'on' : ''} onClick={() => setWhy(r)}>{r}</button>)}</div>
      {err && <div className="notice error">{err}</div>}
      <button className="btn btn-primary btn-block" disabled={!why || busy} onClick={send}>{busy ? 'Sending…' : 'Send report'}</button>
    </Sheet>
  )
}
