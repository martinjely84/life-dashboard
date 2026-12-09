import { useState } from 'react'
import { useStore, habitsSorted, addHabit, updateHabit, deleteHabit, refresh, CADENCES } from '../lib/store'
import { backend } from '../lib/backend'
import { today, habitDone, habitStreak, habitTogglePatch, PERIOD_WORD, STREAK_UNIT } from '../lib/planModel'
import { PageHead } from './plan/Shared'

// Habits tab. Uses the existing `habits` table and the same read/write path as
// the to-do list (/api/db). Periods are America/Chicago: today, this week
// (Monday start) and this month.

function Row({ h, now }) {
  const [draft, setDraft] = useState(null)
  const done = habitDone(h, now)
  const streak = habitStreak(h, now)
  const c = h.cadence || 'daily'
  const toggle = async () => {
    try { await backend.update('habits', h.id, habitTogglePatch(h, now)) } catch (e) { console.error(e) }
    refresh()
  }
  return (
    <li className={`pl-habit${done ? ' on' : ''}`}>
      <button className={`gck${done ? ' on' : ''}`} onClick={toggle}
        aria-label={done ? 'Mark not done' : `Mark done ${PERIOD_WORD[c]}`}>{done ? '✓' : ''}</button>
      <input className="pl-habit-tx" value={draft ?? h.text} aria-label="Habit name"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== null && draft.trim() && draft !== h.text) updateHabit(h.id, draft.trim()); setDraft(null) }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() } }} />
      <span className={`pl-chip ${done ? 'ok' : 'idle'}`}>{done ? `Done ${PERIOD_WORD[c]}` : `Not yet ${PERIOD_WORD[c]}`}</span>
      <span className="pl-streak" title="Consecutive periods completed">
        {streak > 0 ? `🔥 ${streak} ${STREAK_UNIT[c]}${streak === 1 ? '' : 's'}` : '–'}
      </span>
      <button className="gdl" aria-label="Delete habit"
        onClick={() => { if (window.confirm(`Delete the habit "${h.text}"?`)) deleteHabit(h.id) }}>✕</button>
    </li>
  )
}

function Column({ cadence, now }) {
  const s = useStore()
  const [text, setText] = useState('')
  const list = habitsSorted(s, cadence)
  const done = list.filter((h) => habitDone(h, now)).length
  const add = () => { const t = text.trim(); if (!t) return; addHabit(t, cadence); setText('') }
  return (
    <section className="pl-card">
      <div className="pl-card-h">
        <h3>{CADENCES[cadence].label}</h3>
        <span className="pbadge">{done}/{list.length} {PERIOD_WORD[cadence]}</span>
      </div>
      {list.length ? <ul className="pl-list">{list.map((h) => <Row key={h.id} h={h} now={now} />)}</ul>
        : <p className="empty">No {CADENCES[cadence].label.toLowerCase()} habits yet.</p>}
      <div className="gadd pl-add">
        <input value={text} placeholder={`Add a ${CADENCES[cadence].label.toLowerCase()} habit…`}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn-g" onClick={add}>Add</button>
      </div>
    </section>
  )
}

export default function Habits() {
  const now = today()
  return (
    <div className="pl-page">
      <PageHead title="Habits" sub="Check each one off for the current period (Central time). The streak counts consecutive periods." />
      <div className="pl-cols">
        {['daily', 'weekly', 'monthly'].map((c) => <Column key={c} cadence={c} now={now} />)}
      </div>
    </div>
  )
}
