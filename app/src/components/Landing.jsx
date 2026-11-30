import React, { useEffect, useState } from 'react'
import { PILLARS } from '../lib/constants.js'
import { track } from '../lib/api.js'
import { isNative, isInstalled, isIOS, canPrompt, onInstallChange, promptInstall } from '../lib/install.js'

// Shown every time the app opens (before sign-in, and again for signed-in users).
// The three buttons also record who the user is: city swapper, resident or PG owner.
export default function Landing({ pgs, user, onChoose }) {
  const total = pgs?.length
  const verified = pgs?.filter(p => p.verified).length || 0
  const sectors = pgs ? new Set(pgs.map(p => p.sector).filter(Boolean)).size : null
  return (
    <div className="landing">
      <div className="landing-hero">
        <img src="./icon.svg" alt="" />
        <h1>Check the PG<br />before you pay.</h1>
        <p>Moving to Gurgaon? See real ratings for food, hygiene, amenities and security from people who actually live there.</p>
        {total != null && (
          <div className="landing-stats">
            <div><b>{total}</b><span>PGs listed</span></div>
            <div><b>{sectors}</b><span>sectors</span></div>
            {verified > 0 ? <div><b>{verified}</b><span>verified</span></div> : <div><b>4</b><span>trust checks</span></div>}
          </div>
        )}
      </div>

      <div className="landing-card">
        <div className="pillars-row">
          {PILLARS.map(p => <div key={p.key}><span>{p.icon}</span><small>{p.label}</small></div>)}
        </div>
        <button className="btn btn-primary btn-block btn-lg" onClick={() => onChoose('city_swapper')}>🧳 Find a PG in Gurgaon</button>
        <button className="btn btn-outline btn-block" onClick={() => onChoose('resident')}>🏠 I live in a PG, rate it</button>
        <button className="btn btn-ghost btn-block" onClick={() => onChoose('owner')}>🏢 I own a PG, get verified</button>
        <InstallApp />
        <p className="landing-foot">{user ? `Signed in as ${user}` : 'Free · Sign in with just your email'}</p>
      </div>
    </div>
  )
}

// Website only: install SafePlate on the home screen (Android: Chrome install; iPhone: Share → Add to Home Screen)
function InstallApp() {
  const [, force] = useState(0)
  const [iosHelp, setIosHelp] = useState(false)
  useEffect(() => onInstallChange(() => force(n => n + 1)), [])
  if (isNative || isInstalled()) return null
  if (canPrompt()) return (
    <button className="install-btn" onClick={async () => { track('install_prompt'); if (await promptInstall()) track('install_done') }}>
      📲 <span><b>Install SafePlate app</b><small>Free · no download warning · opens like an app</small></span>
    </button>
  )
  if (isIOS()) return (
    <div className="install-btn" onClick={() => setIosHelp(v => !v)}>
      📲 <span><b>Add SafePlate to your iPhone</b>
        <small>{iosHelp ? 'In Safari tap Share (□↑), then "Add to Home Screen".' : 'Tap to see how (10 seconds)'}</small></span>
    </div>
  )
  return null
}
