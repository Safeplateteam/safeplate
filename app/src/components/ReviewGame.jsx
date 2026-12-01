import React, { useEffect, useMemo, useRef, useState } from 'react'
import { PILLARS, ISSUE_LABEL, POSITIVE } from '../lib/constants.js'
import { STATEMENTS, scoresFrom, tagsFrom, tagsFromSpeech, personality, badgesFor, mergeTags, OPPOSITE, QUICK_TAGS } from '../lib/game.js'
import { unlock, sfx, startMusic, stopMusic, stopVoice, setVoice, setMusic, isVoiceOn, isMusicOn, onSoundChange } from '../lib/sound.js'
import { track, submitReview, proofImage, uploadPhoto } from '../lib/api.js'
import { gps } from '../lib/location.js'
import { km } from '../pages/Home.jsx'
import Mascot from './Mascot.jsx'

// ~75-second, game-style review: prove you live there → swipe truths → rant → 2 quick taps → result.
// demo=true: nothing is saved (for trying the experience).
const STEPS = ['start', 'proof', 'swipe', 'rant', 'last', 'result']
const pick = (...ids) => ids[(Math.random() * ids.length) | 0]
const ICON = Object.fromEntries(PILLARS.map(p => [p.key, p.icon]))

export default function ReviewGame({ pg, pgs, demo, code, onBack, onSubmitted }) {
  const [step, setStep] = useState('start')
  const [, force] = useState(0)
  useEffect(() => onSoundChange(() => force(n => n + 1)), [])
  useEffect(() => () => { stopMusic(); stopVoice() }, [])
  const [proof, setProof] = useState(null)   // { kind: 'qr'|'location'|'document', lat, lng, doc }
  const [sending, setSending] = useState(false)
  const [sendErr, setSendErr] = useState('')
  const [answers, setAnswers] = useState({})
  const [rant, setRant] = useState('')
  const [last, setLast] = useState({ moved_in: '', still: true, showName: false, name: '', photos: [] })
  const t0 = useRef(Date.now())
  const [now, setNow] = useState(Date.now())
  const [finishedAt, setFinishedAt] = useState(null)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [])
  useEffect(() => { track('game_review_open', pg?.id || null, { demo }) }, []) // eslint-disable-line
  const secs = Math.round(((finishedAt || now) - t0.current) / 1000)

  const swipeTags = useMemo(() => tagsFrom(answers), [answers])
  const heard = useMemo(() => tagsFromSpeech(rant), [rant])
  // tick-box fixes: what the user added / removed by hand win over what Mishti heard
  const [fix, setFix] = useState({ add: [], remove: [] })
  const voiceTags = useMemo(() => new Set([...heard, ...fix.add].filter(t => !fix.remove.includes(t))), [heard, fix])
  const allTags = useMemo(() => { const t = mergeTags(swipeTags, voiceTags); fix.remove.forEach(x => t.delete(x)); return t }, [swipeTags, voiceTags, fix])
  const toggleTag = (t) => setFix(f => {
    const on = voiceTags.has(t), opp = OPPOSITE[t]
    if (on) return { add: f.add.filter(x => x !== t), remove: [...f.remove, t] }
    return { add: [...f.add.filter(x => x !== opp), t], remove: [...f.remove.filter(x => x !== t), ...(opp && voiceTags.has(opp) ? [opp] : [])] }
  })
  const scores = useMemo(() => scoresFrom(answers), [answers])

  const progress = (STEPS.indexOf(step) + (step === 'swipe' ? Object.keys(answers).length / STATEMENTS.length : 0)) / (STEPS.length - 1)
  const finish = async () => {
    if (!demo) {
      setSending(true); setSendErr('')
      try {
        await submitReview({
          pg_id: pg.id, ...scores, issues: [...allTags], comment: rant.trim() || null, photos: last.photos,
          moved_in: last.moved_in, still_living: last.still, anonymous: !last.showName, name: last.showName ? last.name.trim() : null,
          qr: proof?.kind === 'qr' ? code : null,
          lat: proof?.kind === 'location' ? proof.lat : null, lng: proof?.kind === 'location' ? proof.lng : null,
          doc: proof?.kind === 'document' ? proof.doc : null,
        })
        onSubmitted?.()
      } catch (x) { setSendErr(x.message); setSending(false); sfx('boing'); return }
      setSending(false)
    }
    setFinishedAt(Date.now()); setStep('result'); sfx('drum'); setTimeout(() => sfx('tada'), 650)
    track('game_review_done', pg?.id || null, { demo, secs, proof: proof?.kind, tags: allTags.size })
  }
  const begin = () => { unlock(); startMusic(); sfx('spring'); t0.current = Date.now(); setStep('proof'); track('game_start', pg?.id || null) }

  return (
    <div className="page game">
      <header className="game-top">
        <button className="icon-btn" onClick={onBack}>‹</button>
        <div className="game-bar"><i style={{ width: Math.round(progress * 100) + '%' }} /></div>
        <span className="game-time">⏱ {step === 'start' ? '0:00' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}</span>
        <button className="snd" onClick={() => setVoice(!isVoiceOn())} aria-label="Voice and sounds">{isVoiceOn() ? '🔊' : '🔇'}</button>
        <button className={'snd' + (isMusicOn() ? '' : ' off')} onClick={() => setMusic(!isMusicOn())} aria-label="Music">🎵</button>
      </header>
      {demo && step !== 'result' && <div className="demo-note">Demo · nothing is saved</div>}

      {step === 'start' && <Start pg={pg} onStart={begin} />}
      {step === 'proof' && <Proof pg={pg} demo={demo} code={code} proof={proof} onProof={(p) => { setProof(p); sfx('tada'); setTimeout(() => setStep('swipe'), 2600) }} />}
      {step === 'swipe' && <Swipe answers={answers} setAnswers={setAnswers} onDone={() => setStep('rant')} />}
      {step === 'rant' && <Rant text={rant} setText={setRant} heard={heard} tags={voiceTags} onToggle={toggleTag} onDone={() => { sfx('whoosh'); setStep('last') }} />}
      {step === 'last' && <Last v={last} set={setLast} sending={sending} err={sendErr} onDone={() => { sfx('whoosh'); finish() }} />}
      {step === 'result' && <Result pg={pg} pgs={pgs} scores={scores} tags={allTags} secs={secs} rant={rant} last={last} demo={demo} pending={proof?.kind === 'document'} onBack={onBack} />}
    </div>
  )
}

