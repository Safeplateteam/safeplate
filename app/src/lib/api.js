import { createClient } from '@supabase/supabase-js'

// Publishable key: safe to ship inside the app (access is controlled by database rules)
export const SUPABASE_URL = 'https://agcvwaauvtofnvymwhsc.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_9_qjvc3ekBBo98OI85vfxw_0vyztTZu'
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })

// Email OTP for reviews (Supabase Auth + Brevo). false = reviewers type a phone number without OTP.
export const EMAIL_OTP = true
// Phone.email Client ID (not used; email OTP chosen instead)
export const PHONE_EMAIL_CLIENT_ID = ''

export async function verifiedEmail() {
  const { data } = await sb.auth.getSession()
  return data.session?.user?.email || null
}
export async function sendEmailCode(email) {
  const { error } = await sb.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } })
  if (error) throw new Error(error.message.includes('rate') ? 'Too many codes requested. Please wait a few minutes and try again.' : error.message)
}
export async function checkEmailCode(email, token) {
  const { data, error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'email' })
  if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'That code is wrong or expired. Request a new one.' : error.message)
  return data.user?.email
}
export async function signOutEmail() { await sb.auth.signOut(); try { localStorage.removeItem('sp_login_at') } catch {} }

// Sign-in lasts 10 days on a device, then the app asks for a new code
export const LOGIN_DAYS = 10
export function markLogin() { try { localStorage.setItem('sp_login_at', String(Date.now())) } catch {} }
export async function currentUser() {
  const { data } = await sb.auth.getSession()
  const user = data.session?.user
  if (!user) return null
  let at = 0
  try { at = Number(localStorage.getItem('sp_login_at') || 0) } catch {}
  if (!at) { markLogin(); return user.email }
  if (Date.now() - at > LOGIN_DAYS * 86400000) { await signOutEmail(); return null }
  return user.email
}

// Public web link of the app (used inside QR posters)
export const PUBLIC_URL = 'https://safeplateteam.github.io/safeplate/'

export const PG_COLS = 'id,name,address,sector,lat,lng,verified,source,gender,rent_min,rent_max,meals,amenities,photos,web_rating,web_review_count,audit_food,audit_hygiene,audit_amenities,audit_security,audit_notes,audit_checklist,verified_at,created_at'

export async function loadPgs() {
  const [{ data: pgs, error }, { data: scores }] = await Promise.all([
    sb.from('pgs').select(PG_COLS).order('verified', { ascending: false }).order('web_rating', { ascending: false, nullsFirst: false }),
    sb.from('pg_scores').select('*'),
  ])
  if (error) throw error
  const byId = Object.fromEntries((scores || []).map(s => [s.pg_id, s]))
  return (pgs || []).map(p => ({ ...p, score: byId[p.id] || { review_count: 0 } }))
}

export async function loadPgDetail(id) {
  const [{ data: reviews }, { data: web }] = await Promise.all([
    sb.from('reviews_public').select('*').eq('pg_id', id).order('created_at', { ascending: false }),
    sb.from('web_reviews').select('*').eq('pg_id', id).order('created_at', { ascending: true }),
  ])
  return { reviews: reviews || [], web: web || [] }
}

export async function submitReview(r) {
  const { data, error } = await sb.rpc('submit_review', { r })
  if (error) throw new Error(friendly(error.message))
  return data
}

export async function requestArea(area) {
  const { data, error } = await sb.rpc('request_area', { area })
  if (error) throw new Error(friendly(error.message))
  return data
}

// a resident adds a PG that isn't listed yet (signed in), then rates it
export const addPg = (pg) => rpc('resident_add_pg', { pg })
// anyone signed in can add photos to a PG that isn't verified yet (max 5 each)
export const addPgPhotos = (pg, urls) => rpc('add_pg_photos', { pg, urls })
export const reportReview = (review, reason) => rpc('report_review', { review, reason })

// PG owners (signed in with their email)
export const owner = {
  submit: (lead) => rpc('owner_submit', { lead }),
  myLeads: () => rpc('owner_my_leads', {}),
  cancel: (id) => rpc('owner_cancel', { lead_id: id }),
  demand: (sec) => rpc('area_demand', { sec }),
}

export async function requestVisit(v) {
  const { error } = await sb.from('visit_requests').insert(v)
  if (error) throw new Error(friendly(error.message))
}

export async function sendFeedback(f) {
  await sb.from('feedback').insert({ ...f, session_id: sessionId() })
}

