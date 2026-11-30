// "Install app" on the website: Chrome's own install (no APK download, no warning).
import { Capacitor } from '@capacitor/core'

let deferred = null
const subs = new Set()
const notify = () => subs.forEach(f => f())

export const isNative = Capacitor.isNativePlatform()
export const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)

export function setupInstall() {
  if (isNative) return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; notify() })
  window.addEventListener('appinstalled', () => { deferred = null; notify() })
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
  }
}
export const canPrompt = () => !!deferred
export function onInstallChange(f) { subs.add(f); return () => subs.delete(f) }
export async function promptInstall() {
  if (!deferred) return false
  deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null; notify()
  return outcome === 'accepted'
}
