import { useMemo, useState } from 'react'
import { useEntries, entriesWrite } from '../lib/quotesApi'
import {
  parseThemes, themesText, booksOf, themesOf, filterEntries, groupEntries, pickRandom,
} from '../lib/quotesModel'
import { stamp } from '../lib/projectsModel'
import { FormModal, PageHead, Status, run } from './plan/Shared'

// Quotes (/quotes) and Affirmations (/affirmations): one component, two boards.
// Data: quotes / affirmations tables (migration 11), behind the password gate.

const SUGGESTED_BOOKS = ['Eat That Frog', 'Limitless']

const KIND = {
  quotes: { board: 'quotes', title: 'Quotes', one: 'quote', prefix: 'quote', sub: 'Quotes worth keeping. Filter or group them by book or theme.' },
  affirmations: { board: 'affirmations', title: 'Affirmations', one: 'affirmation', prefix: 'affirmation', sub: 'Short first-person lines to read back to yourself.' },
}

function fields(kind, books, themes) {
  const f = [{ key: 'text', label: kind === 'quotes' ? 'Quote' : 'Affirmation' }]
  if (kind === 'quotes') f.push({ key: 'author', label: 'Author / source (optional)' })
  f.push({ key: 'book', label: 'Book (optional)', list: books, placeholder: 'e.g. Eat That Frog' })
  f.push({ key: 'themes', label: 'Themes (optional, comma-separated)', listId: 'themes', list: themes, placeholder: 'e.g. productivity, mindset' })
  f.push({ key: 'is_example', label: 'Example', type: 'checkbox', hint: 'Mark as "Example – replace me"' })
  return f
}

function Chips({ label, values, active, onPick }) {
  if (!values.length) return null
  return (
    <div className="pl-chips">
      <span className="pl-chips-l">{label}</span>
      {values.map((v) => (
        <button key={v} className={`pl-chipbtn${active.toLowerCase() === v.toLowerCase() ? ' on' : ''}`}
          onClick={() => onPick(active.toLowerCase() === v.toLowerCase() ? '' : v)}>{v}</button>
      ))}
    </div>
  )
}

function Entry({ e, kind, onEdit, onDelete, highlight }) {
  return (
    <li className={`pl-quote${highlight ? ' pick' : ''}`}>
      <div className="pl-quote-main">
        <blockquote>{kind === 'quotes' ? `“${e.text}”` : e.text}</blockquote>
        <div className="pl-quote-meta">
          {kind === 'quotes' && e.author && <span className="pl-quote-author">— {e.author}</span>}
          {e.book && <span className="pl-chip">{e.book}</span>}
          {(e.themes || []).map((t) => <span key={t} className="pl-chip theme">{t}</span>)}
          {e.is_example && <span className="pl-chip example">Example – replace me</span>}
        </div>
        <div className="pl-sub">Added {stamp(e.created_at)}</div>
      </div>
      <div className="pl-sched-side">
        <button className="btn-s" onClick={() => onEdit(e)}>Edit</button>
        <button className="btn-s danger" onClick={() => onDelete(e)}>Delete</button>
      </div>
    </li>
  )
}

