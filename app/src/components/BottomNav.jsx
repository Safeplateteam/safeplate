import React from 'react'
import { IconCompass, IconHeart, IconPen, IconUser } from './icons.jsx'
import { useSaved } from '../lib/rank.js'
import { track } from '../lib/api.js'
import { go } from '../App.jsx'

const TABS = [
  ['home', '/', 'Explore', IconCompass],
  ['saved', '/saved', 'Saved', IconHeart],
  ['rate', '/review', 'Rate your PG', IconPen],
  ['me', '/me', 'Profile', IconUser],
]

export default function BottomNav({ at }) {
  const saved = useSaved()
  return (
    <nav className="bnav">
      {TABS.map(([k, to, label, Icon]) => (
        <button key={k} className={at === k ? 'on' : ''} onClick={() => { if (at !== k) { track('tab', null, { k }); go(to) } else window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
          <span className="bnav-ic"><Icon size={23} sw={at === k ? 2.4 : 1.9} {...(k === 'saved' ? { on: at === k } : {})} />{k === 'saved' && saved.length > 0 && <i>{saved.length}</i>}</span>
          {label}
        </button>
      ))}
    </nav>
  )
}
