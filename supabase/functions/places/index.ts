// SafePlate "places" Edge Function (Supabase, Deno).
// 1. lookup : team admin searches Google Maps (name or Maps link) through Apify -> list of places.
// 2. cache  : copy a place's Google photos into SafePlate's own storage so they never expire.
// Callers: the admin panel (signed-in team member + live admin session) or the weekly scraper (scraper key).
// Secrets: APIFY_TOKEN (set in Supabase -> Edge Functions -> Secrets). SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

// keys: newer projects provide SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS (JSON), older ones the *_KEY names
const fromJson = (name: string) => { try { const v = JSON.parse(Deno.env.get(name) ?? '{}'); return v.default ?? Object.values(v)[0] ?? '' } catch { return '' } }
const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = fromJson('SUPABASE_PUBLISHABLE_KEYS') || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_9_qjvc3ekBBo98OI85vfxw_0vyztTZu'
const SERVICE = fromJson('SUPABASE_SECRET_KEYS') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
// secret keys (sb_secret_…) go in the apikey header; old JWT service keys also as Bearer
const serviceHeaders = (): Record<string, string> => SERVICE.startsWith('sb_') ? { apikey: SERVICE } : { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` }
const APIFY = Deno.env.get('APIFY_TOKEN') ?? ''
const ACTOR = 'compass~crawler-google-places'
const APIFY_BASE = Deno.env.get('APIFY_BASE') ?? 'https://api.apify.com'   // overridable for tests only
const ALLOWED = ['https://safeplateteam.github.io', 'http://localhost:4173', 'http://localhost:5173']

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED.includes(origin) ? origin : ALLOWED[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
})
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })

// is this a team admin (session key) or the scraper (scraper key)?
async function allowed(req: Request, body: Record<string, unknown>): Promise<boolean> {
  if (typeof body.scraper_key === 'string') {
    const r = await fetch(`${URL_}/rest/v1/rpc/scraper_areas`, {
      method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ k: body.scraper_key }) })
    return r.ok
  }
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ') || typeof body.pass !== 'string') return false
  const r = await fetch(`${URL_}/rest/v1/rpc/admin_ping`, {
    method: 'POST', headers: { apikey: ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ pass: body.pass }) })
  return r.ok
}

const sectorOf = (a: string) => (a.match(/Sector[\s-]*(\d{1,3})/i) ?? [])[1] ?? null
function genderOf(x: Record<string, any>) {
  const s = [x.title, x.categoryName, ...(x.categories ?? [])].join(' ').toLowerCase()
  const g = /girl|women|ladies|female/.test(s), b = /\bboy|\bmen\b|gents|\bmale\b/.test(s)
  return (g && b) || (/co-?living/.test(s) && !g && !b) ? 'coed' : g ? 'girls' : b ? 'boys' : null
}
const short = (n?: string) => { const p = (n ?? '').split(/\s+/).filter(Boolean); return p.length ? p[0] + (p[1] ? ` ${p[1][0].toUpperCase()}.` : '') : 'Google user' }

async function resolveLink(u: string) {
  // maps.app.goo.gl short links -> full Google Maps link
  let url = u
  for (let i = 0; i < 4 && /goo\.gl|g\.co\//.test(url); i++) {
    const r = await fetch(url, { redirect: 'manual' })
    const next = r.headers.get('location'); if (!next) break
    url = new URL(next, url).toString()
  }
  return url
}

async function lookup(query: string) {
  if (!APIFY) throw new Error('APIFY_TOKEN is not set in Supabase Edge Function secrets.')
  const q = query.trim().slice(0, 300)
  const input: Record<string, unknown> = {
    language: 'en', maxImages: 6, maxReviews: 5, reviewsSort: 'newest', scrapePlaceDetailPage: true,
    skipClosedPlaces: false, includeWebResults: false, scrapeContacts: false, scrapeDirectories: false,
    scrapeImageAuthors: false, scrapeReviewsPersonalData: true, scrapeTableReservationProvider: false,
    scrapeOrderOnline: false, enableCompetitorAnalysis: false, maximumLeadsEnrichmentRecords: 0,
    scrapeSocialMediaProfiles: { facebooks: false, instagrams: false, tiktoks: false, twitters: false, youtubes: false },
  }
  if (/^https?:\/\//i.test(q)) input.startUrls = [{ url: await resolveLink(q) }]
  else Object.assign(input, { searchStringsArray: [q], locationQuery: 'Gurugram, Haryana, India', maxCrawledPlacesPerSearch: 5 })
  const r = await fetch(`${APIFY_BASE}/v2/acts/${ACTOR}/run-sync-get-dataset-items?token=${APIFY}&timeout=110&maxTotalChargeUsd=0.25&clean=true`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  if (r.status === 401) throw new Error('Apify rejected the APIFY_TOKEN. Copy it again from console.apify.com.')
  if (!r.ok) throw new Error(`Google Maps search failed (${r.status}). Try again in a minute.`)
  const items = await r.json() as Record<string, any>[]
  return items.filter(x => x.placeId && x.location?.lat).slice(0, 5).map(x => ({
    place_id: x.placeId, name: x.title, address: x.address ?? '', sector: sectorOf(x.address ?? ''),
    lat: x.location.lat, lng: x.location.lng, gender: genderOf(x), category: x.categoryName ?? '',
    photos: (x.imageUrls ?? (x.imageUrl ? [x.imageUrl] : [])).slice(0, 6),
    rating: x.totalScore ?? null, review_count: x.reviewsCount ?? null, maps_url: x.url ?? '',
    closed: !!x.permanentlyClosed,
    reviews: (x.reviews ?? []).filter((v: any) => v.text || v.stars).slice(0, 5).map((v: any) => ({
      author: short(v.name), rating: v.stars, body: (v.text ?? '').slice(0, 700), photos: [], posted: v.publishAt ?? '' })),
  }))
}

// copy up to 3 Google photos into storage (smaller size, ~80 KB each) and return the lasting links
async function cache(placeId: string, photos: string[]) {
  if (!SERVICE) throw new Error('No service key available to save photos.')
  const id = placeId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
  const out: string[] = []
  for (const [n, u] of photos.slice(0, 3).entries()) {
    try {
      if (!/^https:\/\/([a-z0-9-]+\.)*(googleusercontent\.com|googleapis\.com|ggpht\.com)\//.test(u)) continue
      const small = /googleusercontent|ggpht/.test(u) ? u.split('=')[0] + '=w800-h600-k-no' : u
      const img = await fetch(small)
      const type = img.headers.get('content-type') ?? ''
      if (!img.ok || !type.startsWith('image/')) continue
      const bytes = new Uint8Array(await img.arrayBuffer())
      if (bytes.length > 2_500_000) continue
      const path = `web/${id}-${n}.jpg`
      const up = await fetch(`${URL_}/storage/v1/object/photos/${path}`, {
        method: 'POST', body: bytes,
        headers: { ...serviceHeaders(), 'Content-Type': type.split(';')[0], 'x-upsert': 'true' } })
      if (up.ok) out.push(`${URL_}/storage/v1/object/public/photos/${path}`)
    } catch { /* one bad photo must not stop the rest */ }
  }
  return out
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin')
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, origin)
  let body: Record<string, any>
  try { body = await req.json() } catch { return json({ error: 'Bad request' }, 400, origin) }
  try {
    if (!(await allowed(req, body))) return json({ error: 'Team only. Sign in to admin again.' }, 401, origin)
    if (body.action === 'lookup') {
      if (typeof body.query !== 'string' || body.query.trim().length < 3) return json({ error: 'Type a PG name or paste a Google Maps link.' }, 400, origin)
      return json({ results: await lookup(body.query) }, 200, origin)
    }
    if (body.action === 'cache') {
      if (typeof body.place_id !== 'string' || !Array.isArray(body.photos)) return json({ error: 'Bad request' }, 400, origin)
      return json({ photos: await cache(body.place_id, body.photos) }, 200, origin)
    }
    return json({ error: 'Unknown action' }, 400, origin)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Something went wrong' }, 500, origin)
  }
})