export default function QuotesPage({ kind }) {
  const k = KIND[kind]
  const st = useEntries(k.board)
  const [f, setF] = useState({ book: '', theme: '' })
  const [groupBy, setGroupBy] = useState('none')
  const [pick, setPick] = useState(null)
  const [modal, setModal] = useState(null)
  const [err, setErr] = useState('')
  const go = (fn) => run(fn, st.reload, setErr)

  const books = useMemo(() => booksOf(approved), [approved])
  const themes = useMemo(() => themesOf(approved), [approved])
  const approved = useMemo(() => st.items.filter((i) => i.approval !== 'pending'), [st.items])
  const pending = useMemo(() => st.items.filter((i) => i.approval === 'pending'), [st.items])
  const shown = useMemo(() => filterEntries(approved, f), [approved, f])
  const groups = groupBy === 'none' ? null : groupEntries(shown, groupBy)
  const bookSuggestions = [...new Set([...SUGGESTED_BOOKS, ...books])]

  const random = () => setPick(pickRandom(shown, pick?.id))

  const save = async (v, base) => {
    if (!v.text.trim()) throw new Error(`Write the ${k.one}`)
    const data = { text: v.text.trim(), book: v.book, themes: parseThemes(v.themes), is_example: !!v.is_example }
    if (kind === 'quotes') data.author = v.author
    if (!base) delete data.is_example
    await entriesWrite(`${k.prefix}_save`, base ? { id: base.id, ...data } : data)
    await st.reload()
  }
  const del = (e) => { if (window.confirm(`Delete this ${k.one}?`)) { if (pick?.id === e.id) setPick(null); go(() => entriesWrite(`${k.prefix}_delete`, { id: e.id })) } }
  const edit = (e) => setModal({ e })
  const row = (e) => <Entry key={e.id} e={e} kind={kind} onEdit={edit} onDelete={del} highlight={pick?.id === e.id} />

  return (
    <div className="pl-page">
      <PageHead title={k.title} sub={k.sub}>
        <button className="btn-s" onClick={random} disabled={!shown.length}>🎲 Random {k.one}</button>
        <button className="btn-g" onClick={() => setModal({ e: null })}>+ Add {k.one}</button>
      </PageHead>
      {err && <div className="err">{err}</div>}
      <Status state={st.status} error={st.error} reload={st.reload}>
        {pending.length > 0 && (
          <section className="pl-card pl-pending">
            <div className="pl-card-h"><h3>Pending approval <span className="pbadge warn">{pending.length}</span></h3></div>
            <p className="pl-sub">Drafts from bots, waiting for Martin. Approve makes one live; Reject deletes it.</p>
            <ul className="pl-list">
              {pending.map((e) => (
                <li key={e.id} className="pl-quote pending">
                  <div className="pl-quote-main">
                    <blockquote>{kind === 'quotes' ? `“${e.text}”` : e.text}</blockquote>
                    <div className="pl-quote-meta">
                      <span className="pl-chip anchor">{e.created_by === 'anchor' ? 'Anchor draft' : `${(e.created_by || 'bot').toUpperCase()} draft`}</span>
                      {kind === 'quotes' && e.author && <span className="pl-quote-author">— {e.author}</span>}
                      {e.book && <span className="pl-chip">{e.book}</span>}
                      {(e.themes || []).map((t) => <span key={t} className="pl-chip theme">{t}</span>)}
                    </div>
                    {e.drafted_reason && <div className="pl-sub">Why: {e.drafted_reason}</div>}
                    <div className="pl-sub">Drafted {stamp(e.created_at)}</div>
                  </div>
                  <div className="pl-sched-side">
                    <button className="btn-g" onClick={() => go(() => entriesWrite(`${k.prefix}_approve`, { id: e.id }))}>Approve</button>
                    <button className="btn-s danger" onClick={() => { if (window.confirm(`Reject and delete this draft ${k.one}?`)) go(() => entriesWrite(`${k.prefix}_reject`, { id: e.id })) }}>Reject</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {pick && (
          <section className="pl-card pl-random">
            <div className="pl-card-h"><h3>Random {k.one}</h3><button className="btn-s" onClick={() => setPick(null)}>Close</button></div>
            <blockquote className="pl-random-text">{kind === 'quotes' ? `“${pick.text}”` : pick.text}</blockquote>
            <div className="pl-quote-meta">
              {kind === 'quotes' && pick.author && <span className="pl-quote-author">— {pick.author}</span>}
              {pick.book && <span className="pl-chip">{pick.book}</span>}
              {(pick.themes || []).map((t) => <span key={t} className="pl-chip theme">{t}</span>)}
              {pick.is_example && <span className="pl-chip example">Example – replace me</span>}
            </div>
            <div className="pl-row-actions" style={{ marginTop: 8 }}><button className="btn-s" onClick={random}>Another one</button></div>
          </section>
        )}

        <section className="pl-card">
          <div className="pl-card-h">
            <h3>All {k.title.toLowerCase()} <span className="pbadge">{shown.length}{shown.length !== st.items.length ? ` of ${st.items.length}` : ''}</span></h3>
            <label className="pl-filter">Group by
              <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                <option value="none">None</option>
                <option value="book">Book</option>
                <option value="theme">Theme</option>
              </select>
            </label>
          </div>
          <Chips label="Book" values={books} active={f.book} onPick={(v) => setF((x) => ({ ...x, book: v }))} />
          <Chips label="Theme" values={themes} active={f.theme} onPick={(v) => setF((x) => ({ ...x, theme: v }))} />

          {shown.length === 0 ? <p className="empty">{st.items.length ? 'Nothing matches these filters.' : `No ${k.title.toLowerCase()} yet.`}</p>
            : groups ? groups.map((g) => (
              <div key={g.name} className="pl-group">
                <div className="sl">{g.name} <span className="pbadge">{g.list.length}</span></div>
                <ul className="pl-list">{g.list.map(row)}</ul>
              </div>
            )) : <ul className="pl-list">{shown.map(row)}</ul>}
        </section>
      </Status>

      {modal && (
        <FormModal title={modal.e ? `Edit ${k.one}` : `New ${k.one}`} fields={fields(kind, bookSuggestions, themes)}
          initial={modal.e ? { ...modal.e, author: modal.e.author || '', book: modal.e.book || '', themes: themesText(modal.e.themes) } : {}}
          onSubmit={(v) => save(v, modal.e)} onClose={() => setModal(null)} />
      )}
    </div>
  )
}
