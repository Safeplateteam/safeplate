// Mishti's voice clips, cartoon sound effects and calm background music. All free:
// clips are made at build time (scripts/make_voice.py); effects and music are synthesized in the browser.
import LINES from './voicelines.json'

const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === '1' } catch { return d } }
const put = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0') } catch {} }
let voiceOn = get('sp_voice', true)
let musicOn = get('sp_music', true)
const subs = new Set()
const notify = () => subs.forEach(f => f())
export const onSoundChange = (f) => { subs.add(f); return () => subs.delete(f) }
export const isVoiceOn = () => voiceOn
export const isMusicOn = () => musicOn
export const lineText = (id) => LINES[id]?.[0] || ''

let ac = null
const ctx = () => { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C() } return ac }

// call from a tap: phones only allow sound after the user touches the screen
export function unlock() {
  const c = ctx(); try { c?.resume() } catch {}
  try { const a = new Audio(); a.muted = true; a.play().catch(() => {}) } catch {}
}

// ── voice clips ──
let current = null
export function stopVoice() { try { current?.pause() } catch {} current = null; try { window.speechSynthesis?.cancel() } catch {} }
export function playClip(id, { onStart, onEnd } = {}) {
  if (!voiceOn || !LINES[id]) { onEnd?.(); return }
  stopVoice()
  const a = new Audio(`./voice/${id}.mp3`)
  current = a; a.volume = 1
  duck(true)
  a.onplay = () => onStart?.()
  a.onended = () => { duck(false); onEnd?.() }
  a.onerror = () => { duck(false); speakFallback(LINES[id][1], onStart, onEnd) }
  a.play().catch(() => { duck(false); speakFallback(LINES[id][1], onStart, onEnd) })
}
// if a clip is missing, try the phone's own voice
function speakFallback(text, onStart, onEnd) {
  try {
    if (!window.speechSynthesis) return onEnd?.()
    const u = new SpeechSynthesisUtterance(text)
    const v = speechSynthesis.getVoices().find(v => /hi-IN|en-IN/.test(v.lang))
    if (v) u.voice = v; u.lang = v?.lang || 'hi-IN'; u.pitch = 1.3; u.rate = 1.05
    u.onstart = () => onStart?.(); u.onend = () => onEnd?.(); u.onerror = () => onEnd?.()
    speechSynthesis.speak(u)
  } catch { onEnd?.() }
}

// ── cartoon sound effects (synthesized, nothing to license) ──
function tone(freq, to, dur, type = 'sine', vol = 0.18, when = 0) {
  const c = ctx(); if (!c) return
  const t = c.currentTime + when, o = c.createOscillator(), g = c.createGain()
  o.type = type; o.frequency.setValueAtTime(freq, t)
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur)
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02)
}
function noise(dur, vol = 0.12, when = 0, fromHz = 400, toHz = 4000) {
  const c = ctx(); if (!c) return
  const t = c.currentTime + when, n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate)
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2
  f.frequency.setValueAtTime(fromHz, t); f.frequency.exponentialRampToValueAtTime(toHz, t + dur)
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  n.buffer = b; n.connect(f); f.connect(g); g.connect(c.destination); n.start(t)
}
const FX = {
  pop: () => { tone(520, 1100, 0.09, 'triangle', 0.2) },
  ding: () => { tone(1318, 0, 0.5, 'sine', 0.14); tone(1760, 0, 0.6, 'sine', 0.08, 0.04) },
  boing: () => { tone(180, 520, 0.12, 'sine', 0.25); tone(520, 160, 0.35, 'sine', 0.18, 0.12) },
  whoosh: () => noise(0.35, 0.16, 0, 300, 3500),
  sad: () => [392, 370, 349, 311].forEach((f, i) => tone(f, i === 3 ? 260 : 0, i === 3 ? 0.9 : 0.3, 'sawtooth', 0.07, i * 0.32)),
  tada: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0, 0.5 + (i === 3 ? 0.6 : 0), 'triangle', 0.13, i * 0.11)),
  drum: () => { for (let i = 0; i < 10; i++) noise(0.06, 0.1, i * 0.05, 800, 1200); tone(110, 50, 0.4, 'sine', 0.3, 0.55) },
  spring: () => { tone(300, 900, 0.18, 'square', 0.06); tone(900, 1400, 0.12, 'triangle', 0.08, 0.16) },
}
export function sfx(name) {
  if (!voiceOn) return
  try { FX[name]?.() } catch {}
  try { navigator.vibrate?.(name === 'boing' || name === 'sad' ? [10, 40, 10] : 12) } catch {}
}

// ── calm lo-fi background music (very soft) ──
let music = null
const SCALE = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3]   // C major pentatonic-ish
const CHORDS = [[130.8, 196, 329.6], [110, 164.8, 261.6], [87.3, 130.8, 220], [98, 146.8, 246.9]]
export function startMusic() {
  if (!musicOn || music) return
  const c = ctx(); if (!c) return
  const out = c.createGain(); out.gain.value = 0.0001; out.connect(c.destination)
  out.gain.exponentialRampToValueAtTime(0.05, c.currentTime + 2)
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(out)
  let step = 0
  const tick = () => {
    const t = c.currentTime
    if (step % 8 === 0) CHORDS[(step / 8) % 4].forEach(f => {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6)
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + 3.7)
    })
    if (Math.random() < 0.55) {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = SCALE[(Math.random() * SCALE.length) | 0]
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + 1)
    }
    step++
  }
  tick(); music = { out, timer: setInterval(tick, 450) }
}
export function stopMusic() {
  if (!music) return
  const c = ctx(), m = music; music = null
  try { m.out.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.6) } catch {}
  setTimeout(() => { clearInterval(m.timer); try { m.out.disconnect() } catch {} }, 700)
}
function duck(down) { if (music && ac) try { music.out.gain.setTargetAtTime(down ? 0.015 : 0.05, ac.currentTime, 0.2) } catch {} }

export function setVoice(on) { voiceOn = on; put('sp_voice', on); if (!on) stopVoice(); notify() }
export function setMusic(on) { musicOn = on; put('sp_music', on); on ? startMusic() : stopMusic(); notify() }
