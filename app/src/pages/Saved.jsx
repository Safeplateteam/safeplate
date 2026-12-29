import React, { useMemo } from 'react'
import PGCard from '../components/PGCard.jsx'
import BottomNav from '../components/BottomNav.jsx'
import { IconHeart } from '../components/icons.jsx'
import { savedLocation } from '../lib/location.js'
import { km, useSaved } from '../lib/rank.js'
import { track } from '../lib/api.js'
import { go } from '../App.jsx'

export default function Saved({ pgs }) {
  const ids = useSaved()
  const loc = savedLocation()
  const list = useMemo(() => ids.map(id => (pgs || []).find(p => p.id === id)).filter(Boolean)
    .map(p => loc && p.lat ? { ...p, dist: km([loc.lat, loc.lng], [p.lat, p.lng]) } : p), [ids, pgs]) // eslint-disable-line
  const open = (pg) => { track('view_pg', pg.id, { from: 'saved' }); go('/pg/' + pg.id) }
  return (
    <div className="page tabpage">
      <header className="tp-head"><h1>Saved</h1><small>{list.length ? `${list.length} PG${list.length > 1 ? 's' : ''} on your shortlist` : 'Your shortlist'}</small></header>
      {!pgs && <div className="h-skel"><div><div className="skeleton sk-photo" /></div></div>}
      {pgs && list.length === 0 && (
        <div className="empty-state big">
          <span className="es-ic"><IconHeart size={34} /></span>
          <b>Nothing saved yet</b>
          <p>Tap the heart on any PG to shortlist it. Compare them here before you visit.</p>
          <button className="btn btn-primary" onClick={() => go('/')}>Explore PGs</button>
        </div>
      )}
      <main className="feed">{list.map(p => <PGCard key={p.id} pg={p} onOpen={open} saved />)}</main>
      <BottomNav at="saved" />
    </div>
  )
}
