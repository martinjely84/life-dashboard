import { useBots, groupByLane, STATUS } from '../lib/bots'
import { fmtDate, fmtTime } from '../lib/tz'
import DeepDive from './deepdive/DeepDive'

// Read-only mirror of the Grok Bot desk: an index grouped by life area and
// one page per bot. Data comes from the box Command Centre (see
// docs/BOX_SYNC.md); nothing here writes.

const day = (at) => (at ? fmtDate(at, { day: 'numeric', month: 'short' }) : '—')
const stamp = (at) => (at ? `${day(at)}, ${fmtTime(at)} CT` : 'date not known')
function ago(at) {
  if (!at) return ''
  const mins = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000))
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`
  const d = Math.round(mins / 1440)
  return d === 1 ? 'yesterday' : `${d} days ago`
}
const dateOnly = (b) => /date only/.test(b.last_update_src || '')

function Pill({ status }) {
  const s = STATUS[status] || STATUS.active
  return <span className={`bt-pill ${s.cls}`}><i />{s.label}</span>
}

export default function Bots({ slug, onOpen }) {
  const st = useBots()
  if (st.status === 'loading') return <div className="center">Loading bots…</div>
  if (st.status === 'error') {
    return (
      <div className="err">
        <strong>Could not load the bots.</strong> {st.error}
        <div style={{ marginTop: 6, color: 'var(--mut)' }}>
          Migration 04 (supabase/migrations/20261208_04_bots.sql) has to be applied, then the box pushes the roster
          (docs/BOX_SYNC.md).
        </div>
      </div>
    )
  }
  const bots = st.bots
  if (slug) {
    const bot = bots.find((b) => b.id === slug)
    if (!bot) {
      return (
        <div className="bt">
          <button className="bt-back" onClick={() => onOpen(null)}>← All bots</button>
          <p className="empty">No bot called “{slug}”.</p>
        </div>
      )
    }
    return <BotPage bot={bot} bots={bots} updates={st.updates.filter((u) => u.bot_id === bot.id)} onOpen={onOpen} />
  }
  return <Index bots={bots} demo={st.demo} onOpen={onOpen} />
}

function Index({ bots, demo, onOpen }) {
  const n = (s) => bots.filter((b) => b.status === s).length
  const open = bots.reduce((t, b) => t + (b.open_count || 0), 0)
  return (
    <div className="bt">
      <div className="bt-hd">
        <div>
          <h2>Bots</h2>
          <p>
            {bots.length} bots · {n('active') + n('new')} active · {n('watch')} on watch · {n('halted')} halted · {open} open items
          </p>
        </div>
        <p className="bt-note">{demo ? 'Sample data (no database connected)' : 'Mirrored from the box Command Centre'}</p>
      </div>
      {!bots.length && <div className="empty">No bots have been pushed yet. On the box: <code>cc bot push</code> or <code>cc bot export --sql</code>.</div>}
      {groupByLane(bots).map(({ lane, bots: list }) => (
        <section key={lane} className="bt-lane">
          <div className="sl">{lane} <span className="bt-count">{list.length}</span></div>
          <div className="bt-grid">
            {list.map((b) => (
              <button key={b.id} className={`bt-card st-${b.status}`} onClick={() => onOpen(b.id)}>
                <div className="bt-top"><strong>{b.name}</strong><Pill status={b.status} /></div>
                <div className="bt-role">{b.role || 'Role not written down yet'}</div>
                <div className="bt-last">{b.last_update || 'No update recorded'}</div>
                <div className="bt-meta">
                  <span>{b.open_count || 0} open</span>
                  <span>{b.last_update_at ? `${day(b.last_update_at)} · ${ago(b.last_update_at)}` : 'no date'}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function BotPage({ bot, bots, updates, onOpen }) {
  const feed = [...updates].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 40)
  const items = Array.isArray(bot.open_items) ? bot.open_items : []
  const more = Math.max(0, (bot.open_count || 0) - items.length)
  const i = bots.findIndex((b) => b.id === bot.id)
  const prev = bots[i - 1]
  const next = bots[i + 1]
  return (
    <div className="bt">
      <div className="bt-crumbs">
        <button className="bt-back" onClick={() => onOpen(null)}>← All bots</button>
        <span>
          {prev && <button className="bt-nb" onClick={() => onOpen(prev.id)}>‹ {prev.name}</button>}
          {next && <button className="bt-nb" onClick={() => onOpen(next.id)}>{next.name} ›</button>}
        </span>
      </div>
      <div className="bt-title">
        <h2>{bot.name}</h2>
        <Pill status={bot.status} />
        {bot.lane && <span className="bt-chip">{bot.lane}</span>}
      </div>
      {bot.status_note && <p className="bt-statusnote">{bot.status_note}</p>}
      {/* Tier 2: custom dashboard module, when this bot has one (deepdive/registry.js). */}
      <DeepDive bot={bot} />
      <div className="bt-cols">
        <div className="bt-stack">
          <section className="panel bt-box">
            <h4>Role</h4>
            <p>{bot.role || 'Not written down yet.'}</p>
          </section>
          <section className="panel bt-box">
            <h4>Last update <small>{bot.last_update_at ? `${dateOnly(bot) ? day(bot.last_update_at) : stamp(bot.last_update_at)} · ${ago(bot.last_update_at)}` : 'date not known'}</small></h4>
            <p>{bot.last_update || 'Nothing recorded yet.'}</p>
            {bot.last_update_src && <p className="bt-src">Source: {bot.last_update_src}</p>}
          </section>
          <section className="panel bt-box">
            <h4>Open items <small>{bot.open_count || 0}</small></h4>
            {items.length ? <ul className="bt-items">{items.map((t, k) => <li key={k}>{t}</li>)}</ul> : <p className="bt-src">None recorded.</p>}
            {more > 0 && <p className="bt-src">+{more} more on the box</p>}
          </section>
        </div>
        <aside className="bt-stack">
          <section className="panel bt-box">
            <h4>Live updates</h4>
            {feed.length ? (
              <ul className="bt-feed">
                {feed.map((u) => (
                  <li key={u.id} className={`k-${u.kind}`}>
                    <time>{stamp(u.created_at)}</time> <span className="bt-k">{u.kind}</span>
                    <p>{u.text}</p>
                    {u.owner && <em>{u.owner}</em>}
                  </li>
                ))}
              </ul>
            ) : <p className="bt-src">No updates yet.</p>}
          </section>
        </aside>
      </div>
    </div>
  )
}
