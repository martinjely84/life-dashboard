import { useState } from 'react'
import { useBoard, answerCheckin } from '../../lib/dash'
import { splitCheckins, keyLabel, ctStamp, todayKey } from '../../lib/ceoModel'
import { Card } from './DeepDive'

// Career deep dive: current role, timeline, development areas, target state
// and the scheduled check-in questions (career_* tables, migration 07).
// Anything not known yet is stored with status 'to fill in' and shown as such.

const TBD = (s) => s === 'to fill in'

function Status({ s }) {
  if (!s) return null
  const cls = TBD(s) ? 'tbd' : s === 'done' ? 'done' : s === 'in progress' ? 'prog' : 'plan'
  return <span className={`dd-st ${cls}`}>{s}</span>
}

export default function CareerDashboard() {
  const st = useBoard('career')
  if (st.status === 'loading') return <div className="center">Loading career data…</div>
  if (st.status === 'offline') return <p className="empty">No database connected in this build.</p>
  if (st.status === 'error') return <div className="err"><strong>Could not load career data.</strong> {st.error}</div>

  const { entries = [], checkins = [], answers = [] } = st.data || {}
  const of = (k) => entries.filter((e) => e.kind === k)
  const role = of('role')
  const timeline = of('timeline').sort((a, b) => (a.sort_order - b.sort_order))
  const dev = of('development')
  const target = of('target')
  const tbd = entries.filter((e) => TBD(e.status)).length
  const { due, upcoming, done } = splitCheckins(checkins)

  return (
    <div className="dd-body">
      <div className="dd-bar">
        <span className="dd-note">{tbd} fields still to fill in · {due.length} check-in{due.length === 1 ? '' : 's'} due</span>
        {due.length > 0 && <a className="dd-jump" href="#career-checkins">Answer check-ins ↓</a>}
      </div>

      <Card title="Current role">
        <ul className="dd-kv">
          {role.map((e) => (
            <li key={e.id} className={TBD(e.status) ? 'tbd' : ''}>
              <b>{e.title}</b>
              {TBD(e.status) ? <span className="dd-tbd">to fill in</span> : <span>{e.detail}</span>}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Career timeline" sub="oldest first">
        <ol className="dd-tl">
          {timeline.map((e) => (
            <li key={e.id} className={`tl-${(e.status || '').replace(/\s+/g, '-')}`}>
              <time>{e.happened_on ? keyLabel(e.happened_on, true) : (e.date_label || 'date to fill in')}</time>
              <div>
                <strong>{e.title}</strong> <Status s={e.status} />
                {e.detail && <p>{e.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <div className="dd-grid2">
        <Card title="Development areas" sub="Black Belt and AI courses">
          <ul className="dd-dev">
            {dev.map((e) => (
              <li key={e.id}>
                <div className="dd-dev-top"><strong>{e.title}</strong><Status s={e.status} /></div>
                {e.progress != null && <div className="dd-prog"><i style={{ width: `${e.progress}%` }} /><span>{e.progress}%</span></div>}
                {e.detail && <p>{e.detail}</p>}
                {e.date_label && <small>{e.date_label}</small>}
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Target future state">
          <ul className="dd-kv">
            {target.map((e) => (
              <li key={e.id} className={TBD(e.status) ? 'tbd' : ''}>
                <b>{e.title}</b>
                {TBD(e.status) ? <span className="dd-tbd">to fill in</span> : <span>{e.detail}{e.date_label ? ` (${e.date_label})` : ''}</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Checkins due={due} upcoming={upcoming} done={done} answers={answers} checkins={checkins} reload={st.reload} />
    </div>
  )
}

function Checkins({ due, upcoming, done, answers, checkins, reload }) {
  const q = Object.fromEntries(checkins.map((c) => [c.id, c]))
  return (
    <Card title="Career check-ins" sub="scheduled questions; answers are saved to the dashboard" className="dd-ck" >
      <div id="career-checkins" />
      {due.length ? (
        <div className="dd-due">
          {due.map((c) => <Ask key={c.id} c={c} onSaved={reload} />)}
        </div>
      ) : <p className="empty">Nothing due today. The next question is listed below.</p>}

      {upcoming.length > 0 && (
        <>
          <h5>Coming up</h5>
          <ul className="dd-up">
            {upcoming.map((c) => (
              <li key={c.id}>
                <time>{c.next_due ? keyLabel(c.next_due, true) : '—'}</time>
                <span>{c.question}</span>
                <em>{c.cadence}</em>
              </li>
            ))}
          </ul>
        </>
      )}

      <h5>Answer log</h5>
      {answers.length ? (
        <ul className="dd-log">
          {answers.slice(0, 30).map((a) => (
            <li key={a.id}>
              <time>{ctStamp(a.answered_at)}</time>
              <b>{q[a.checkin_id]?.question || a.checkin_id}</b>
              <p>{a.answer}</p>
            </li>
          ))}
        </ul>
      ) : <p className="empty">No answers logged yet.</p>}
      {done.length > 0 && <p className="dd-note">{done.length} one-off question{done.length === 1 ? '' : 's'} answered.</p>}
    </Card>
  )
}

function Ask({ c, onSaved }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const late = c.next_due && String(c.next_due) < todayKey()
  const save = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true); setErr(null)
    try { await answerCheckin(c.id, text.trim()); setText(''); await onSaved() } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  return (
    <form className="dd-ask" onSubmit={save}>
      <div className="dd-ask-q">
        <strong>{c.question}</strong>
        <small>{late ? `Due since ${keyLabel(c.next_due)}` : 'Due today'} · {c.cadence === 'once' ? 'one-off' : c.cadence}{c.why ? ` · ${c.why}` : ''}</small>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="Type your answer…" />
      <div className="dd-ask-a">
        {err && <span className="bad">{err}</span>}
        <button type="submit" className="btn-p" disabled={busy || !text.trim()}>{busy ? 'Saving…' : 'Save answer'}</button>
      </div>
    </form>
  )
}
