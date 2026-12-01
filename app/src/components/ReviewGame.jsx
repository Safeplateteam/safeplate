import React, { useEffect, useMemo, useRef, useState } from 'react'
import { PILLARS, ISSUE_LABEL, POSITIVE } from '../lib/constants.js'
import { STATEMENTS, scoresFrom, tagsFrom, tagsFromSpeech, personality, badgesFor, blip } from '../lib/game.js'
import { track } from '../lib/api.js'
import Mascot from './Mascot.jsx'

// ~75-second, game-style review: prove you live there → swipe truths → rant → 2 quick taps → result.
// demo=true: nothing is saved (for trying the experience).
const STEPS = ['proof', 'swipe', 'rant', 'last', 'result']
const ICON = Object.fromEntries(PILLARS.map(p => [p.key, p.icon]))

export default function ReviewGame({ pg, pgs, demo, onBack }) {
  const [step, setStep] = useState('proof')
  const [proof, setProof] = useState(null)
  const [answers, setAnswers] = useState({})
  const [rant, setRant] = useState('')
  const [last, setLast] = useState({ moved_in: '', still: true, showName: false, name: '' })
  const t0 = useRef(Date.now())
  const [now, setNow] = useState(Date.now())
  const [finishedAt, setFinishedAt] = useState(null)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [])
  useEffect(() => { track('game_review_open', pg?.id || null, { demo }) }, []) // eslint-disable-line
  const secs = Math.round(((finishedAt || now) - t0.current) / 1000)

  const swipeTags = useMemo(() => tagsFrom(answers), [answers])
  const voiceTags = useMemo(() => tagsFromSpeech(rant), [rant])
  const allTags = useMemo(() => new Set([...swipeTags, ...voiceTags]), [swipeTags, voiceTags])
  const scores = useMemo(() => scoresFrom(answers), [answers])

  const progress = (STEPS.indexOf(step) + (step === 'swipe' ? Object.keys(answers).length / STATEMENTS.length : 0)) / (STEPS.length - 1)
  const finish = () => { setFinishedAt(Date.now()); setStep('result'); blip(true); track('game_review_done', pg?.id || null, { demo, secs }) }

  return (
    <div className="page game">
      <header className="game-top">
        <button className="icon-btn" onClick={onBack}>‹</button>
        <div className="game-bar"><i style={{ width: Math.round(progress * 100) + '%' }} /></div>
        <span className="game-time">⏱ {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
      </header>
      {demo && step !== 'result' && <div className="demo-note">Demo · nothing is saved</div>}

      {step === 'proof' && <Proof pg={pg} proof={proof} onProof={(p) => { setProof(p); blip(true); setTimeout(() => setStep('swipe'), 900) }} />}
      {step === 'swipe' && <Swipe answers={answers} setAnswers={setAnswers} onDone={() => setStep('rant')} />}
      {step === 'rant' && <Rant text={rant} setText={setRant} tags={voiceTags} onDone={() => setStep('last')} />}
      {step === 'last' && <Last v={last} set={setLast} onDone={finish} />}
      {step === 'result' && <Result pg={pg} pgs={pgs} scores={scores} tags={allTags} secs={secs} rant={rant} last={last} demo={demo} onBack={onBack} />}
    </div>
  )
}

