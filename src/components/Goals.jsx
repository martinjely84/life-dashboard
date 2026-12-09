import { useMemo, useState } from 'react'
import { useStore, domainsSorted, isPersonFolder } from '../lib/store'
import { usePlan, planWrite } from '../lib/plan'
import { goalProgress, fmtValue, parseValue, fmtDate } from '../lib/planModel'
import { FormModal, PageHead, Status, run } from './plan/Shared'

// Goals tab: measurable yearly goals, grouped by the dashboard's own life
// areas (the `domains` table, read live; nothing is hard-coded here).

const STATUS_LABEL = { draft: 'Draft – Martin to confirm', confirmed: 'Confirmed', done: 'Done', dropped: 'Dropped' }

function goalFields() {
  return [
    { key: 'title', label: 'Goal', placeholder: 'e.g. Run 10 miles in under 26:00' },
    { key: 'target_value', label: 'Target', hint: 'A number, or mm:ss for a time.' },
    { key: 'unit', label: 'Unit', placeholder: 'e.g. fasts, lessons, mm:ss, $', hint: 'Use mm:ss for times.' },
    { key: 'start_value', label: 'Starting value (baseline)' },
    { key: 'current_value', label: 'Current value' },
    { key: 'direction', label: 'Better when the number is', type: 'select', options: [{ value: 'up', label: 'Higher' }, { value: 'down', label: 'Lower (e.g. a time)' }] },
    { key: 'due_date', label: 'Due date', type: 'date' },
    { key: 'note', label: 'Note' },
  ]
}

const toForm = (g) => ({
  ...g,
  title: g.placeholder ? '' : g.title,
  target_value: g.target_value == null ? '' : fmtValue(g.target_value, g.unit),
  start_value: g.start_value == null ? '' : fmtValue(g.start_value, g.unit),
  current_value: g.current_value == null ? '' : fmtValue(g.current_value, g.unit),
  unit: g.unit || '', due_date: g.due_date || '', note: g.note || '',
})

function toPayload(v) {
  const unit = (v.unit || '').trim()
  const num = (label, t) => {
    const n = parseValue(t, unit)
    if (Number.isNaN(n)) throw new Error(`${label} must be a number${unit === 'mm:ss' ? ' or mm:ss' : ''}`)
    return n
  }
  if (!v.title.trim()) throw new Error('Give the goal a name')
  return {
    title: v.title.trim(), unit, direction: v.direction || 'up', due_date: v.due_date || '', note: v.note || '',
    target_value: num('Target', v.target_value) ?? '', start_value: num('Starting value', v.start_value) ?? '',
    current_value: num('Current value', v.current_value) ?? '',
  }
}

function Progress({ g }) {
  const pct = goalProgress(g)
  return (
    <div className="pl-prog" role="progressbar" aria-valuenow={pct ?? 0} aria-valuemin="0" aria-valuemax="100">
      <div className="pl-prog-track"><div className="pl-prog-fill" style={{ width: `${pct ?? 0}%` }} /></div>
      <span className="pl-prog-n">{pct == null ? '–' : `${pct}%`}</span>
    </div>
  )
}

function GoalRow({ g, onEdit, onProgress, onConfirm, onDelete }) {
  if (g.placeholder) {
    return (
      <li className="pl-goal placeholder">
        <div className="pl-goal-t"><b>To set with Martin</b></div>
        {g.note && <p className="pl-note">{g.note}</p>}
        <div className="pl-row-actions"><button className="btn-s" onClick={() => onEdit(g)}>Set a goal</button></div>
      </li>
    )
  }
  return (
    <li className="pl-goal">
      <div className="pl-goal-top">
        <div className="pl-goal-t"><b>{g.title}</b></div>
        <span className={`pl-chip ${g.status}`}>{STATUS_LABEL[g.status]}</span>
      </div>
      <Progress g={g} />
      <div className="pl-goal-meta">
        <span><em>Now</em> {fmtValue(g.current_value, g.unit)}</span>
        <span><em>Target</em> {fmtValue(g.target_value, g.unit)}{g.unit && g.unit !== 'mm:ss' ? ` ${g.unit}` : ''}</span>
        <span><em>Due</em> {g.due_date ? fmtDate(g.due_date) : '–'}</span>
      </div>
      {g.note && <p className="pl-note">{g.note}</p>}
      <div className="pl-row-actions">
        <button className="btn-g" onClick={() => onProgress(g)}>Update progress</button>
        <button className="btn-s" onClick={() => onEdit(g)}>Edit</button>
        {g.status === 'draft' && <button className="btn-s" onClick={() => onConfirm(g)}>Confirm</button>}
        <button className="btn-s danger" onClick={() => onDelete(g)}>Delete</button>
      </div>
    </li>
  )
}

