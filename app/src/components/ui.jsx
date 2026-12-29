import React, { useState, useEffect } from 'react'
import { pushBack } from '../lib/back.js'
import { scoreColor } from '../lib/constants.js'

export function VerifiedBadge({ small }) {
  return <span className={'badge badge-verified' + (small ? ' badge-sm' : '')}>✓ Verified by SafePlate</span>
}
export function UnverifiedBadge({ small }) {
  return <span className={'badge badge-muted' + (small ? ' badge-sm' : '')}>Not yet verified by SafePlate</span>
}

export function ScorePill({ value, label = 'Trust', big }) {
  const c = scoreColor(value)
  return (
    <span className={'score-pill' + (big ? ' score-pill-big' : '')} style={{ background: c }}>
      {value != null ? Number(value).toFixed(1) : '–'}
      <small>{label}</small>
    </span>
  )
}

export function Bar({ value, color }) {
  const pct = value ? (Number(value) / 5) * 100 : 0
  return (
    <div className="bar"><div className="bar-fill" style={{ width: pct + '%', background: color || scoreColor(value) }} /></div>
  )
}

export function StarsInput({ value, onChange }) {
  return (
    <div className="stars-input" role="radiogroup">
      {[1, 2, 3, 4, 5].map(n => (
        <button type="button" key={n} aria-label={n + ' stars'}
          className={'star' + (n <= value ? ' on' : '')} onClick={() => onChange(n)}>★</button>
      ))}
    </div>
  )
}
export function Stars({ value }) {
  const v = Math.round(Number(value) || 0)
  return <span className="stars">{'★★★★★'.slice(0, v)}<span className="stars-off">{'★★★★★'.slice(v)}</span></span>
}

export function Gallery({ photos, alt, height, rounded, max = 6, counter, cover, eager }) {
  const [i, setI] = useState(0)
  const [bad, setBad] = useState([])   // links that failed to load (old Google photo links expire)
  const [loaded, setLoaded] = useState({})
  const lasting = (u) => /supabase\.co\/storage|streetviewpixels/.test(u) ? 0 : 1
  const ok = (photos || []).filter(u => u && !bad.includes(u)).sort((a, b) => lasting(a) - lasting(b))
  const list = ok.slice(0, max)
  return (
    <div className={'gallery' + (rounded ? ' rounded' : '')} style={height ? { height } : undefined}>
      {list.length ? (
        <div className="gallery-track" onScroll={e => { const n = Math.round(e.target.scrollLeft / e.target.clientWidth); if (n !== i) setI(n) }}>
          {list.map((src, k) => (
            <img key={src} src={src} alt={alt} loading={eager && k === 0 ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"
              className={loaded[src] ? 'in' : ''} onLoad={() => setLoaded(l => ({ ...l, [src]: 1 }))}
              onError={() => setBad(b => (b.includes(src) ? b : [...b, src]))} />
          ))}
        </div>
      ) : <Cover {...(cover || { name: alt })} />}
      {list.length > 1 && (counter
        ? <div className="photo-counter">{i + 1} / {list.length}</div>
        : <div className="dots">{list.slice(0, 6).map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>)}
    </div>
  )
}

// Shown when a PG has no working photo: a calm illustrated cover, never a broken image
const COVERS = [['#1F5C46', '#E3F2EA'], ['#7A4B2A', '#F8EADF'], ['#30507A', '#E4ECF7'], ['#6B4E8C', '#EFE8F6'], ['#7C5A10', '#F7EFD9'], ['#2E6763', '#E0F1EF']]
export function Cover({ name = '', sector, small }) {
  const h = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  const [ink, bg] = COVERS[h % COVERS.length]
  return (
    <div className={'cover' + (small ? ' small' : '')} style={{ '--ink': ink, '--bg': bg }}>
      <svg viewBox="0 0 120 80" aria-hidden="true">
        <rect x="0" y="62" width="120" height="18" fill="var(--ink)" opacity=".08" />
        <path d="M22 62V34l16-12 16 12v28Z" fill="var(--ink)" opacity=".16" />
        <path d="M50 62V26l22-16 22 16v36Z" fill="var(--ink)" opacity=".28" />
        {[0, 1, 2].map(r => [0, 1].map(c => <rect key={r + '' + c} x={62 + c * 12} y={30 + r * 10} width="6" height="6" rx="1" fill="#fff" opacity=".85" />))}
        <rect x="68" y="52" width="8" height="10" rx="1" fill="#fff" opacity=".9" />
        <circle cx="100" cy="18" r="6" fill="var(--ink)" opacity=".18" />
      </svg>
      {!small && <span>{sector ? `Sector ${sector}` : 'Gurgaon'} · photos coming soon</span>}
    </div>
  )
}

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => (open ? pushBack(onClose) : undefined), [open]) // eslint-disable-line
  if (!open) return null
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  )
}

export function Toast({ msg }) { return msg ? <div className="toast">{msg}</div> : null }

export function timeAgo(d) {
  const s = (Date.now() - new Date(d)) / 1000
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago'
  if (s < 86400) return Math.round(s / 3600) + ' h ago'
  if (s < 86400 * 30) return Math.round(s / 86400) + ' days ago'
  return new Date(d).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
}