// ── 1. Prove you live there ──
function Proof({ pg, proof, onProof }) {
  const opts = [
    ['qr', '🔳', 'Scan the QR in your PG', 'Instant'],
    ['location', '📍', "I'm at my PG right now", 'One tap, checks you are inside'],
    ['document', '📄', 'Rent receipt or agreement', 'Team checks it, then deletes it'],
  ]
  return (
    <div className="game-body">
      <Mascot mood={proof ? 'laugh' : 'wave'} line={proof ? 'Yay, verified resident! Chalo, game shuru karein 🎮' : `Hi! I'm Mishti 👋 Pehle batao, you live at ${pg?.name || 'this PG'}, right?`} />
      <h2>Show you live at <span className="hl">{pg?.name || 'your PG'}</span></h2>
      <p className="muted">Only real residents can review on SafePlate. That's why people trust it.</p>
      <div className="proof-list">
        {opts.map(([k, e, t, s]) => (
          <button key={k} className={'proof-opt' + (proof === k ? ' done' : '')} disabled={!!proof} onClick={() => onProof(k)}>
            <span className="pe">{proof === k ? '✅' : e}</span><span><b>{t}</b><small>{proof === k ? 'Verified resident' : s}</small></span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── 2. Swipe the truth ──
function Swipe({ answers, setAnswers, onDone }) {
  const i = Object.keys(answers).length
  const card = STATEMENTS[i]
  const [dx, setDx] = useState(0)
  const [quip, setQuip] = useState({ text: 'Sach bolo! Swipe right if true, left if nope 😄', mood: 'happy' })
  const start = useRef(null)
  useEffect(() => { if (i >= STATEMENTS.length) { const t = setTimeout(onDone, 700); return () => clearTimeout(t) } }, [i]) // eslint-disable-line
  if (!card) return <div className="game-body"><Mascot mood="laugh" line="Wah! 12 truths done 🎉" /></div>

  const answer = (a) => {
    setAnswers(x => ({ ...x, [i]: a })); setDx(0)
    if (a != null) { const good = a === card.good; blip(good); setQuip({ text: card.quip[good ? 0 : 1], mood: good ? 'laugh' : (card.p === 'security' ? 'wow' : 'sad') }) }
    else setQuip({ text: 'No problem, next one!', mood: 'think' })
  }
  const up = () => { if (start.current == null) return; start.current = null; if (dx > 90) answer(true); else if (dx < -90) answer(false); else setDx(0) }
  return (
    <div className="game-body">
      <Mascot mood={quip.mood} line={quip.text} size={92} />
      <div className="swipe-head"><span>{ICON[card.p]} {PILLARS.find(p => p.key === card.p).label}</span><span>{i + 1} / {STATEMENTS.length}</span></div>
      <div className="swipe-stack">
        {STATEMENTS[i + 1] && <div className="swipe-card under">{STATEMENTS[i + 1].text}</div>}
        <div key={i} className="swipe-card"
          style={{ transform: `translateX(${dx}px) rotate(${dx / 14}deg)`, transition: start.current == null ? 'transform .25s' : 'none' }}
          onPointerDown={e => { start.current = e.clientX - dx; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (start.current != null) setDx(e.clientX - start.current) }}
          onPointerUp={up} onPointerCancel={up}>
          {dx > 40 && <span className="stamp yes">SO TRUE</span>}
          {dx < -40 && <span className="stamp no">NOPE</span>}
          <div className="sc-icon">{ICON[card.p]}</div>
          <div className="sc-text">{card.text}</div>
          <small className="muted">Swipe right if true, left if not</small>
        </div>
      </div>
      <div className="swipe-btns">
        <button className="sw-no" onClick={() => answer(false)}>✕<small>Nope</small></button>
        <button className="sw-skip" onClick={() => answer(null)}>Not sure</button>
        <button className="sw-yes" onClick={() => answer(true)}>✓<small>So true</small></button>
      </div>
    </div>
  )
}

// ── 3. Rant mode: speak, tags appear ──
function Rant({ text, setText, tags, onDone }) {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
  const [on, setOn] = useState(false)
  const [interim, setInterim] = useState('')
  const rec = useRef(null)
  const seen = useRef(new Set())
  const [said, setSaid] = useState({ text: 'Ab dil khol ke bolo! Main sun rahi hoon 🎧', mood: 'listen' })
  useEffect(() => {
    for (const t of tags) if (!seen.current.has(t)) {
      seen.current.add(t); blip(true)
      setSaid({ text: `Noted: ${ISSUE_LABEL[t] || t}!`, mood: POSITIVE.has(t) ? 'laugh' : 'wow' })
    }
  }, [tags])
  useEffect(() => () => rec.current?.stop(), [])
  const toggle = () => {
    if (on) { rec.current?.stop(); return }
    const r = new SR(); r.lang = 'en-IN'; r.continuous = true; r.interimResults = true
    r.onresult = (e) => {
      let fin = '', mid = ''
      for (let k = e.resultIndex; k < e.results.length; k++) (e.results[k].isFinal ? (fin += e.results[k][0].transcript + ' ') : (mid += e.results[k][0].transcript))
      if (fin) setText(t => (t + ' ' + fin).trim())
      setInterim(mid)
    }
    r.onend = () => { setOn(false); setInterim('') }
    r.onerror = () => { setOn(false); setInterim('') }
    rec.current = r; r.start(); setOn(true); track('rant_mic')
  }
  return (
    <div className="game-body">
      <Mascot mood={said.mood} line={said.text} speak={!on} size={92} />
      <p className="muted">Talk like you're telling a friend, in Hindi or English. Tags fill in by themselves.</p>
      {SR ? (
        <button className={'mic' + (on ? ' on' : '')} onClick={toggle}>{on ? '■' : '🎤'}<small>{on ? 'Tap to stop' : 'Tap and speak'}</small></button>
      ) : <p className="small muted">Tip: use the 🎤 on your keyboard to speak instead of typing.</p>}
      <textarea className="input rant-box" rows={3} maxLength={800} placeholder="Khana theek hai, but wifi raat ko band…"
        value={text + (interim ? ' ' + interim : '')} onChange={e => setText(e.target.value)} />
      <div className="tag-pop">
        {[...tags].map(t => <span key={t} className={'tg ' + (POSITIVE.has(t) ? 'good' : 'bad')}>{POSITIVE.has(t) ? '👍' : '⚠️'} {ISSUE_LABEL[t] || t}</span>)}
      </div>
      <p className="small muted">🔒 Your voice is never recorded or saved, only the text.</p>
      <button className="btn btn-primary btn-block btn-lg" onClick={() => { rec.current?.stop(); onDone() }}>{text.trim() ? 'Next' : 'Skip'}</button>
    </div>
  )
}

// ── 4. Two quick taps ──
function Last({ v, set, onDone }) {
  const months = useMemo(() => {
    const out = []; const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1)
    for (let k = 0; k < 36; k++) { out.push([d.toISOString().slice(0, 7), d.toLocaleString('en-IN', { month: 'short', year: 'numeric' })]); d.setMonth(d.getMonth() - 1) }
    return out
  }, [])
  return (
    <div className="game-body">
      <Mascot mood="think" line="Bas do chhote sawaal, and you're done ⚡" size={92} />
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
      <button className="btn btn-primary btn-block btn-lg" disabled={!v.moved_in || (v.showName && v.name.trim().length < 2)} onClick={onDone}>Post my review 🚀</button>
    </div>
  )
}

// ── 5. Result: confetti, PG personality, badges, share, sector quest ──
function Result({ pg, pgs, scores, tags, secs, rant, last, demo, onBack }) {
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
      <Mascot mood="laugh" line={`Wohoo! You made Gurgaon PGs safer 🎉 This PG is: ${pers.title}!`} size={100} />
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