// ── 0. Start: one tap turns on Mishti's voice (phones need a tap before any sound) ──
function Start({ pg, onStart }) {
  return (
    <div className="game-body start">
      <Mascot mood="wave" clip={null} text={"Hi! I'm Mishti 👋 Let's play a 1-minute game about your PG!"} size={150} />
      <button className="play-btn" onClick={onStart}>▶ Tap to play with Mishti <small>🔊 Sound on for the full fun</small></button>
      <p className="muted small">About 1 minute · Swipe, speak, done · Anonymous by default</p>
    </div>
  )
}

// ── 1. Prove you live there ──
function Proof({ pg, demo, code, proof, onProof }) {
  const [okClip] = useState(() => pick('proof_ok_1', 'proof_ok_2'))
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const fileRef = useRef(null)
  // scanned the PG's QR poster → already proven
  useEffect(() => { if (code && !proof) { const t = setTimeout(() => onProof({ kind: 'qr' }), 1800); return () => clearTimeout(t) } }, []) // eslint-disable-line
  const choose = async (k) => {
    setErr('')
    if (demo) return onProof({ kind: k })
    if (k === 'qr') return setErr('Open your phone camera and scan the SafePlate QR poster inside your PG. It brings you right back here, already verified.')
    if (k === 'document') return fileRef.current?.click()
    setBusy('location')
    try {
      if (pg.lat == null) throw new Error("This PG isn't on the map yet. Use your rent receipt instead.")
      const p = await gps({ accurate: true, fresh: true })
      const d = km([p.lat, p.lng], [pg.lat, pg.lng]) * 1000
      if (d > 150) throw new Error(`You seem to be ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} away. Try again from inside the PG, or use your rent receipt.`)
      onProof({ kind: 'location', lat: p.lat, lng: p.lng })
    } catch (x) { setErr(x.message); sfx('boing') } finally { setBusy('') }
  }
  const onDoc = async (file) => {
    if (!file) return
    setBusy('document'); setErr('')
    try { onProof({ kind: 'document', doc: await proofImage(file) }) } catch (x) { setErr(x.message) } finally { setBusy('') }
  }
  const opts = [
    ['qr', '🔳', 'Scan the QR in your PG', code ? 'Scanned' : 'Instant, use your phone camera'],
    ['location', '📍', "I'm at my PG right now", busy === 'location' ? 'Checking where you are…' : 'One tap, checks you are inside'],
    ['document', '📄', 'Rent receipt or agreement', busy === 'document' ? 'Reading photo…' : 'Team checks it, then deletes it'],
  ]
  const done = proof?.kind
  return (
    <div className="game-body">
      {done ? <Mascot mood="laugh" clip={okClip} /> : <Mascot mood="happy" clip="intro" then="proof_ask" />}
      <h2>Show you live at <span className="hl">{pg?.name || 'your PG'}</span></h2>
      <p className="muted">Only real residents can review on SafePlate. That's why people trust it.</p>
      <div className="proof-list">
        {opts.map(([k, e, t, sub]) => (
          <button key={k} className={'proof-opt' + (done === k ? ' done' : '')} disabled={!!done || !!busy} onClick={() => choose(k)}>
            <span className="pe">{done === k ? '✅' : e}</span><span><b>{t}</b><small>{done === k ? (k === 'document' ? 'Got it. Our team will check it' : 'Verified resident') : sub}</small></span>
          </button>
        ))}
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => onDoc(e.target.files[0])} />
      {err && <div className="notice error">{err}</div>}
      <p className="small muted">🔒 Your receipt is seen only by our team and deleted after checking.</p>
    </div>
  )
}

