import React from 'react'
import { CHECKLIST } from '../lib/constants.js'
import { VerifiedBadge } from '../components/ui.jsx'
import { go, goBack } from '../App.jsx'

// What "Verified by SafePlate" means. Public: linked from owner emails, the owner flow and the badge.
export default function Verification() {
  return (
    <div className="page owner verification">
      <header className="top simple"><button className="icon-btn" onClick={() => goBack('/')}>‹</button><b>What verification means</b><span /></header>
      <div className="pad">
        <div className="owner-hero">
          <VerifiedBadge />
          <h1>A badge you earn, not buy</h1>
          <p>"Verified by SafePlate" means our own team visited the PG, checked it in person, and confirmed who runs it.</p>
        </div>

        <h3>1. Who runs it</h3>
        <p>Before any PG is verified, the owner or manager shows us proof: an electricity bill, rent or lease agreement, or ID. This stops anyone from claiming a PG that isn't theirs.</p>

        <h3>2. What our team checks on the visit</h3>
        <ul className="checklist">{CHECKLIST.map(([k, l]) => <li key={k} className="ok">☑ {l}</li>)}</ul>
        <p className="muted small">The results are shown on the PG's page, including anything that didn't pass.</p>

        <h3>3. After the badge</h3>
        <ul className="plain-list">
          <li>We <b>re-check every 3 months</b>. If standards drop, or residents report serious problems we confirm, the badge is removed.</li>
          <li>Residents keep reviewing. Only people who prove they live there can review, and their reviews count in the score.</li>
          <li>Owners <b>cannot edit, hide or remove reviews</b>. They can post one public reply under each review.</li>
          <li>Owners can update rent, free beds and photos. Every change is recorded.</li>
        </ul>

        <h3>4. Cost</h3>
        <p><b>Free during our pilot.</b> If we ever introduce a paid plan, we'll tell owners at least 30 days before, and you can stop at any time. Paying never buys a higher score, a better review, or the removal of a review.</p>

        <h3>5. Privacy</h3>
        <p>Owner phone numbers and emails are only seen by the SafePlate team. Residents can review anonymously.</p>

        <div className="admin-actions" style={{ marginTop: 18 }}>
          <button className="btn btn-primary btn-block" onClick={() => go('/owner')}>Get your PG verified</button>
          <button className="btn btn-ghost btn-block" onClick={() => go('/')}>Find a PG</button>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>Questions? Email safeplateindia.team@gmail.com</p>
      </div>
    </div>
  )
}