export async function uploadPhoto(file, folder = 'reviews') {
  const small = await shrink(file)
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
  const { error } = await sb.storage.from('photos').upload(path, small, { contentType: 'image/jpeg' })
  if (error) throw new Error('Photo upload failed: ' + error.message)
  return sb.storage.from('photos').getPublicUrl(path).data.publicUrl
}

// ── admin (team only, passphrase checked inside the database) ──
export const admin = {
  // two locks: signed in with a team email + passphrase → 12-hour session key (used as "pass" below)
  login: async (pass) => { const r = await rpc('admin_login', { pass }); if (r?.error) throw new Error(r.error); return r },
  logout: (pass) => rpc('admin_logout', { pass }),
  stats: (pass) => rpc('admin_stats', { pass }),
  activity: (pass) => rpc('admin_activity', { pass }),
  users: (pass, q) => rpc('admin_users', { pass, q }),
  userData: (pass, who) => rpc('admin_user_data', { pass, who }),
  deletePerson: (pass, who, confirm) => rpc('admin_delete_person', { pass, who, confirm }),
  exportData: (pass, what) => rpc('admin_export', { pass, what }),
  dashboard: (pass) => rpc('admin_dashboard', { pass }),
  savePg: (pass, pg) => rpc('admin_save_pg', { pass, pg }),
  hideReview: (pass, review_id, is_hidden) => rpc('admin_set_review_hidden', { pass, review_id, is_hidden }),
  qrCodes: (pass) => rpc('admin_qr_codes', { pass }),
  areas: (pass) => rpc('admin_areas', { pass }),
  ownerLeads: (pass) => rpc('admin_owner_leads', { pass }),
  setOwnerLead: (pass, lead_id, new_status) => rpc('admin_set_owner_lead', { pass, lead_id, new_status }),
  linkOwnerLead: (pass, lead_id, pg) => rpc('admin_link_owner_lead', { pass, lead_id, pg }),
  ownerFunnel: (pass) => rpc('admin_owner_funnel', { pass }),
  deletePg: (pass, pg) => rpc('admin_delete_pg', { pass, pg }),
  reviewQueue: (pass) => rpc('admin_review_queue', { pass }),
  reviewProof: (pass, review) => rpc('admin_review_proof', { pass, review }),
  decideReview: (pass, review, approve) => rpc('admin_decide_review', { pass, review, approve }),
  teamVerify: (pass, review) => rpc('admin_team_verify', { pass, review }),
  setArea: (pass, area_id, new_status, new_priority = null) => rpc('admin_set_area', { pass, area_id, new_status, new_priority }),
  addArea: (pass, area, prio = 10) => rpc('admin_add_area', { pass, area, prio }),
}
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(friendly(error.message))
  return data
}

// ── analytics ──
export function sessionId() {
  try {
    let s = localStorage.getItem('sp_session')
    if (!s) { s = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('sp_session', s) }
    return s
  } catch { return 'nostorage' }
}
export function track(event, pg_id = null, meta = {}) {
  sb.from('events').insert({ event, pg_id, meta, session_id: sessionId() }).then(() => {}, () => {})
}

function friendly(msg = '') {
  if (msg.includes('owner_leads_phone_check')) return 'Please enter a valid 10-digit Indian mobile number.'
  if (msg.includes('owner_name_check')) return 'Please enter your name.'
  if (msg.includes('pg_name_check')) return 'Please enter the PG name.'
  if (msg.includes('phone_check')) return 'Please enter a valid 10-digit Indian mobile number.'
  if (msg.includes('name_check')) return 'Please enter your name (2–40 characters).'
  if (msg.includes('already reviewed')) return 'You have already reviewed this PG.'
  return msg
}

// rent receipt / agreement → small JPEG data URL, sent privately with the review (never stored publicly)
export function proofImage(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      let q = 0.75, url = c.toDataURL('image/jpeg', q)
      while (url.length > 850000 && q > 0.35) { q -= 0.1; url = c.toDataURL('image/jpeg', q) }
      URL.revokeObjectURL(img.src); resolve(url)
    }
    img.onerror = () => reject(new Error('Could not read that photo. Try another one.'))
    img.src = URL.createObjectURL(file)
  })
}

// resize photos on the phone before upload (keeps us inside the free 1 GB)
function shrink(file, max = 1280) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      c.toBlob(b => resolve(b || file), 'image/jpeg', 0.8)
    }
    img.onerror = () => resolve(file)
    img.src = URL.createObjectURL(file)
  })
}