// ── 2. Swipe the truth ──
// Mishti reacts to the card you just answered while it's still on screen, then the next card comes in.
const PROMPTS = ['Sach bolo! 👉', 'Hmm, ye wala? 🤔', 'Next one! 👀', 'Honest answer please 😇', 'Chalo, ye batao 👇', 'Almost there! 💪']
function Swipe({ answers, setAnswers, onDone }) {
  const i = Object.keys(answers).length
  const card = STATEMENTS[i]
  const [dx, setDx] = useState(0)
  const [pending, setPending] = useState(null)   // { a } while Mishti reacts to this card
  const [quip, setQuip] = useState({ clip: 'swipe_start', mood: 'happy', n: 0 })
  const start = useRef(null)
  const timer = useRef(null)
  const reacted = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => { if (i >= STATEMENTS.length) { sfx('drum'); const t = setTimeout(onDone, 2400); return () => clearTimeout(t) } }, [i]) // eslint-disable-line
  if (!card) return <div className="game-body"><Mascot mood="laugh" clip="swipe_done" /></div>

  const answer = (a) => {
    if (pending) return
    setPending({ a }); setDx(0)
    if (a != null) {
      const good = a === card.good
      sfx(good ? pick('pop', 'ding') : pick('boing', 'sad'))
      setQuip(q => ({ clip: `q${i}_${good ? 'good' : 'bad'}`, mood: good ? 'laugh' : (card.p === 'security' ? 'wow' : 'sad'), n: q.n + 1 }))
    } else { sfx('whoosh'); setQuip(q => ({ clip: pick('skip_1', 'skip_2'), mood: 'think', n: q.n + 1 })) }
    // react on the same card; move on when Mishti finishes (at least 1.1 s, at most 3.2 s)
    const t0 = Date.now(); let moved = false
    const next = () => {
      if (moved) return; moved = true; clearTimeout(timer.current)
      setAnswers(x => ({ ...x, [i]: a })); setPending(null)
      if (i + 1 < STATEMENTS.length) setQuip(q => ({ clip: null, text: PROMPTS[(i + 1) % PROMPTS.length], mood: 'happy', n: q.n + 1 }))
    }
    reacted.current = () => { const wait = 1100 - (Date.now() - t0); wait > 0 ? (timer.current = setTimeout(next, wait)) : next() }
    timer.current = setTimeout(next, 3200)
  }
  const up = () => { if (start.current == null) return; start.current = null; if (dx > 90) answer(true); else if (dx < -90) answer(false); else setDx(0) }
  const fly = pending ? (pending.a === true ? ' fly-right' : pending.a === false ? ' fly-left' : ' fly-down') : ''
  return (
    <div className="game-body">
      <Mascot key={quip.n} mood={quip.mood} clip={quip.clip} text={quip.text} size={92} onEnd={() => { if (pending) reacted.current?.() }} />
      <div className="swipe-head"><span>{ICON[card.p]} {PILLARS.find(p => p.key === card.p).label}</span><span>{i + 1} / {STATEMENTS.length}</span></div>
      <div className="swipe-stack">
        {STATEMENTS[i + 1] && <div className="swipe-card under">{STATEMENTS[i + 1].text}</div>}
        <div key={i} className={'swipe-card' + fly}
          style={pending ? undefined : { transform: `translateX(${dx}px) rotate(${dx / 14}deg)`, transition: start.current == null ? 'transform .25s' : 'none' }}
          onPointerDown={e => { if (pending) return; start.current = e.clientX - dx; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (start.current != null) setDx(e.clientX - start.current) }}
          onPointerUp={up} onPointerCancel={up}>
          {(pending?.a === true || (!pending && dx > 40)) && <span className="stamp yes">SO TRUE</span>}
          {(pending?.a === false || (!pending && dx < -40)) && <span className="stamp no">NOPE</span>}
          {pending && pending.a == null && <span className="stamp skip">SKIP</span>}
          <div className="sc-icon">{ICON[card.p]}</div>
          <div className="sc-text">{card.text}</div>
          <small className="muted">Swipe right if true, left if not</small>
        </div>
      </div>
      <div className={'swipe-btns' + (pending ? ' wait' : '')}>
        <button className="sw-no" disabled={!!pending} onClick={() => answer(false)}>✕<small>Nope</small></button>
        <button className="sw-skip" disabled={!!pending} onClick={() => answer(null)}>Not sure</button>
        <button className="sw-yes" disabled={!!pending} onClick={() => answer(true)}>✓<small>So true</small></button>
      </div>
    </div>
  )
}

