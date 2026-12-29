import React from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import './theme.css'
import App from './App.jsx'
import { setupInstall } from './lib/install.js'

setupInstall()

// never run inside another site's frame (stops "clickjacking": a fake page over our buttons)
let framed = false
try { framed = window.top !== window.self } catch { framed = true }
if (framed) {
  try { window.top.location.href = window.location.href } catch {}
  document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px">Open SafePlate directly at <a href="https://safeplateteam.github.io/safeplate/" target="_top">safeplateteam.github.io/safeplate</a></p>'
} else {
  createRoot(document.getElementById('root')).render(<App />)
}
