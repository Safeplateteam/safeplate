// Ranking: complete PGs first, near PGs first, never "random".
import { useEffect, useState } from 'react'

export function km(a, b) {
  const R = 6371, t = x => x * Math.PI / 180
  const h = Math.sin(t(b[0] - a[0]) / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(t(b[1] - a[1]) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// photos stored by SafePlate (or Street View) never expire; old Google links often do
export const lasting = (u) => /supabase\.co\/storage|streetviewpixels/.test(u || '')
export const reviews = (p) => p.score?.review_count || 0

// how much real detail a listing has
export function richness(p) {
  const photos = p.photos || []
  return (p.verified ? 6 : 0) + Math.min(3, reviews(p))
    + (photos.some(lasting) ? 2.5 : photos.length ? 0.5 : 0) + Math.min(1.5, photos.length * 0.3)
    + (p.rent_min ? 1 : 0) + (p.gender ? 0.5 : 0) + (p.meals ? 0.5 : 0) + Math.min(2, (p.amenities || []).length * 0.25)
    + Math.min(2, Math.log10(1 + (p.web_review_count || 0))) + (p.web_rating ? 0.5 : 0)
}

// 0 = checked by our team … 5 = almost nothing known
export function tier(p) {
  if (p.verified) return 0
  if (reviews(p) > 0 || p.rent_min) return 1
  const ph = p.photos || []
  const good = ph.some(lasting)
  if (good && p.gender && (p.web_review_count || 0) >= 10) return 2
  if (good && p.web_rating) return 3
  if (ph.length && p.web_rating) return 4
  return 5
}
export const isComplete = (p) => tier(p) <= 2

// public rating weighted by how many reviews it has (5★ from 2 reviews shouldn't beat 4.6★ from 400)
export const confidence = (p) => ((p.web_rating || 0) * (p.web_review_count || 0) + 3.5 * 8) / ((p.web_review_count || 0) + 8)
export const rating = (p) => (p.verified || reviews(p) > 0) ? p.score?.trust_score : p.web_rating

const ring = (d) => d == null ? 0 : d <= 3 ? 0 : d <= 8 ? 1 : 2          // close / same side of town / far
const band = (d) => d == null ? 0 : d <= 0.7 ? 0 : d <= 1.5 ? 1 : d <= 3 ? 2 : d <= 5 ? 3 : d <= 8 ? 4 : 5

// "Recommended": nearby first, and among nearby PGs the most complete ones first
export function recommended(a, b) {
  return (ring(a.dist) - ring(b.dist)) || (tier(a) - tier(b)) || (band(a.dist) - band(b.dist))
    || (richness(b) - richness(a)) || ((a.dist ?? 99) - (b.dist ?? 99)) || (confidence(b) - confidence(a))
}
export const byDistance = (a, b) => ((a.dist ?? 999) - (b.dist ?? 999)) || (tier(a) - tier(b))
export const byRating = (a, b) => (tier(a) <= 1 ? 0 : 1) - (tier(b) <= 1 ? 0 : 1) || (confidence(b) - confidence(a))
export const byReviews = (a, b) => (reviews(b) - reviews(a)) || ((b.web_review_count || 0) - (a.web_review_count || 0))

export function distText(d) {
  if (d == null) return ''
  return d < 0.975 ? `${Math.max(50, Math.round(d * 1000 / 50) * 50)} m` : `${d < 10 ? d.toFixed(1) : Math.round(d)} km`
}

// ── saved PGs (kept on this phone) ──
const KEY = 'sp_saved'
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
export const savedIds = read
export function toggleSaved(id) {
  const now = read()
  const next = now.includes(id) ? now.filter(x => x !== id) : [id, ...now]
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
  window.dispatchEvent(new Event('sp-saved'))
  try { navigator.vibrate && navigator.vibrate(12) } catch {}
  return next.includes(id)
}
export function useSaved() {
  const [ids, setIds] = useState(read)
  useEffect(() => {
    const on = () => setIds(read())
    window.addEventListener('sp-saved', on); window.addEventListener('storage', on)
    return () => { window.removeEventListener('sp-saved', on); window.removeEventListener('storage', on) }
  }, [])
  return ids
}
