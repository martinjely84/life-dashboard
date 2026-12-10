import { useState } from 'react'
import { usePlan, planWrite } from '../lib/plan'
import { today, renewalState, sortRenewables, daysLabel, fmtDate, RENEW_WINDOW_DAYS } from '../lib/planModel'
import { FormModal, PageHead, Status, run } from './plan/Shared'

// Renewables section of Schedules: things that expire. Passports and
// registrations come from the Calendar's expiry rows; subscriptions, course
// access and similar live in `renewables`. Soonest first; highlighted within
// 60 days or when overdue.

const STATUSES = [['ok', 'OK'], ['due_soon', 'Due soon'], ['renewing', 'Renewing'], ['renewed', 'Renewed'], ['lapsed', 'Lapsed']]
const CATS = ['document', 'registration', 'insurance', 'subscription', 'software', 'license', 'vehicle', 'other']
const label = (s) => STATUSES.find(([k]) => k === s)?.[1] || s

const fields = (calendar) => [
  ...(calendar ? [] : [
    { key: 'item', label: 'Item' },
    { key: 'category', label: 'Category', type: 'select', options: CATS },
    { key: 'who', label: 'Whose' },
  ]),
  { key: 'renew_on', label: 'Renewal / expiry date', type: 'date' },
  { key: 'approx', label: 'Date accuracy', type: 'checkbox', hint: 'Approximate (only the month is known)' },
  { key: 'cost_usd', label: 'Cost (USD), if known', type: 'number' },
  { key: 'status', label: 'Status', type: 'select', options: STATUSES.map(([value, l]) => ({ value, label: l })) },
  { key: 'note', label: 'Note' },
]
const form = (r) => ({ ...r, who: r.who || '', cost_usd: r.cost_usd ?? '', note: r.note || '', approx: !!r.approx })

function Row({ r, now, onEdit, onStatus }) {
  const st = renewalState(r, now)
  return (
    <li className={`pl-ren ${st.level}`}>
      <div className="pl-ren-date">
        <b>{fmtDate(r.renew_on)}</b>
        <span>{r.approx ? 'approx. · ' : ''}{r.status === 'renewed' ? 'renewed' : daysLabel(st.days)}</span>
      </div>
      <div className="pl-ren-main">
        <b>{r.item}</b>
        <div className="pl-sub">{[r.category, r.who, r.cost_usd != null ? `$${Number(r.cost_usd).toFixed(2)}` : null].filter(Boolean).join(' · ')}</div>
        {r.note && <div className="pl-note">{r.note}</div>}
      </div>
      <div className="pl-sched-side">
        <select className="pl-statsel" aria-label={`Status of ${r.item}`} value={r.status} onChange={(e) => onStatus(r, e.target.value)}>
          {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="btn-s" onClick={() => onEdit(r)}>Edit</button>
      </div>
    </li>
  )
}

export default function Renewables() {
  const plan = usePlan()
  const [modal, setModal] = useState(null)
  const [err, setErr] = useState('')
  const go = (fn) => run(fn, plan.reload, setErr)
  const now = today()
  const list = sortRenewables(plan.data.renewables)
  const attention = list.filter((r) => ['soon', 'overdue'].includes(renewalState(r, now).level)).length
  const save = async (v, base) => {
    if (!v.renew_on) throw new Error('Pick the renewal date')
    if (!base && !v.item?.trim()) throw new Error('Name the item')
    await planWrite('renewable_save', { ...v, approx: !!v.approx, origin: base?.origin || 'renewables', ...(base ? { id: base.id } : {}) })
    await plan.reload()
  }

  return (
    <section className="pl-page pl-section" id="renewables" aria-labelledby="renewables-heading">
      <PageHead headingId="renewables-heading" title="Renewables" sub={`Things that expire or need renewing, soonest first. Highlighted within ${RENEW_WINDOW_DAYS} days or when overdue.`}>
        {attention > 0 && <span className="pbadge warn">{attention} need attention</span>}
        <button className="btn-g" onClick={() => setModal({ kind: 'add' })}>+ Add renewable</button>
      </PageHead>
      {err && <div className="err">{err}</div>}
      <Status state={plan.status} error={plan.error} reload={plan.reload}>
        <section className="pl-card">
          {list.length ? <ul className="pl-list">{list.map((r) => (
            <Row key={`${r.origin}:${r.id}`} r={r} now={now} onEdit={(x) => setModal({ kind: 'edit', r: x })}
              onStatus={(x, s) => go(() => planWrite('renewable_status', { id: x.id, origin: x.origin, status: s }))} />))}</ul>
            : <p className="empty">Nothing to renew yet.</p>}
        </section>
        {plan.data.gaps.length > 0 && (
          <section className="pl-card">
            <div className="pl-card-h"><h3>Missing dates</h3><span className="pbadge">{plan.data.gaps.length}</span></div>
            <p className="pl-sub">Expiry or renewal dates nobody has recorded yet (from the Calendar's missing-information list). Licences, green cards and insurance appear here until a date is added.</p>
            <ul className="pl-gaps">{plan.data.gaps.map((g) => <li key={g.id}><b>{g.group_name}</b> · {g.field}</li>)}</ul>
          </section>
        )}
      </Status>
      {modal?.kind === 'add' && <FormModal title="New renewable" fields={fields(false)} initial={{ category: 'subscription', status: 'ok' }}
        onSubmit={(v) => save(v)} onClose={() => setModal(null)} />}
      {modal?.kind === 'edit' && <FormModal title={`Edit · ${modal.r.item}`} fields={fields(modal.r.origin === 'calendar')} initial={form(modal.r)}
        onSubmit={(v) => save(v, modal.r)} onClose={() => setModal(null)} />}
    </section>
  )
}
