import React, { useEffect, useState } from 'react'
import { owner } from '../lib/api.js'
import { Tracker } from './Owner.jsx'
import { timeAgo } from '../components/ui.jsx'
import { go, goBack } from '../App.jsx'

// "My PG" for owners: progress of each verification request
export default function MyPG() {
  const [leads, setLeads] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { owner.myLeads().then(setLeads).catch(e => setErr(e.message)) }, [])
  return (
    <div className="page owner">
      <header className="top simple"><button className="icon-btn" onClick={() => goBack('/')}>‹</button><b>My PG</b><span /></header>
      <div className="pad">
        {err && <div className="notice error">{err}</div>}
        {!leads && !err && <div className="skeleton" style={{ height: 180 }} />}
        {leads && leads.length === 0 && (
          <div className="empty">You haven't registered a PG yet.
            <button className="btn btn-primary btn-block" onClick={() => go('/owner')}>Get your PG verified</button></div>
        )}
        {leads?.map(l => (
          <div key={l.id} className="mypg-card">
            <div className="row-between"><h3>{l.pg_name}</h3><small className="muted">{timeAgo(l.created_at)}</small></div>
            {l.visit_time && <p className="muted small">Preferred visit time: {l.visit_time}</p>}
            <Tracker status={l.status} />
            <div className="admin-actions">
              {!l.has_details && l.status !== 'verified' && <button className="btn btn-small btn-outline" onClick={() => go('/owner?lead=' + l.id)}>Add rent & photos</button>}
              {l.pg_id && l.pg_verified && <button className="btn btn-small btn-primary" onClick={() => go('/pg/' + l.pg_id)}>View your listing</button>}
            </div>
          </div>
        ))}
        {leads && leads.length > 0 && <button className="btn btn-ghost btn-block" onClick={() => { try { localStorage.removeItem('sp_owner_flow') } catch {} go('/owner') }}>＋ Register another PG</button>}
      </div>
    </div>
  )
}
