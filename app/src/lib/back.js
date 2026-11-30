// Back handling for sheets, the map card and the map view.
// Anything open on screen registers a close handler here; the most recent one closes first.
// On the website each open layer also gets its own browser-history entry, so the phone's
// back gesture / Chrome's back button closes it instead of leaving the site.
import { Capacitor } from '@capacitor/core'

const WEB = !Capacitor.isNativePlatform()
// Chrome skips (on back) pages that add history entries without a recent tap, which can make the back
// button jump out of the site. So we only add entries right after a tap.
export const tapped = () => !navigator.userActivation || navigator.userActivation.isActive
const stack = []
let seq = 0
let skip = 0
const dropping = new Set()

export function pushBack(fn) {
  const entry = { fn, id: ++seq }
  stack.push(entry)
  if (WEB && (tapped() || dropping.has(window.history.state?.spLayer))) {
    entry.inHistory = true
    const st = { d: window.history.state?.d || 0, spLayer: entry.id }
    // a layer that closed a moment ago still owns the current entry → take it over instead of stacking
    if (dropping.has(window.history.state?.spLayer)) window.history.replaceState(st, '', window.location.href)
    else window.history.pushState(st, '', window.location.href)
  }
  return () => {
    const i = stack.indexOf(entry)
    if (i < 0) return                       // already closed by the back button
    stack.splice(i, 1)
    // closed from the UI: drop its history entry too (unless the user already navigated on)
    if (!WEB || !entry.inHistory) return
    dropping.add(entry.id)
    queueMicrotask(() => {
      dropping.delete(entry.id)
      if (window.history.state?.spLayer === entry.id) { skip++; window.history.back() }
    })
  }
}

export function popBack() {
  const e = stack.pop()
  if (e) { e.fn(); return true }
  return false
}

// popstate caused by our own history.back() above → ignore it
export function consumeSkip() {
  if (skip > 0) { skip--; return true }
  return false
}
