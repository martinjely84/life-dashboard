import { useState } from 'react'
import { usePlan, planWrite } from '../lib/plan'
import { today, dueLevel, recurringCadence, daysLabel, fmtDate, CADENCE_LABEL } from '../lib/planModel'
import { FormModal, PageHead, Status, run } from './plan/Shared'

// Recurring section of Schedules: tasks that repeat on a cadence. "Mark done"
// stamps last done and rolls next due forward. Routine rows mirror the box
// routines by name; the routine itself still runs from its own schedule.

const STATUSES = ['active', 'paused', 'ended']
const fields = () => [
  { key: 'title', label: 'Task' },
  { key: 'cadence', label: 'Cadence', type: 'select', options: Object.entries(CADENCE_LABEL).map(([value, label]) => ({ value, label })) },
  { key: 'every_days', label: 'Every N days (custom only)', type: 'number' },
  { key: 'cadence_text', label: 'Cadence note', placeholder: 'e.g. every Sunday' },
  { key: 'owner', label: 'Owner', hint: 'Martin or a bot name.' },
  { key: 'last_done', label: 'Last done', type: 'date' },
  { key: 'next_due', label: 'Next due', type: 'date' },
  { key: 'status', label: 'Status', type: 'select', options: STATUSES },
  { key: 'note', label: 'Note' },
]
const form = (t) => ({ ...t, every_days: t.every_days ?? '', cadence_text: t.cadence_text || '', last_done: t.last_done || '', next_due: t.next_due || '', note: t.note || '' })

function Row({ t, now, onDone, onEdit, onStatus }) {
  const d = dueLevel(t.next_due, now)
  return (
    <tr className={t.status !== 'active' ? 'off' : ''}>
      <td className="pl-t-main"><b>{t.title}</b><div className="pl-sub">{recurringCadence(t)}</div></td>
      <td data-l="Owner">{t.owner}</td>
      <td data-l="Last done">{t.last_done ? fmtDate(t.last_done) : '–'}</td>
      <td data-l="Next due" className={`due ${d.level}`}>{t.next_due ? <>{fmtDate(t.next_due)}<div className="pl-sub">{daysLabel(d.days)}</div></> : '–'}</td>
      <td data-l="Status">
        <select className="pl-statsel" aria-label={`Status of ${t.title}`} value={t.status} onChange={(e) => onStatus(t, e.target.value)}>
          {STATUSES.map((x) => <option key={x}>{x}</option>)}
        </select>
      </td>
      <td className="pl-t-act">
        <button className="btn-g" disabled={t.status !== 'active'} onClick={() => onDone(t)}>Mark done</button>
        <button className="btn-s" onClick={() => onEdit(t)}>Edit</button>
      </td>
    </tr>
  )
}

export default function Recurring() {
  const plan = usePlan()
  const [modal, setModal] = useState(null)
  const [err, setErr] = useState('')
  const go = (fn) => run(fn, plan.reload, setErr)
  const now = today()
  const list = [...plan.data.recurring].sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)
    || (a.next_due || '9999').localeCompare(b.next_due || '9999') || a.sort_order - b.sort_order)
  const save = async (v, id) => {
    if (!v.title.trim()) throw new Error('Give the task a title')
    await planWrite('recurring_save', { ...v, ...(id ? { id } : {}) })
    await plan.reload()
  }
  const doneBtn = (t) => go(() => planWrite('recurring_done', { id: t.id }))

  return (
    <section className="pl-page pl-section" id="recurring" aria-labelledby="recurring-heading">
      <PageHead headingId="recurring-heading" title="Recurring" sub="Tasks that repeat on a cadence. Mark one done and its next due date rolls forward.">
        <button className="btn-g" onClick={() => setModal({ kind: 'add' })}>+ Add recurring task</button>
      </PageHead>
      {err && <div className="err">{err}</div>}
      <Status state={plan.status} error={plan.error} reload={plan.reload}>
        <section className="pl-card pl-table-card">
          {list.length ? (
            <table className="pl-table">
              <thead><tr><th>Task</th><th>Owner</th><th>Last done</th><th>Next due</th><th>Status</th><th /></tr></thead>
              <tbody>{list.map((t) => (
                <Row key={t.id} t={t} now={now} onDone={doneBtn} onEdit={(x) => setModal({ kind: 'edit', t: x })}
                  onStatus={(x, st) => go(() => planWrite('recurring_status', { id: x.id, status: st }))} />))}</tbody>
            </table>
          ) : <p className="empty">Nothing recurring yet.</p>}
        </section>
      </Status>
      {modal?.kind === 'add' && <FormModal title="New recurring task" fields={fields()} initial={{ cadence: 'weekly', owner: 'Martin', status: 'active' }}
        onSubmit={(v) => save(v)} onClose={() => setModal(null)} />}
      {modal?.kind === 'edit' && <FormModal title="Edit recurring task" fields={fields()} initial={form(modal.t)}
        onSubmit={(v) => save(v, modal.t.id)} onClose={() => setModal(null)} />}
    </section>
  )
}
