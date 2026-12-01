// Game-style review: swipe statements, voice "rant" auto-tags, PG personality.
// Every answer maps to the same pillar scores and tags as the normal review, so nothing is lost.

// side: which answer is the "good" one for the PG. yes/no tags are added for each answer.
export const STATEMENTS = [
  { p: 'food', text: 'Khana is tasty, ghar jaisa', good: true, yes: 'tasty', no: null, quip: ['Maa ke haath ka feel 🥹', 'Maggie hi sahara hai 😭'] },
  { p: 'food', text: 'Same menu every single day', good: false, yes: 'less_variety', no: 'good_variety', quip: ['Aloo again? Aloo forever 🥔', 'Menu surprise mode on 🎉'] },
  { p: 'food', text: 'Too much oil in everything', good: false, yes: 'oily', no: null, quip: ['Tel ka samundar 🛢️', 'Healthy king 💪'] },
  { p: 'food', text: 'RO water is safe to drink', good: true, yes: 'clean_water', no: 'bad_water', quip: ['Paani pure, life sure 💧', 'Bisleri budget badh gaya 😬'] },
  { p: 'hygiene', text: 'Washrooms are cleaned daily', good: true, yes: 'clean_washrooms', no: 'dirty_washrooms', quip: ['Shine like a 5-star 🚿', 'Hold your breath mode 😷'] },
  { p: 'hygiene', text: 'Cockroaches pay rent too', good: false, yes: 'cockroaches', no: 'no_pests', quip: ['Roommates with 6 legs 🪳', 'Pest-free zone 🛡️'] },
  { p: 'hygiene', text: 'Rooms get cleaned regularly', good: true, yes: 'daily_cleaning', no: 'dust', quip: ['Jhaadu-pocha champion 🧹', 'Dust bunnies everywhere 🐰'] },
  { p: 'amenities', text: 'Wi-Fi survives past midnight', good: true, yes: 'good_wifi', no: 'bad_wifi', quip: ['Binge-watch approved 📺', 'Hotspot zindabad 📶'] },
  { p: 'amenities', text: 'Power cut = full darkness', good: false, yes: 'power_cuts', no: 'power_backup_ok', quip: ['Candle-light dinner daily 🕯️', 'Backup game strong ⚡'] },
  { p: 'amenities', text: 'Repairs get done in a day or two', good: true, yes: 'quick_repairs', no: 'repairs_pending', quip: ['Bhaiya on speed dial 🔧', '"Kal aa jayega" since March 🗓️'] },
  { p: 'security', text: 'Feels safe coming back at 11 pm', good: true, yes: 'safe_area', no: 'unsafe_area', quip: ['Chill walk home 🌙', 'Run, don\'t walk 🏃'] },
  { p: 'security', text: 'Guard or working CCTV at the gate', good: true, yes: 'guard_present', no: 'no_guard', quip: ['Fort Knox vibes 🔐', 'Gate is always open 🚪'] },
]

// 1–5 per pillar from the swipes (skipped cards don't count)
export function scoresFrom(answers) {
  const out = {}
  for (const p of ['food', 'hygiene', 'amenities', 'security']) {
    const done = STATEMENTS.map((s, i) => [s, answers[i]]).filter(([s, a]) => s.p === p && a != null)
    if (!done.length) { out[p] = 3; continue }
    const good = done.filter(([s, a]) => a === s.good).length
    out[p] = Math.max(1, Math.min(5, Math.round(1 + 4 * good / done.length)))
  }
  return out
}
export function tagsFrom(answers) {
  const t = new Set()
  STATEMENTS.forEach((s, i) => { const a = answers[i]; if (a === true && s.yes) t.add(s.yes); if (a === false && s.no) t.add(s.no) })
  return t
}

