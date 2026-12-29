import React, { useEffect, useState } from 'react'
import BottomNav from '../components/BottomNav.jsx'
import { Toast } from '../components/ui.jsx'
import { AreaSheet } from './Home.jsx'
import { IconBuilding, IconPen, IconPin, IconShield, IconHeart, IconLogout, IconChevron, IconDownload, IconInfo } from '../components/icons.jsx'
import { owner as ownerApi, track } from '../lib/api.js'
import { isNative, isInstalled, canPrompt, onInstallChange, promptInstall } from '../lib/install.js'
import { useSaved } from '../lib/rank.js'
import { showEmail } from '../lib/constants.js'
import { go } from '../App.jsx'

export default function Profile({ user, onSignOut, onWelcome }) {
  const [leads, setLeads] = useState(null)
  const [ask, setAsk] = useState(false)
  const [toast, setToast] = useState('')
  const [, force] = useState(0)
  const saved = useSaved()
  useEffect(() => { ownerApi.myLeads().then(setLeads).catch(() => setLeads([])) }, [])
  useEffect(() => onInstallChange(() => force(n => n + 1)), [])
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 3500) }
  const Item = ({ icon, title, sub, onClick, tone }) => (
    <button className={'pf-item' + (tone ? ' ' + tone : '')} onClick={onClick}>
      <span className="pf-ic">{icon}</span><span className="pf-txt"><b>{title}</b>{sub && <small>{sub}</small>}</span><IconChevron size={16} />
    </button>
  )
  return (
    <div className="page tabpage">
      <header className="tp-head"><h1>Profile</h1></header>
      <div className="pf-card">
        <div className="pf-avatar">{(user || '?')[0].toUpperCase()}</div>
        <div><small>Signed in as</small><b>{showEmail(user, user)}</b></div>
      </div>

      <div className="pf-group">
        <Item icon={<IconHeart size={20} />} title="Saved PGs" sub={saved.length ? `${saved.length} on your shortlist` : 'Your shortlist'} onClick={() => go('/saved')} />
        <Item icon={<IconPen size={20} />} title="Rate your PG" sub="Takes about a minute. Your name can stay hidden." onClick={() => { track('resident_cta', null, { from: 'profile' }); go('/review') }} />
        <Item icon={<IconPin size={20} />} title="Request an area" sub="Tell us where you're looking" onClick={() => setAsk(true)} />
      </div>

      <div className="pf-group">
        <Item icon={<IconBuilding size={20} />} title={leads?.length ? 'My PG' : 'Own a PG? Get verified'} sub={leads?.length ? 'Your request, rent & free beds' : 'Free. Verified PGs appear first.'}
          onClick={() => { track('owner_cta', null, { from: 'profile' }); go(leads?.length ? '/my-pg' : '/owner') }} />
        <Item icon={<IconShield size={20} />} title="What verification means" sub="What our team checks in person" onClick={() => go('/verification')} />
        {!isNative && !isInstalled() && canPrompt() && <Item icon={<IconDownload size={20} />} title="Install the app" sub="Adds SafePlate to your home screen"
          onClick={async () => { track('install_prompt'); if (await promptInstall()) track('install_done') }} />}
        <Item icon={<IconInfo size={20} />} title="About SafePlate" sub="Why we started, and how scores work" onClick={onWelcome} />
      </div>

      <div className="pf-group">
        <Item icon={<IconLogout size={20} />} title="Sign out" tone="danger" onClick={onSignOut} />
      </div>
      <div className="pf-foot">
        <div className="pf-love">Made with <span className="heart">❤️</span> in Gurgaon</div>
        <div>for everyone who's ever moved to a new city and just wanted a good room and a good meal.</div>
        <div className="pf-fine">Your phone number is never shown publicly.</div>
      </div>
      <AreaSheet open={ask} onClose={() => setAsk(false)} onDone={(m) => { setAsk(false); flash(m) }} />
      <Toast msg={toast} />
      <BottomNav at="me" />
    </div>
  )
}