// ── 3. Rant mode: speak, tags appear ──
function Rant({ text, setText, heard, tags, onToggle, onDone }) {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
  const [on, setOn] = useState(false)
  const [interim, setInterim] = useState('')
  const rec = useRef(null)
  const seen = useRef(new Set())
  const [said, setSaid] = useState({ clip: 'rant_start', mood: 'listen' })
  useEffect(() => {
    for (const t of heard) if (!seen.current.has(t)) {
      seen.current.add(t); sfx('pop')
      setSaid({ clip: 'noted_' + t, mood: POSITIVE.has(t) ? 'laugh' : 'wow' })
    }
  }, [heard])
  useEffect(() => () => rec.current?.stop(), [])
  const toggle = () => {
    if (on) { rec.current?.stop(); startMusic(); return }
    stopVoice(); stopMusic()   // so the mic doesn't hear Mishti or the music
    const r = new SR(); r.lang = 'en-IN'; r.continuous = true; r.interimResults = true
    r.onresult = (e) => {
      let fin = '', mid = ''
      for (let k = e.resultIndex; k < e.results.length; k++) (e.results[k].isFinal ? (fin += e.results[k][0].transcript + ' ') : (mid += e.results[k][0].transcript))
      if (fin) setText(t => (t + ' ' + fin).trim())
      setInterim(mid)
    }
    r.onend = () => { setOn(false); setInterim(''); startMusic() }
    r.onerror = () => { setOn(false); setInterim('') }
    rec.current = r; r.start(); setOn(true); track('rant_mic')
  }
  return (
    <div className="game-body">
      <Mascot mood={said.mood} clip={said.clip} speak={!on} size={92} />
      <p className="muted">Talk like you're telling a friend, in Hindi or English. Tags fill in by themselves.</p>
      {SR ? (
        <button className={'mic' + (on ? ' on' : '')} onClick={toggle}>{on ? '■' : '🎤'}<small>{on ? 'Tap to stop' : 'Tap and speak'}</small></button>
      ) : <p className="small muted">Tip: use the 🎤 on your keyboard to speak instead of typing.</p>}
      <textarea className="input rant-box" rows={3} maxLength={800} placeholder="Khana theek hai, but wifi raat ko band…"
        value={text + (interim ? ' ' + interim : '')} onChange={e => setText(e.target.value)} />
      <div className="fix-tags">
        <small>{text.trim() ? 'Did Mishti get it right? Tap to fix' : 'Or just tick what\'s true'}</small>
        <div className="tag-pop">
          {[...new Set([...tags, ...QUICK_TAGS])].map(t => {
            const on = tags.has(t)
            return <button key={t} type="button" className={'tg tick' + (on ? ' on ' + (POSITIVE.has(t) ? 'good' : 'bad') : '')} onClick={() => { onToggle(t); sfx(on ? 'whoosh' : 'pop') }}>
              <i>{on ? '✓' : ''}</i>{POSITIVE.has(t) ? '👍' : '⚠️'} {ISSUE_LABEL[t] || t}
            </button>
          })}
        </div>
      </div>
      <p className="small muted">🔒 Your voice is never recorded or saved, only the text.</p>
      <button className="btn btn-primary btn-block btn-lg" onClick={() => { rec.current?.stop(); onDone() }}>{text.trim() ? 'Next' : 'Skip'}</button>
    </div>
  )
}

