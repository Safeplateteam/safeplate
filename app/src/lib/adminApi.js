// Team-only database calls. Imported only by the admin site, never by the customer app.
import { rpc, sb } from './api.js'

// the "places" Edge Function: Google Maps search and lasting photo copies (team only)
async function places(body) {
  const { data, error } = await sb.functions.invoke('places', { body })
  if (error) {
    let msg = error.message
    try { msg = (await error.context.json()).error || msg } catch {}
    throw new Error(/Failed to send|fetch/i.test(msg) ? 'Google Maps search is not set up yet, or the internet is down.' : msg)
  }
  return data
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
  replies: (pass) => rpc('admin_replies', { pass }),
  setReplyHidden: (pass, review, hide) => rpc('admin_set_reply_hidden', { pass, review, hide }),
  outbox: (pass) => rpc('admin_outbox', { pass }),
  peopleActivity: (pass, who) => rpc('admin_people_activity', { pass, who }),
  findOnGoogle: (pass, query) => places({ action: 'lookup', pass, query }).then(d => d.results || []),
  keepPhotos: (pass, place_id, photos) => places({ action: 'cache', pass, place_id, photos }).then(d => d.photos || []),
  importPlace: (pass, item) => rpc('admin_import_place', { pass, item }),
  deletePg: (pass, pg) => rpc('admin_delete_pg', { pass, pg }),
  reviewQueue: (pass) => rpc('admin_review_queue', { pass }),
  reviewProof: (pass, review) => rpc('admin_review_proof', { pass, review }),
  decideReview: (pass, review, approve) => rpc('admin_decide_review', { pass, review, approve }),
  teamVerify: (pass, review) => rpc('admin_team_verify', { pass, review }),
  setArea: (pass, area_id, new_status, new_priority = null) => rpc('admin_set_area', { pass, area_id, new_status, new_priority }),
  addArea: (pass, area, prio = 10) => rpc('admin_add_area', { pass, area, prio }),
}
