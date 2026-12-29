import React from 'react'
import { Gallery, VerifiedBadge, ScorePill, Bar, Stars } from './ui.jsx'
import { PILLARS, GENDER_LABEL, rentText, scoreColor, vacancyText } from '../lib/constants.js'

export default function PGCard({ pg, onOpen, compact }) {
  const s = pg.score || {}
  const rent = rentText(pg)
  return (
    <article className={'card' + (compact ? ' card-compact' : '')} onClick={() => onOpen(pg)}>
      <div className="card-media">
        <Gallery photos={pg.photos} alt={pg.name} height={compact ? 120 : 200} max={compact ? 1 : 5} />
        {pg.verified && <div className="card-badge"><VerifiedBadge small /></div>}
        {pg.verified && s.trust_score != null && <div className="card-score"><ScorePill value={s.trust_score} /></div>}
      </div>
      <div className="card-body">
        <div className="card-title-row">
          <h3 className="card-title">{pg.name}</h3>
          {!pg.verified && s.review_count > 0 && s.trust_score != null && (
            <span className="web-rating resident-rating">★ {Number(s.trust_score).toFixed(1)}<small> ({s.review_count})</small></span>
          )}
          {!pg.verified && !(s.review_count > 0) && pg.web_rating != null && (
            <span className="web-rating">★ {Number(pg.web_rating).toFixed(1)}{pg.web_review_count ? <small> ({pg.web_review_count})</small> : null}</span>
          )}
        </div>
        <div className="card-meta">
          {pg.dist != null && <b className="dist">📍 {pg.dist < 1 ? `${Math.round(pg.dist * 1000)} m` : `${pg.dist.toFixed(1)} km`}</b>}
          {[pg.sector && `Sector ${pg.sector}`, GENDER_LABEL[pg.gender], rent].filter(Boolean).join(' · ') || (pg.dist == null ? pg.address : '')}
        </div>
        {vacancyText(pg) && <div className={'vacancy-chip' + (pg.beds_free === 0 ? ' full' : '')}>🛏️ {vacancyText(pg)}</div>}
        {(pg.verified || s.review_count > 0) && (
          <div className="pillar-dots">
            {PILLARS.map(p => {
              const v = s[p.key] ?? pg['audit_' + p.key]
              return <span key={p.key} title={p.label} style={{ '--c': scoreColor(v) }}>{p.icon}<i>{v != null ? Number(v).toFixed(1) : '–'}</i></span>
            })}
          </div>
        )}
        {pg.verified
          ? <div className="card-foot ok">✅ Verified · {s.review_count ? `${s.review_count} resident review${s.review_count > 1 ? 's' : ''}` : 'audited by team'}</div>
          : <div className="card-foot muted">{s.review_count > 0 ? `💬 ${s.review_count} resident review${s.review_count > 1 ? 's' : ''}` : pg.source === 'resident' ? '🏠 Added by a resident' : '🌐 Web rating'} · <span className="link">not verified yet</span></div>}
      </div>
    </article>
  )
}

export { Stars }
