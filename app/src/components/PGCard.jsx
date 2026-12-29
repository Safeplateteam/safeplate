import React, { useState } from 'react'
import { Gallery, Stars } from './ui.jsx'
import { PILLARS, GENDER_LABEL, rentText, scoreColor, vacancyText } from '../lib/constants.js'
import { distText, reviews, toggleSaved } from '../lib/rank.js'
import { IconHeart, IconStar, IconShield } from './icons.jsx'

// Save button on a photo (heart). Kept on this phone.
export function SaveButton({ id, saved, light }) {
  const [pop, setPop] = useState(false)
  return (
    <button className={'save-btn' + (saved ? ' on' : '') + (pop ? ' pop' : '') + (light ? ' light' : '')} aria-label={saved ? 'Remove from saved' : 'Save'}
      onClick={(e) => { e.stopPropagation(); const now = toggleSaved(id); if (now) { setPop(true); setTimeout(() => setPop(false), 400) } }}>
      <IconHeart on={saved} size={20} />
    </button>
  )
}

// what kind of trust this PG has: kept visually separate, never merged
export function TrustTag({ pg, onPhoto }) {
  const s = pg.score || {}
  if (pg.verified) return <span className={'tt tt-verified' + (onPhoto ? ' on-photo' : '')}><IconShield size={13} sw={2.4} /> Verified</span>
  if (reviews(pg) > 0) return <span className={'tt tt-resident' + (onPhoto ? ' on-photo' : '')}>Rated by {s.review_count} resident{s.review_count > 1 ? 's' : ''}</span>
  return null
}

function RatingBit({ pg }) {
  const s = pg.score || {}
  if ((pg.verified || reviews(pg) > 0) && s.trust_score != null)
    return <span className="rb rb-trust" style={{ '--c': scoreColor(s.trust_score) }}>{Number(s.trust_score).toFixed(1)}<small>/5</small></span>
  if (pg.web_rating != null)
    return <span className="rb"><IconStar size={13} /> {Number(pg.web_rating).toFixed(1)}{pg.web_review_count ? <small> ({pg.web_review_count})</small> : null}</span>
  return null
}

export default function PGCard({ pg, onOpen, variant = 'feed', saved }) {
  const s = pg.score || {}
  const rent = rentText(pg)
  const where = [pg.sector ? `Sector ${pg.sector}` : (pg.address || '').split(',').slice(-3, -2)[0]?.trim(), pg.dist != null && `${distText(pg.dist)} away`].filter(Boolean).join(' · ')
  const genderOnPhoto = !pg.verified && !reviews(pg) && GENDER_LABEL[pg.gender]
  const tags = [!genderOnPhoto && GENDER_LABEL[pg.gender], pg.meals && !/^no meals?$/i.test(pg.meals) && 'Meals', vacancyText(pg)].filter(Boolean)
  const hasPillars = pg.verified || reviews(pg) > 0
  const cover = { name: pg.name, sector: pg.sector, small: variant !== 'feed' }

  if (variant === 'row') return (
    <article className="pgc pgc-row" onClick={() => onOpen(pg)}>
      <div className="pgc-media"><Gallery photos={pg.photos} alt={pg.name} max={1} cover={cover} /></div>
      <div className="pgc-body">
        <div className="pgc-title"><h3>{pg.name}</h3></div>
        <div className="pgc-where">{where}</div>
        <div className="pgc-line"><RatingBit pg={pg} />{rent && <b className="rent">{rent}</b>}</div>
        <TrustTag pg={pg} />
      </div>
    </article>
  )

  return (
    <article className={'pgc pgc-' + variant} onClick={() => onOpen(pg)}>
      <div className="pgc-media">
        <Gallery photos={pg.photos} alt={pg.name} max={variant === 'mini' ? 1 : 5} cover={cover} />
        <div className="pgc-over-l"><TrustTag pg={pg} onPhoto />{genderOnPhoto && <span className="tt on-photo plain">{genderOnPhoto}</span>}</div>
        <SaveButton id={pg.id} saved={saved} />
      </div>
      <div className="pgc-body">
        <div className="pgc-title"><h3>{pg.name}</h3><RatingBit pg={pg} /></div>
        <div className="pgc-where">{where || 'Gurgaon'}</div>
        {variant === 'feed' && (rent || tags.length > 0) && (
          <div className="pgc-tags">
            {rent && <b className="rent">{rent}</b>}
            {tags.map(t => <span key={t}>{t}</span>)}
          </div>
        )}
        {variant === 'mini' && rent && <div className="pgc-where"><b className="rent">{rent}</b></div>}
        {variant === 'feed' && hasPillars && (
          <div className="pgc-pillars">
            {PILLARS.map(p => {
              const v = s[p.key] ?? pg['audit_' + p.key]
              return <span key={p.key} style={{ '--c': scoreColor(v) }}><i>{p.icon}</i>{p.label}<b>{v != null ? Number(v).toFixed(1) : '–'}</b></span>
            })}
          </div>
        )}
        {variant === 'feed' && !hasPillars && pg.web_rating != null && (
          <div className="pgc-note">Public web rating · not checked by SafePlate yet</div>
        )}
      </div>
    </article>
  )
}

export { Stars }
