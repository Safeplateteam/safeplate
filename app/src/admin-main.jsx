// SafePlate team admin: a separate site from the customer app. Customers' app contains none of this code.
import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import { loadPgs } from './lib/api.js'
import Admin from './pages/Admin.jsx'
import Poster from './pages/Poster.jsx'

function route() {
  const parts = window.location.hash.replace(/^#/, '').split('?')[0].split('/').filter(Boolean)
  return { name: parts[0] || 'admin', id: parts[1] }
}

function AdminApp() {
  const [r, setR] = useState(route())
  const [pgs, setPgs] = useState(null)
  const refresh = useCallback(async () => { try { setPgs(await loadPgs()) } catch { setPgs(p => p || []) } }, [])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => { const f = () => setR(route()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  return <div className="app">{r.name === 'poster' ? <Poster pgs={pgs} id={r.id} /> : <Admin pgs={pgs} refresh={refresh} />}</div>
}

let framed = false
try { framed = window.top !== window.self } catch { framed = true }
if (framed) document.body.textContent = 'Open SafePlate Admin directly.'
else createRoot(document.getElementById('root')).render(<AdminApp />)