// ── 4. Two quick taps ──
function Last({ v, set, onDone, sending, err }) {
  const [up, setUp] = useState(0)
  const addPhotos = async (files) => {
    for (const f of [...files].slice(0, 4 - v.photos.length)) {
      setUp(n => n + 1)
      try { const u = await uploadPhoto(f, 'reviews'); set(x => ({ ...x, photos: [...x.photos, u].slice(0, 4) })) } catch {} finally { setUp(n => n - 1) }
    }
  }
  const months = useMemo(() => {
    const out = []; const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1)
    for (let k = 0; k < 36; k++) { out.push([d.toISOString().slice(0, 7), d.toLocaleString('en-IN', { month: 'short', year: 'numeric' })]); d.setMonth(d.getMonth() - 1) }
    return out
  }, [])
  return (
    <div className="game-body">
      <Mascot mood="think" clip="last" size={92} />
      <label>When did you move in?
        <select className="input" value={v.moved_in} onChange={e => set({ ...v, moved_in: e.target.value })}>
          <option value="">Choose month</option>
          {months.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <div className="seg">
        <button className={v.still ? 'on' : ''} onClick={() => set({ ...v, still: true })}>I still live here</button>
        <button className={!v.still ? 'on' : ''} onClick={() => set({ ...v, still: false })}>I moved out</button>
      </div>
      <div className="anon-box">
        <div><b>{v.showName ? 'Showing your first name' : '🕶️ Anonymous review'}</b>
          <small>{v.showName ? 'Others see your first name' : 'Shown as "Verified resident". Only our team knows it is you.'}</small></div>
        <button className={'toggle' + (v.showName ? ' on' : '')} onClick={() => set({ ...v, showName: !v.showName })} aria-label="Show my name"><i /></button>
      </div>
      {v.showName && <input className="input" maxLength={30} placeholder="Your first name" value={v.name} onChange={e => set({ ...v, name: e.target.value })} />}
      <div className="photo-pick game-photos">
        <b>📷 Photos <small className="muted">(optional)</small></b>
        <div className="thumbs">
          {v.photos.map(u => <div key={u} className="thumb-x"><img src={u} alt="" /><button type="button" onClick={() => set({ ...v, photos: v.photos.filter(x => x !== u) })}>✕</button></div>)}
          {up > 0 && <div className="thumb-x uploading">…</div>}
          {v.photos.length + up < 4 && <label className="add-photo">＋<input type="file" accept="image/*" multiple hidden onChange={e => { addPhotos(e.target.files); e.target.value = '' }} /></label>}
        </div>
      </div>
      {err && <div className="notice error">{err}</div>}
      <button className="btn btn-primary btn-block btn-lg" disabled={sending || up > 0 || !v.moved_in || (v.showName && v.name.trim().length < 2)} onClick={onDone}>{sending ? 'Posting…' : up ? 'Uploading photos…' : 'Post my review 🚀'}</button>
    </div>
  )
}

