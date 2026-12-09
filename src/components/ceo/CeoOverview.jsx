import '../../dashboards.css'
import { useMemo, useState } from 'react'
import { useBots, groupByLane, STATUS } from '../../lib/bots'
import { ceoMetrics, ctStamp, ago, needsMartin, lastSeen } from '../../lib/ceoModel'
import { hasDeepDive } from '../deepdive/registry'
import { useBoard } from '../../lib/dash'
import { splitCheckins } from '../../lib/ceoModel'

// Tier 1: one card per bot from the `bots` table (mirrored from the box
// Command Centre), with a key-metrics strip on top. Read-only.

function Pill({ status }) {
  const s = STATUS[status] || STATUS.active
  return <span className={`bt-pill ${s.cls}`}><i />{s.label}</span>
}

const FILTERS = [
  { id: 'all', label: 'All bots' },
  { id: 'martin', label: 'Waiting on Martin' },
  { id: 'attention', label: 'Watch / halted / paused' },
  { id: 'quiet', label: 'Quiet 7+ days' },
  { id: 'dash', label: 'Has a dashboard' },
]

export default function CeoOverview({ onOpenBot }) {
  const st = useBots()
  const [filter, setFilter] = useState('all')
  const career = useBoard('career')
  const dueCareer = career.data ? splitCheckins(career.data.checkins || []).due.length : 0
  const m = useMemo(() => ceoMetrics(st.bots || [], st.updates || []), [st.bots, st.updates])

  if (st.status === 'loading') return <div className="center">Loading the CEO overview…</div>
  if (st.status === 'error') return <div className="err"><strong>Could not load the bots.</strong> {st.error}</div>

  const bots = st.bots
  const keep = (b) => {
    if (filter === 'martin') return (b.open_items || []).some(needsMartin)
    if (filter === 'attention') return ['watch', 'halted', 'paused'].includes(b.status)
    if (filter === 'quiet') return m.quietIds.has(b.id)
    if (filter === 'dash') return hasDeepDive(b.id)
    return true
  }
  const shown = bots.filter(keep)
  const newest = bots.reduce((t, b) => Math.max(t, lastSeen(b, st.updates) || 0), 0)

  return (
    <div className="bt ceo">
      <div className="bt-hd">
        <div>
          <h2>CEO overview</h2>
          <p>Every bot on the desk at a glance{newest ? ` · latest activity ${ctStamp(newest)}` : ''}</p>
        </div>
        <p className="bt-note">{st.demo ? 'Sample data (no database connected)' : 'Live from the bots roster (box Command Centre mirror)'}</p>
      </div>

      <div className="ceo-strip">
        <Metric n={m.total} label="Bots" />
        <Metric n={m.active} label="Active" sub={`${m.total - m.active} idle`} tone="ok" />
        <Metric n={m.watch + m.stopped} label="Watch / halted" sub={`${m.watch} watch · ${m.stopped} halted or paused`} tone={m.watch + m.stopped ? 'warn' : ''} />
        <Metric n={m.quiet} label="Quiet 7+ days" sub="no dated update in a week" />
        <Metric n={m.open} label="Open items" sub={`across ${bots.filter((b) => b.open_count).length} bots`} />
        <Metric n={m.martin.length} label="Waiting on Martin" sub={`from ${m.martinBots} bots (of the top items synced)`} tone={m.martin.length ? 'bad' : ''} />
        <Metric n={m.updates24} label="Updates, last 24 h" sub={`${m.bots24} bots active in 24 h`} />
      </div>

      {dueCareer > 0 && (
        <div className="ceo-banner">
          <span>Career has {dueCareer} check-in question{dueCareer === 1 ? '' : 's'} due for Martin.</span>
          <button className="btn-s" onClick={() => onOpenBot('career')}>Answer on the Career dashboard ›</button>
        </div>
      )}

      {m.martin.length > 0 && (
        <section className="panel ceo-need">
          <h4>Waiting on Martin <small>top {Math.min(8, m.martin.length)} of {m.martin.length}</small></h4>
          <ul>
            {m.martin.slice(0, 8).map((x, k) => (
              <li key={k}>
                <button className="ceo-botlink" onClick={() => onOpenBot(x.bot.id)}>{x.bot.name}</button>
                <span>{x.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="ceo-filters">
        {FILTERS.map((f) => (
          <button key={f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
        <span className="ceo-shown">{shown.length} of {bots.length}</span>
      </div>

      {groupByLane(shown).map(({ lane, bots: list }) => (
        <section key={lane} className="bt-lane">
          <div className="sl">{lane} <span className="bt-count">{list.length}</span></div>
          <div className="bt-grid">
            {list.map((b) => <BotCard key={b.id} bot={b} seen={lastSeen(b, st.updates)} quiet={m.quietIds.has(b.id)} onOpen={() => onOpenBot(b.id)} />)}
          </div>
        </section>
      ))}
      {!shown.length && <p className="empty">No bots match this filter.</p>}
    </div>
  )
}

function Metric({ n, label, sub, tone = '' }) {
  return (
    <div className={`ceo-m ${tone}`}>
      <strong>{n}</strong>
      <span>{label}</span>
      {sub && <small>{sub}</small>}
    </div>
  )
}

function BotCard({ bot, seen, quiet, onOpen }) {
  const items = Array.isArray(bot.open_items) ? bot.open_items : []
  const top = items[0]
  const mine = items.filter(needsMartin).length
  return (
    <button className={`bt-card ceo-card st-${bot.status}`} onClick={onOpen}>
      <div className="bt-top"><strong>{bot.name}</strong><Pill status={bot.status} /></div>
      <div className="bt-role">{bot.role || 'Role not written down yet'}</div>
      <div className="ceo-last">
        <span className="ceo-lbl">Last update</span>
        <span>{bot.last_update || 'No update recorded'}</span>
        <time>{seen ? `${ctStamp(seen)} · ${ago(seen)}` : 'no dated update'}{quiet && seen ? ' · quiet' : ''}</time>
      </div>
      <div className="ceo-open">
        <span className="ceo-lbl">Open items <b>{bot.open_count || 0}</b>{mine ? <em> · {mine} on Martin</em> : null}</span>
        {top ? <span className="ceo-top">{top}</span> : <span className="ceo-none">Nothing open</span>}
      </div>
      {hasDeepDive(bot.id) && <span className="ceo-dash">Dashboard ›</span>}
    </button>
  )
}
