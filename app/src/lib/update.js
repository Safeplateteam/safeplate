// Android app: tell the user when a new APK is out (only needed for app-level changes such as
// permissions or the icon — everything else updates live because the app opens the website).
import { Capacitor } from '@capacitor/core'
import { App as NativeApp } from '@capacitor/app'

export const APK_URL = 'https://github.com/Safeplateteam/safeplate/releases/download/apk-latest/SafePlate.apk'
const RELEASE_API = 'https://api.github.com/repos/Safeplateteam/safeplate/releases/tags/apk-latest'

export async function checkApkUpdate() {
  if (!Capacitor.isNativePlatform()) return null
  try {
    const mine = Number((await NativeApp.getInfo()).build) || 0
    const rel = await (await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })).json()
    const latest = Number(((rel.body || '').match(/Build number:\s*(\d+)/) || [])[1]) || 0
    if (!latest || latest <= mine) return null
    try { if (localStorage.getItem('sp_skip_build') === String(latest)) return null } catch {}
    return latest
  } catch { return null }
}
export function skipBuild(n) { try { localStorage.setItem('sp_skip_build', String(n)) } catch {} }