// ── 5. Result: confetti, PG personality, badges, share, sector quest ──
function Result({ pg, pgs, scores, tags, secs, rant, last, demo, pending, onBack }) {
  const pers = personality(scores)
  const badges = badgesFor({ seconds: secs, rant, tags: tags.size })
  const sector = pg?.sector
  const quest = useMemo(() => {
    const inSec = (pgs || []).filter(p => p.sector && p.sector === sector)
    const total = inSec.length || 20
    const done = inSec.filter(p => (p.score?.review_count || 0) > 0).length + 1
    return { total, done: Math.min(done, total), pct: Math.min(100, Math.round(100 * done / total)) }
  }, [pgs, sector])
  const share = async () => {
    track('game_share')
    const blob = await storyCard({ pers, badges, secs })
    const file = new File([blob], 'safeplate-story.png', { type: 'image/png' })
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: 'I just helped make Gurgaon PGs safer 🛡️ #SafePlate' }); return }
    } catch { return }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'safeplate-story.png'; a.click()
  }
  return (
    <div className="game-body result">
      <Confetti />
      <Mascot mood="laugh" clip="result" then={pers.id} size={100} />
      <div className="done-time">Done in <b>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</b>{secs <= 90 ? ' · faster than most residents ⚡' : ''}</div>
      <div className="persona">
        <div className="pe-emoji">{pers.emoji}</div>
        <small>This PG's personality</small>
        <h2>{pers.title}</h2>
        <p>{pers.line}</p>
        <div className="pe-scores">{PILLARS.map(p => <span key={p.key}>{p.icon} {scores[p.key]}</span>)}</div>
      </div>
      <div className="badges">{badges.map(b => <div key={b.id} className="badge-pop"><span>{b.emoji}</span><small>{b.name}</small></div>)}</div>
      <div className="quest">
        <div className="row-between"><b>🗺️ Sector {sector || '—'} quest</b><span>{quest.pct}%</span></div>
        <div className="game-bar big"><i style={{ width: quest.pct + '%' }} /></div>
        <small>You helped map {quest.done} of {quest.total} PGs here. Invite flatmates to finish it!</small>
      </div>
      {pending && !demo && <div className="notice">📄 Your review goes live once our team checks your receipt, usually within a day. The receipt photo is deleted after that.</div>}
      <p className="small muted">{last.showName ? `Posted as ${last.name.trim()} · Verified resident` : 'Posted anonymously as "Verified resident"'}{demo ? ' (demo, not saved)' : ''}</p>
      <button className="btn btn-primary btn-block btn-lg" onClick={share}>📲 Share my story</button>
      <button className="btn btn-ghost btn-block" onClick={onBack}>Back to SafePlate</button>
    </div>
  )
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 70 }, (_, k) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.8 + Math.random() * 1.4, rot: Math.random() * 360,
    color: ['#0F5132', '#F59E0B', '#E07A1F', '#3B5BDB', '#B42318', '#12B76A'][k % 6],
  })), [])
  return <div className="confetti" aria-hidden="true">{bits.map((b, k) => <i key={k} style={{ left: b.left + '%', background: b.color, animationDelay: b.delay + 's', animationDuration: b.dur + 's', transform: `rotate(${b.rot}deg)` }} />)}</div>
}

// 1080×1920 story image — no PG name or ratings, so it's safe to share anywhere
function storyCard({ pers, badges, secs }) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920
  const g = c.getContext('2d')
  g.fillStyle = '#0F5132'; g.fillRect(0, 0, 1080, 1920)
  g.fillStyle = '#F59E0B'; g.beginPath(); g.arc(900, 260, 120, 0, 7); g.fill()
  g.fillStyle = '#fff'; g.textAlign = 'center'
  g.font = '700 64px system-ui, sans-serif'; g.fillText('SafePlate', 540, 260)
  g.font = '160px system-ui'; g.fillText('🛡️', 540, 620)
  g.font = '700 84px system-ui, sans-serif'; g.fillText('I just helped make', 540, 820); g.fillText('Gurgaon PGs safer', 540, 920)
  g.font = '400 46px system-ui, sans-serif'; g.fillText(`Honest review in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} ⚡`, 540, 1030)
  g.font = '110px system-ui'; g.fillText(badges.map(b => b.emoji).join('  '), 540, 1260)
  g.font = '400 44px system-ui, sans-serif'; g.fillText(badges.map(b => b.name).join(' · '), 540, 1350)
  g.font = '700 50px system-ui, sans-serif'; g.fillText('Check the PG before you pay.', 540, 1650)
  g.font = '400 40px system-ui, sans-serif'; g.fillText('safeplateteam.github.io/safeplate', 540, 1720)
  return new Promise(r => c.toBlob(r, 'image/png'))
}
