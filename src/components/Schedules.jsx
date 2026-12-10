import { useEffect, useLayoutEffect, useState } from 'react'
import { usePlan, planWrite } from '../lib/plan'
import { scheduleWhen } from '../lib/planModel'
import { SCHEDULE_SECTIONS } from '../lib/nav'
import { FormModal, PageHead, Status, run } from './plan/Shared'
import Recurring from './Recurring'
import Renewables from './Renewables'

// Schedules tab: standing appointments, repeating tasks, and renewals on one
// page. The first section is the recurring rows that already live in the
// Calendar (calendar_items with weekly / yearly repeats). Editing here edits
// the same record the Calendar shows.

const STATUSES = ['active', 'paused', 'ended']
const CATS = ['family', 'medical', 'dental', 'school', 'vehicle', 'document', 'travel', 'home', 'admin']

const fields = () => [
  { key: 'title', label: 'Title' },
  { key: 'who', label: 'Who' },
  { key: 'recur', label: 'Repeats', type: 'select', options: [{ value: 'weekly', label: 'Weekly' }, { value: 'yearly', label: 'Yearly' }, { value: '', label: 'Monthly / custom (use the text below)' }] },
  { key: 'cadence_text', label: 'Custom cadence text', placeholder: 'e.g. first Monday of the month', hint: 'Only needed for monthly or custom schedules.' },
  { key: 'start_date', label: 'First date (sets the weekday for weekly ones)', type: 'date' },
  { key: 'start_time', label: 'Start time (Central)', type: 'time' },
  { key: 'end_time', label: 'End time (Central)', type: 'time' },
  { key: 'location', label: 'Location' },
  { key: 'category', label: 'Category', type: 'select', options: CATS },
  { key: 'status', label: 'Status', type: 'select', options: STATUSES },
  { key: 'note', label: 'Note' },
]

const form = (s) => ({ ...s, recur: s.recur || '', cadence_text: s.cadence_text || '', who: s.who || '', location: s.location || '', note: s.note || '', start_time: s.start_time || '', end_time: s.end_time || '' })

function Row({ s, onEdit, onStatus }) {
  return (
    <li className={`pl-sched ${s.status}`}>
      <div className="pl-sched-main">
        <b>{s.title}</b>
        <div className="pl-sched-when">{scheduleWhen(s)}</div>
        <div className="pl-sched-meta">
          {s.who && <span>{s.who}</span>}
          {s.location && <span>{s.location}</span>}
        </div>
      </div>
      <div className="pl-sched-side">
        <select className="pl-statsel" aria-label={`Status of ${s.title}`} value={s.status} onChange={(e) => onStatus(s, e.target.value)}>
          {STATUSES.map((x) => <option key={x}>{x}</option>)}
        </select>
        <button className="btn-s" onClick={() => onEdit(s)}>Edit</button>
      </div>
    </li>
  )
}

function hashSection() {
  const id = window.location.hash.replace(/^#/, '')
  return SCHEDULE_SECTIONS.some((s) => s.id === id) ? id : 'schedules'
}

function SchedulesSection() {
  const plan = usePlan()
  const [modal, setModal] = useState(null)
  const [err, setErr] = useState('')
  const go = (fn) => run(fn, plan.reload, setErr)
  const list = plan.data.schedules
  const standing = list.filter((s) => s.recur !== 'yearly')
  const yearly = list.filter((s) => s.recur === 'yearly')
  const save = async (v, id) => {
    if (!v.title.trim()) throw new Error('Give the schedule a title')
    if (!id && !v.start_date) throw new Error('Pick a first date')
    await planWrite('schedule_save', { ...v, ...(id ? { id } : {}) })
    await plan.reload()
  }

  return (
    <section className="pl-page pl-section" id="schedules" aria-labelledby="schedules-heading">
      <PageHead headingId="schedules-heading" title="Schedules" sub="Standing appointments and events that repeat. These are the recurring rows already on the Calendar.">
        <button className="btn-g" onClick={() => setModal({ kind: 'add' })}>+ Add schedule</button>
      </PageHead>
      {err && <div className="err">{err}</div>}
      <Status state={plan.status} error={plan.error} reload={plan.reload}>
        <section className="pl-card">
          <div className="pl-card-h"><h3>Weekly, monthly and custom</h3><span className="pbadge">{standing.length}</span></div>
          {standing.length ? <ul className="pl-list">{standing.map((s) => (
            <Row key={s.id} s={s} onEdit={(x) => setModal({ kind: 'edit', s: x })}
              onStatus={(x, st) => go(() => planWrite('schedule_status', { id: x.id, status: st }))} />))}</ul>
            : <p className="empty">No standing schedules yet.</p>}
        </section>
        <section className="pl-card">
          <div className="pl-card-h"><h3>Yearly dates</h3><span className="pbadge">{yearly.length}</span></div>
          <p className="pl-sub">Birthdays and anniversaries repeating each year.</p>
          {yearly.length ? <ul className="pl-list">{yearly.map((s) => (
            <Row key={s.id} s={s} onEdit={(x) => setModal({ kind: 'edit', s: x })}
              onStatus={(x, st) => go(() => planWrite('schedule_status', { id: x.id, status: st }))} />))}</ul>
            : <p className="empty">None.</p>}
        </section>
      </Status>
      {modal?.kind === 'add' && <FormModal title="New schedule" fields={fields()} initial={{ recur: 'weekly', category: 'family', status: 'active' }}
        onSubmit={(v) => save(v)} onClose={() => setModal(null)} />}
      {modal?.kind === 'edit' && <FormModal title="Edit schedule" fields={fields().filter((f) => f.key !== 'category')} initial={form(modal.s)}
        onSubmit={(v) => save(v, modal.s.id)} onClose={() => setModal(null)} />}
    </section>
  )
}

export default function Schedules() {
  const [active, setActive] = useState(hashSection)

  useEffect(() => {
    const sync = () => setActive(hashSection())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  useLayoutEffect(() => {
    const id = window.location.hash.replace(/^#/, '')
    if (!SCHEDULE_SECTIONS.some((s) => s.id === id)) return
    document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }, [])

  return (
    <div className="pl-combined">
      <nav className="pl-jump" aria-label="On this page">
        {SCHEDULE_SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={active === s.id ? 'on' : ''}
            aria-current={active === s.id ? 'location' : undefined}
            onClick={() => setActive(s.id)}>{s.label}</a>
        ))}
      </nav>
      <SchedulesSection />
      <Recurring />
      <Renewables />
    </div>
  )
}