// ── Rant mode: Hindi / English / Hinglish keywords → tags ──
const NEG = /\b(nahi|nahin|nhi|na|no|not|never|band|bandh|slow|bekar|bekaar|kharab|ganda|gandi|gande|dirty|bad|worst|bura|buri|smell|badbu|chala jata|chali jati|jaati|jata|rude|problem|issue|cockroach\w*|keed[ae]|chuh[ae]|rats?|lizards?|chipkali|leak\w*|toota|tooti|broken)\b|n't/i
const TOPICS = [
  { re: /cockroach|cockroches|kokroch|कॉकरोच|keede|keeda/i, neg: 'cockroaches', pos: 'no_pests', negOnly: true },
  { re: /\brat|chuha|chuhe/i, neg: 'rats', negOnly: true },
  { re: /\bant\b|ants|lizard|chipkali/i, neg: 'ants_lizards', negOnly: true },
  { re: /wi-?fi|internet|\bnet\b/i, neg: 'bad_wifi', pos: 'good_wifi' },
  { re: /bijli|light|power|electricity|inverter|backup/i, neg: 'power_cuts', pos: 'power_backup_ok' },
  { re: /washing|machine/i, neg: 'no_washing_machine', pos: 'washing_machine_ok' },
  { re: /\boil|oily|tel\b/i, neg: 'oily', posOnly: false, always: 'oily' },
  { re: /stale|basi|baasi/i, always: 'stale_food' },
  { re: /same menu|roz same|daily same|wahi khana/i, always: 'less_variety' },
  { re: /paani|pani|water|\bro\b/i, neg: 'bad_water', pos: 'clean_water' },
  { re: /khana|food|dal|roti|chapati|sabzi|sabji|meal|breakfast|dinner|lunch/i, neg: null, pos: 'tasty', posWords: /tasty|accha|achha|acha|badiya|badhiya|mast|good|great|amazing|ghar jaisa/i },
  { re: /bathroom|washroom|toilet|loo/i, neg: 'dirty_washrooms', pos: 'clean_washrooms' },
  { re: /saaf|clean|safai|cleaning/i, neg: 'dust', pos: 'clean_rooms' },
  { re: /guard|chowkidar|watchman/i, neg: 'no_guard', pos: 'guard_present' },
  { re: /cctv|camera/i, neg: 'cctv_broken', pos: 'cctv_works' },
  { re: /safe|safety|secure|darr|dar lagta|unsafe/i, neg: 'unsafe_area', pos: 'safe_area', negWords: /unsafe|darr|dar lagta|not safe|safe nahi/i },
  { re: /owner|uncle|aunty|aunty ji|bhaiya|staff|manager/i, neg: 'slow_service', pos: 'helpful_staff', posWords: /helpful|accha|achha|nice|sweet|good|caring/i },
  { re: /repair|fix|plumber|electrician/i, neg: 'repairs_pending', pos: 'quick_repairs' },
]
// split into short clauses so "khana accha but wifi band" tags each part on its own
export function tagsFromSpeech(text) {
  const t = new Set()
  for (const part of String(text).split(/[,.!?;]| but | par | lekin | aur | and | magar /i)) {
    for (const k of TOPICS) {
      if (!k.re.test(part)) continue
      if (k.always) { t.add(k.always); continue }
      const negative = k.negWords ? k.negWords.test(part) : NEG.test(part)
      if (k.negOnly) { if (!/\bno\b|nahi|nhi|koi nahi|free/i.test(part)) t.add(k.neg); else if (k.pos) t.add(k.pos); continue }
      if (negative) { if (k.neg) t.add(k.neg) }
      else if (k.posWords ? k.posWords.test(part) : true) { if (k.pos) t.add(k.pos) }
    }
  }
  return t
}

// ── PG personality from the four scores ──
export function personality({ food: f, hygiene: h, amenities: a, security: s }) {
  const avg = (f + h + a + s) / 4
  if (avg >= 4.5) return { id: 'p_5star', title: '5-star hostel vibes', emoji: '🏨', line: 'Good food, clean, safe. Rare find!' }
  if (s <= 2) return { id: 'p_lock', title: 'Lock your door twice', emoji: '🚪', line: 'Security needs real work here.' }
  if (h <= 2 && f >= 4) return { id: 'p_khana', title: 'Great khana, brave bathrooms', emoji: '🍛', line: 'Food wins, cleaning loses.' }
  if (h <= 2) return { id: 'p_cockroach', title: 'Cockroach co-living', emoji: '🪳', line: 'Hygiene is the weak spot.' }
  if (f <= 2 && s >= 4) return { id: 'p_fort', title: 'Fort Knox, sad dal', emoji: '🔐', line: 'Very safe, food needs prayers.' }
  if (f <= 2) return { id: 'p_maggie', title: 'The Maggie survivor', emoji: '🍜', line: 'Keep instant noodles ready.' }
  if (a <= 2) return { id: 'p_wifi', title: 'Wi-Fi desert', emoji: '🏜️', line: 'Living fine, facilities lacking.' }
  if (avg >= 3.75) return { id: 'p_solid', title: 'Solid desi PG', emoji: '👍', line: 'Does the basics well.' }
  return { id: 'p_chalta', title: 'Chalta hai PG', emoji: '🤷', line: 'Okay-ish on most things.' }
}

// badges are the same whatever the rating — only effort counts, never good or bad scores
export function badgesFor({ seconds, rant, tags }) {
  const b = [{ id: 'truth', emoji: '🛡️', name: 'Truth teller' }]
  if (seconds <= 90) b.push({ id: 'speed', emoji: '⚡', name: 'Speed reviewer' })
  if (rant && rant.trim().split(/\s+/).length >= 12) b.push({ id: 'voice', emoji: '🎤', name: 'Voice of the PG' })
  if (tags >= 6) b.push({ id: 'detail', emoji: '🔍', name: 'Detail detective' })
  return b
}

// tiny sounds + haptics (free, built into the phone)
let ctx
export function blip(up = true) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'triangle'; o.frequency.value = up ? 660 : 330
    o.frequency.exponentialRampToValueAtTime(up ? 990 : 220, ctx.currentTime + 0.12)
    g.gain.setValueAtTime(0.12, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18)
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.2)
  } catch {}
  try { navigator.vibrate?.(up ? 12 : [8, 30, 8]) } catch {}
}

// opposite tags (e.g. clean_washrooms ↔ dirty_washrooms): when voice and swipe disagree, the voice wins
export const OPPOSITE = (() => {
  const o = {}
  const pair = (a, b) => { if (a && b) { o[a] = b; o[b] = a } }
  STATEMENTS.forEach(s => pair(s.yes, s.no))
  TOPICS.forEach(t => pair(t.neg, t.pos))
  pair('tasty', 'stale_food'); pair('good_variety', 'less_variety')
  return o
})()
export function mergeTags(swipe, voice) {
  const t = new Set(swipe)
  for (const v of voice) { if (OPPOSITE[v]) t.delete(OPPOSITE[v]); t.add(v) }
  return t
}
