import { useMemo, useState } from 'react'
import { useStore, domainsSorted } from '../lib/store'
import { useProjects, projectsWrite } from '../lib/projectsApi'
import {
  PROJECT_STATUSES, statusLabel, statusCounts, categoriesOf,
  filterProjects, sourceLine, stamp,
} from '../lib/projectsModel'
import { FormModal, PageHead, Status, run } from './plan/Shared'

// Projects & Ideas tab (/projects). Data: projects_ideas (migration 10),
// reached through /api/plan?board=projects behind the password gate.

function fields(suggestions) {
  return [
    { key: 'title', label: 'Title' },
    { key: 'description', label: 'Description (optional)' },
    { key: 'status', label: 'Status', type: 'select', options: PROJECT_STATUSES.map(([value, label]) => ({ value, label })) },
    { key: 'category', label: 'Category tag (optional)', list: suggestions, placeholder: 'Pick a life area or type your own' },
    { key: 'source', label: 'Source', placeholder: 'manual', hint: 'Where it came from, e.g. manual or Claude.' },
    { key: 'source_title', label: 'Source chat / page title (optional)' },
    { key: 'source_url', label: 'Source link (optional)', placeholder: 'https://…' },
  ]
}

const form = (p) => ({
  ...p, description: p.description || '', category: p.category || '', source: p.source || 'manual',
  source_title: p.source_title || '', source_url: p.source_url || '',
})

function Row({ p, onEdit, onStatus, onDelete }) {
  const s = sourceLine(p)
  return (
    <li className={`pl-proj st-${p.status}`}>
      <div className="pl-proj-main">
        <div className="pl-goal-top">
          <b>{p.title}</b>
          {p.category && <span className="pl-chip">{p.category}</span>}
        </div>
        {p.description && <p className="pl-proj-desc">{p.description}</p>}
        <div className="pl-proj-src">
          {s.from}
          {s.title && <>: {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}</>}
          {!s.title && s.url && <>: <a href={s.url} target="_blank" rel="noopener noreferrer">open link</a></>}
        </div>
        <div className="pl-sub">Added {stamp(p.created_at)}{p.updated_at && p.updated_at !== p.created_at ? ` · Updated ${stamp(p.updated_at)}` : ''}</div>
      </div>
      <div className="pl-sched-side">
        <select className="pl-statsel" aria-label={`Status of ${p.title}`} value={p.status} onChange={(e) => onStatus(p, e.target.value)}>
          {PROJECT_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="btn-s" onClick={() => onEdit(p)}>Edit</button>
        <button className="btn-s danger" onClick={() => onDelete(p)}>Delete</button>
      </div>
    </li>
  )
}

export default function Projects() {
  const s = useStore()
  const proj = useProjects()
  const [f, setF] = useState({ status: '', category: '' })
  const [modal, setModal] = useState(null)
  const [err, setErr] = useState('')
  const go = (fn) => run(fn, proj.reload, setErr)

  const domainNames = domainsSorted(s).map((d) => d.name)
  const suggestions = [...new Set([...domainNames, ...categoriesOf(proj.items)])]
  const counts = statusCounts(proj.items)
  const used = categoriesOf(proj.items)
  const shown = useMemo(() => filterProjects(proj.items, f), [proj.items, f])

  const save = async (v, base) => {
    if (!v.title.trim()) throw new Error('Give it a title')
    if (v.source_url.trim() && !/^https?:\/\/\S+$/i.test(v.source_url.trim())) throw new Error('The source link must start with http:// or https://')
    const data = {
      title: v.title.trim(), description: v.description, status: v.status, category: v.category,
      source: v.source, source_title: v.source_title, source_url: v.source_url,
    }
    await projectsWrite('project_save', base ? { id: base.id, ...data } : data)
    await proj.reload()
  }

  return (
    <div className="pl-page">
      <PageHead title="Projects & Ideas" sub="Ideas and projects, tagged by area, with where each one came from.">
        <button className="btn-g" onClick={() => setModal({ kind: 'add' })}>+ Add project or idea</button>
      </PageHead>
      {err && <div className="err">{err}</div>}
      <Status state={proj.status} error={proj.error} reload={proj.reload}>
        <div className="pl-counts" role="group" aria-label="Filter by status">
          <button className={`pl-count${!f.status ? ' on' : ''}`} onClick={() => setF((x) => ({ ...x, status: '' }))}>
            All <b>{proj.items.length}</b></button>
          {PROJECT_STATUSES.map(([k, l]) => (
            <button key={k} className={`pl-count${f.status === k ? ' on' : ''}`}
              onClick={() => setF((x) => ({ ...x, status: x.status === k ? '' : k }))}>{l} <b>{counts[k]}</b></button>
          ))}
        </div>
        <section className="pl-card">
          <div className="pl-card-h">
            <h3>{f.status ? statusLabel(f.status) : 'All'}{f.category ? ` · ${f.category}` : ''} <span className="pbadge">{shown.length}</span></h3>
            <label className="pl-filter">Category
              <select value={f.category} onChange={(e) => setF((x) => ({ ...x, category: e.target.value }))}>
                <option value="">All categories</option>
                {used.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          {shown.length ? (
            <ul className="pl-list">{shown.map((p) => (
              <Row key={p.id} p={p}
                onEdit={(x) => setModal({ kind: 'edit', p: x })}
                onStatus={(x, st) => go(() => projectsWrite('project_status', { id: x.id, status: st }))}
                onDelete={(x) => { if (window.confirm(`Delete "${x.title}"?`)) go(() => projectsWrite('project_delete', { id: x.id })) }} />
            ))}</ul>
          ) : (
            <p className="empty">{proj.items.length ? 'Nothing matches these filters.' : 'Nothing here yet. Add your first project or idea.'}</p>
          )}
        </section>
      </Status>

      {modal?.kind === 'add' && (
        <FormModal title="New project or idea" fields={fields()} initial={{ status: 'idea', source: 'manual' }}
          onSubmit={(v) => save(v)} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'edit' && (
        <FormModal title="Edit project or idea" fields={fields()} initial={form(modal.p)}
          onSubmit={(v) => save(v, modal.p)} onClose={() => setModal(null)} />
      )}
    </div>
  )
}
