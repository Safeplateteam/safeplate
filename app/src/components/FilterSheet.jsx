import React, { useEffect, useState } from 'react'
import { Sheet } from './ui.jsx'

// Filters behind one icon. Big tappable tiles, few words.
export const DEFAULT_FILTERS = { sort: 'rec', who: [], trust: [], min: 0, km: 0, amen: [], budget: false, meals: false }
export const countFilters = (f) => f.who.length + f.trust.length + f.amen.length + (f.min ? 1 : 0) + (f.km ? 1 : 0) + (f.budget ? 1 : 0) + (f.meals ? 1 : 0)

const WHO = [['boys', '👦', 'Boys'], ['girls', '👧', 'Girls'], ['coed', '👫', 'Co-ed']]
const TRUST = [['verified', '✅', 'Verified by team'], ['rated', '⭐', 'Rated by residents']]
const MIN = [[0, 'Any'], [3, '3+'], [4, '4+'], [4.5, '4.5+']]
const KM = [[0, 'Any'], [1, '1 km'], [3, '3 km'], [5, '5 km'], [8, '8 km']]
const SORT = [['rec', '✨', 'Best match'], ['near', '📍', 'Nearest'], ['best', '🏆', 'Best rated'], ['reviews', '💬', 'Most reviews']]
const AMEN = [['wifi', '📶', 'Wi-Fi'], ['ac', '❄️', 'AC'], ['washing_machine', '🧺', 'Laundry'], ['power_backup', '🔋', 'Power backup'],
  ['cctv', '📹', 'CCTV'], ['guard', '💂', 'Guard'], ['ro_water', '💧', 'RO water'], ['housekeeping', '🧹', 'Cleaning']]

export default function FilterSheet({ open, value, onClose, onApply, count, hasLocation }) {
  const [f, setF] = useState(value)
  useEffect(() => { if (open) setF(value) }, [open]) // eslint-disable-line
  const tog = (k, v) => setF(x => ({ ...x, [k]: x[k].includes(v) ? x[k].filter(y => y !== v) : [...x[k], v] }))
  const n = count(f)
  return (
    <Sheet open={open} onClose={onClose} title="Filters">
      <div className="fs">
        <h4>Sort by</h4>
        <div className="fs-grid">{SORT.map(([k, e, l]) => (
          <button key={k} className={'fs-tile' + (f.sort === k ? ' on' : '')} disabled={k === 'near' && !hasLocation} onClick={() => setF({ ...f, sort: k })}><span>{e}</span>{l}</button>))}
        </div>
        <h4>PG for</h4>
        <div className="fs-row">{WHO.map(([k, e, l]) => (
          <button key={k} className={'fs-tile' + (f.who.includes(k) ? ' on' : '')} onClick={() => tog('who', k)}><span>{e}</span>{l}</button>))}
        </div>
        <h4>Trust</h4>
        <div className="fs-row">{TRUST.map(([k, e, l]) => (
          <button key={k} className={'fs-tile wide' + (f.trust.includes(k) ? ' on' : '')} onClick={() => tog('trust', k)}><span>{e}</span>{l}</button>))}
        </div>
        <h4>Minimum score</h4>
        <div className="fs-pills">{MIN.map(([v, l]) => <button key={v} className={f.min === v ? 'on' : ''} onClick={() => setF({ ...f, min: v })}>{v ? '★ ' : ''}{l}</button>)}</div>
        {hasLocation && <>
          <h4>Distance</h4>
          <div className="fs-pills">{KM.map(([v, l]) => <button key={v} className={f.km === v ? 'on' : ''} onClick={() => setF({ ...f, km: v })}>{v ? 'Within ' : ''}{l}</button>)}</div>
        </>}
        <h4>Must have</h4>
        <div className="fs-grid">
          {AMEN.map(([k, e, l]) => <button key={k} className={'fs-tile sm' + (f.amen.includes(k) ? ' on' : '')} onClick={() => tog('amen', k)}><span>{e}</span>{l}</button>)}
          <button className={'fs-tile sm' + (f.meals ? ' on' : '')} onClick={() => setF({ ...f, meals: !f.meals })}><span>🍛</span>Meals</button>
          <button className={'fs-tile sm' + (f.budget ? ' on' : '')} onClick={() => setF({ ...f, budget: !f.budget })}><span>💰</span>Under ₹12k</button>
        </div>
        <small className="muted">Facilities and rent are known for verified and owner-listed PGs.</small>
      </div>
      <div className="fs-foot">
        <button className="btn btn-ghost" onClick={() => setF({ ...DEFAULT_FILTERS, sort: f.sort })}>Clear{n ? ` (${n})` : ''}</button>
        <button className="btn btn-primary" onClick={() => onApply(f)}>Show PGs</button>
      </div>
    </Sheet>
  )
}
