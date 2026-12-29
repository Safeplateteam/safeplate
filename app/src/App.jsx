import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as NativeApp } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { loadPgs, track, currentUser, signOutEmail } from './lib/api.js'
import { popBack, consumeSkip, tapped } from './lib/back.js'
import { checkApkUpdate, skipBuild, APK_URL } from './lib/update.js'
import Login from './components/Login.jsx'
import Landing from './components/Landing.jsx'
import Home from './pages/Home.jsx'
import PGDetail from './pages/PGDetail.jsx'
import ReviewGame from './components/ReviewGame.jsx'
import ReviewForm from './pages/ReviewForm.jsx'
import Owner from './pages/Owner.jsx'
import MyPG from './pages/MyPG.jsx'
import Verification from './pages/Verification.jsx'
import Saved from './pages/Saved.jsx'
import Profile from './pages/Profile.jsx'
import Directions from './pages/Directions.jsx'

// tiny hash router: #/  #/pg/:id  #/review/:id?code=  #/admin  #/poster/:id
function parse() {
  const h = window.location.hash.replace(/^#/, '') || '/'
  const [path, qs] = h.split('?')
  const parts = path.split('/').filter(Boolean)
  return { name: parts[0] || 'home', id: parts[1], query: Object.fromEntries(new URLSearchParams(qs || '')) }
}
// Every screen change is a real history entry with a depth counter (state.d), so the
// browser / phone back button walks back through the app's screens.
const notify = () => window.dispatchEvent(new HashChangeEvent('hashchange'))
// hash of each screen by depth, so go() can tell if the target is the screen right behind us
const trail = (() => { try { return JSON.parse(sessionStorage.getItem('sp_trail') || '[]') } catch { return [] } })()
function remember(cut) {
  const d = window.history.state?.d || 0
  trail[d] = window.location.hash || '#/'
  if (cut) trail.length = d + 1
  try { sessionStorage.setItem('sp_trail', JSON.stringify(trail)) } catch {}
}
export const go = (to, opts = {}) => {
  if (window.location.hash === '#' + to) return
  const d = window.history.state?.d || 0
  if (d > 0 && trail[d - 1] === '#' + to) { window.history.back(); return }   // A → B → A becomes "back"
  if (opts.replace || !tapped()) window.history.replaceState({ d }, '', '#' + to)
  else window.history.pushState({ d: d + 1 }, '', '#' + to)
  remember(true)
  notify()
}
// in-app "‹" buttons: go back a screen if we came from inside the app, else to the fallback
export const goBack = (fallback = '/') => {
  if ((window.history.state?.d || 0) > 0) window.history.back()
  else { window.history.replaceState({ d: 0 }, '', '#' + fallback); remember(true); notify() }
}
// put the landing screen underneath the current screen in history, so back reaches it
function stackOnLanding(hash) {
  window.history.replaceState({ spLanding: true, d: 0 }, '', '#/')
  remember(true)
  window.history.pushState({ d: 1 }, '', hash)
  remember(true)
}

// Resume where the user was if the app is reopened within this window
// (e.g. Android closed it while they were copying the email code).
const RESUME_MS = 15 * 60 * 1000
function saveSpot(hash) { try { localStorage.setItem('sp_spot', JSON.stringify({ hash, at: Date.now() })) } catch {} }
function recentSpot() {
  try {
    const s = JSON.parse(localStorage.getItem('sp_spot') || 'null')
    return s && Date.now() - s.at < RESUME_MS ? s.hash : null
  } catch { return null }
}

export default function App() {
  // On a fresh start: QR-poster links and recent sessions skip the landing screen
  const [entered, setEntered] = useState(() => {
    const st = window.history.state || {}
    if (st.spLanding) return false             // page reloaded on the landing entry
    if (st.d != null) return true              // page reloaded inside the app
    // (no history entries are added at page load: Chrome would then skip the whole site on back)
    // shared links (review QR, owner sign-up, My PG, a PG page) open that page, not the welcome screen
    if (['review', 'owner', 'my-pg', 'pg', 'verification', 'directions', 'saved', 'me'].includes(parse().name)) { window.history.replaceState({ d: 0 }, '', window.location.hash); return true }
    const spot = recentSpot()
    if (spot && (!window.location.hash || window.location.hash === '#/')) {
      window.history.replaceState({ d: 0 }, '', spot && spot !== '#' ? spot : '#/')
      return true
    }
    return false
  })
  const [route, setRoute] = useState(parse())
  const [pgs, setPgs] = useState(null)
  const [err, setErr] = useState(null)
  const [user, setUser] = useState(undefined) // undefined = checking, null = signed out
  useEffect(() => { currentUser().then(setUser) }, [])
  const [apkUpdate, setApkUpdate] = useState(null) // newer Android app build, if any
  useEffect(() => { const t = setTimeout(() => checkApkUpdate().then(setApkUpdate), 2500); return () => clearTimeout(t) }, [])

  const choose = (persona) => {
    try { localStorage.setItem('sp_persona', persona) } catch {}
    track('persona', null, { persona })
    setEntered(true)
    stackOnLanding('#' + (persona === 'resident' ? '/review' : persona === 'owner' ? '/owner' : '/'))
    setRoute(parse()); window.scrollTo(0, 0)
  }

  const refresh = useCallback(() => loadPgs().then(setPgs).catch(e => setErr(e.message)), [])

  useEffect(() => {
    const on = () => { remember(false); setRoute(parse()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    // back / forward: close an open sheet first, skip stale sheet entries, show landing when reached
    const onPop = (e) => {
      if (consumeSkip()) return
      if (popBack()) return
      const st = e.state || {}
      if (st.spLayer) { window.history.back(); return }
      setEntered(!st.spLanding)
      setRoute(parse())
    }
    window.addEventListener('popstate', onPop)
    refresh()
    track('app_open', null, { ua: navigator.userAgent.slice(0, 80), native: Capacitor.isNativePlatform() })
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('popstate', onPop) }
  }, [refresh])

  // remember the current screen (not admin pages)
  useEffect(() => {
    if (entered && !['admin', 'poster'].includes(route.name)) saveSpot(window.location.hash || '#/')
  }, [route, entered])

  // keep the app below Android's status bar, with dark icons on our light background
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {})
    StatusBar.setStyle({ style: Style.Light }).catch(() => {})
    StatusBar.setBackgroundColor({ color: '#FBFAF7' }).catch(() => {})
  }, [])

  // Android hardware back button
  const state = useRef({})
  state.current = { entered, route }
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const h = NativeApp.addListener('backButton', () => {
      const { entered, route } = state.current
      if (popBack()) return                                   // close an open sheet / card first
      if (!entered) { saveSpot('#/'); NativeApp.exitApp(); return } // landing → leave the app
      if (route.name !== 'home') {                            // any inner screen → previous screen
        goBack('/')
        return
      }
      setEntered(false)                                       // PG list → landing screen
    })
    return () => { h.then(x => x.remove()) }
  }, [])

  const banner = apkUpdate && (
    <div className="update-bar">
      <span>🎉 <b>New SafePlate update</b><small>Install it over this app, nothing is lost</small></span>
      <a className="btn btn-small btn-primary" href={APK_URL} onClick={() => track('apk_update_click', null, { build: apkUpdate })}>Update</a>
      <button className="icon-btn" aria-label="Later" onClick={() => { skipBuild(apkUpdate); setApkUpdate(null) }}>✕</button>
    </div>
  )
  return <>{banner}{screen()}</>

  function screen() {
    // the team admin is a separate site; old #/admin and #/poster links move there
    if (route.name === 'admin' || route.name === 'poster') {
      window.location.replace('./admin/#/' + (route.name === 'poster' ? 'poster/' + (route.id || '') : ''))
      return null
    }
    // demo of the game-style review (nothing saved): #/try-review
    if (route.name === 'try-review') {
      const demoPg = (route.query.pg && pgs?.find(p => p.id === route.query.pg)) || pgs?.find(p => p.sector === '30') || { name: 'Your PG', sector: '30' }
      return <ReviewGame key={demoPg.id || 'demo'} pg={demoPg} pgs={pgs} demo onBack={() => goBack('/')} />
    }
    if (route.name === 'verification') return <Verification />   // public: linked from emails and the badge
    if (user === undefined) return <div className="page center"><img src="./icon.svg" alt="" style={{ width: 64, opacity: .8 }} /></div>
    if (!entered) return <Landing pgs={pgs} user={user} onChoose={choose} />
    if (!user) return <Login onDone={setUser} />

    const pg = route.id && pgs ? pgs.find(p => p.id === route.id) : null
    if (route.name === 'directions') return pg ? <Directions pg={pg} /> : <div className="page center"><div className="skeleton" style={{ width: 200, height: 20 }} /></div>
    if (route.name === 'pg') return <PGDetail pg={pg} loading={!pgs} onChange={refresh} />
    if (route.name === 'owner') return <Owner pgs={pgs} query={route.query} onRefresh={refresh} />
    if (route.name === 'my-pg') return <MyPG />
    if (route.name === 'review') return <ReviewForm pg={pg} pgs={pgs} code={route.query.code} onDone={refresh} />
    if (route.name === 'saved') return <Saved pgs={pgs} />
    if (route.name === 'me') return <Profile user={user} onWelcome={() => setEntered(false)} onSignOut={async () => { await signOutEmail(); setUser(null); setEntered(false) }} />
    return <Home pgs={pgs} err={err} user={user} />
  }
}