export default function Goals() {
  const s = useStore()
  const plan = usePlan()
  const [modal, setModal] = useState(null)
  const [err, setErr] = useState('')
  const go = (fn) => run(fn, plan.reload, setErr)

  const existing = useMemo(() => {
    const byDomain = {}
    const domainOf = Object.fromEntries(s.folders.filter((f) => !isPersonFolder(f)).map((f) => [f.id, f.domain_id]))
    for (const it of s.items) {
      if (it.type !== 'goal' || !domainOf[it.folder_id]) continue
      ;(byDomain[domainOf[it.folder_id]] ||= []).push(it)
    }
    return byDomain
  }, [s.folders, s.items])

  const domains = domainsSorted(s)
  const goalsBy = (id) => plan.data.goals.filter((g) => g.domain_id === id)
  const all = plan.data.goals.filter((g) => !g.placeholder)
  const drafts = all.filter((g) => g.status === 'draft').length

  const openAdd = (d) => setModal({ kind: 'add', domain: d })
  const save = async (v, base) => {
    const payload = toPayload(v)
    if (base?.id) await planWrite('goal_save', { id: base.id, ...payload, placeholder: false })
    else await planWrite('goal_save', { domain_id: base.domain.id, ...payload })
    await plan.reload()
  }

  return (
    <div className="pl-page">
      <PageHead title="Goals" sub="Yearly goals for each life area on this dashboard. Drafts stay drafts until Martin confirms.">
        <span className="pbadge">{all.length} goals · {drafts} draft</span>
      </PageHead>
      {err && <div className="err">{err}</div>}
      <Status state={plan.status} error={plan.error} reload={plan.reload}>
        <div className="pl-areas">
          {domains.map((d) => {
            const list = goalsBy(d.id)
            const old = existing[d.id] || []
            return (
              <section className="pl-card" key={d.id} style={{ borderTop: `3px solid ${d.color || 'var(--acc)'}` }}>
                <div className="pl-card-h">
                  <h3><span aria-hidden>{d.emoji}</span> {d.name}</h3>
                  <button className="btn-s" onClick={() => openAdd(d)}>+ Add goal</button>
                </div>
                {list.length ? (
                  <ul className="pl-list">
                    {list.map((g) => (
                      <GoalRow key={g.id} g={g}
                        onEdit={(x) => setModal({ kind: 'edit', goal: x, domain: d })}
                        onProgress={(x) => setModal({ kind: 'progress', goal: x })}
                        onConfirm={(x) => go(() => planWrite('goal_save', { id: x.id, status: 'confirmed' }))}
                        onDelete={(x) => { if (window.confirm(`Delete the goal "${x.title}"?`)) go(() => planWrite('goal_delete', { id: x.id })) }} />
                    ))}
                  </ul>
                ) : <p className="empty">No yearly goals yet.</p>}
                {old.length > 0 && (
                  <details className="pl-old">
                    <summary>{old.length} existing goal{old.length === 1 ? '' : 's'} already on the dashboard</summary>
                    <ul>{old.map((o) => <li key={o.id} className={o.done ? 'dn' : ''}>{o.text}</li>)}</ul>
                  </details>
                )}
              </section>
            )
          })}
        </div>
      </Status>

      {modal?.kind === 'add' && (
        <FormModal title={`New goal · ${modal.domain.name}`} fields={goalFields()} initial={{ direction: 'up' }}
          onSubmit={(v) => save(v, { domain: modal.domain })} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'edit' && (
        <FormModal title={modal.goal.placeholder ? `Set a goal · ${modal.domain.name}` : 'Edit goal'} fields={goalFields()} initial={toForm(modal.goal)}
          onSubmit={(v) => save(v, modal.goal)} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'progress' && (
        <FormModal title="Update progress" submitLabel="Update"
          fields={[{ key: 'current_value', label: `Current value${modal.goal.unit ? ` (${modal.goal.unit})` : ''}`, hint: `${modal.goal.title} — target ${fmtValue(modal.goal.target_value, modal.goal.unit)}` }]}
          initial={{ current_value: modal.goal.current_value == null ? '' : fmtValue(modal.goal.current_value, modal.goal.unit) }}
          onSubmit={async (v) => {
            const n = parseValue(v.current_value, modal.goal.unit)
            if (n == null || Number.isNaN(n)) throw new Error('Enter a number' + (modal.goal.unit === 'mm:ss' ? ' or mm:ss' : ''))
            await planWrite('goal_progress', { id: modal.goal.id, current_value: n })
            await plan.reload()
          }} onClose={() => setModal(null)} />
      )}
    </div>
  )
}
