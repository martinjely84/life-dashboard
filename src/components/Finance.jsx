import { useState } from 'react'
import { useFinance } from '../lib/finance'
import { formatMoney } from '../../scripts/sync-finance/model.mjs'
import { fmtDate, fmtKey } from '../lib/tz'

// Rolling household summary. Figures come from the Family Finance bot
// (or from the synthetic sample when Supabase is not configured).
// Read-only: nothing here writes back.

const STATUS = {
  upcoming: 'Upcoming',
  paid: 'Paid',
  watch: 'Watch',
}

function money(cents, currency) {
  return formatMoney(cents, currency)
}

function signed(cents, currency) {
  if (cents == null) return '—'
  const abs = money(Math.abs(cents), currency)
  if (cents > 0) return `+${abs}`
  if (cents < 0) return `−${abs}`
  return abs
}

function flowClass(cents) {
  if (cents > 0) return 'up'
  if (cents < 0) return 'down'
  return ''
}

function Kpi({ label, value, hint, className = '' }) {
  return (
    <div className={`fin-kpi ${className}`}>
      <div className="fin-kpi-l">{label}</div>
      <div className="fin-kpi-v">{value}</div>
      {hint && <div className="fin-kpi-h">{hint}</div>}
    </div>
  )
}

function Snapshot({ snap, currency }) {
  if (!snap) return <div className="empty">No snapshot for this window yet.</div>
  const cur = snap.currency || currency
  return (
    <>
      {snap.headline && <p className="fin-headline">{snap.headline}</p>}
      <div className="fin-kpis">
        <Kpi label="Income" value={money(snap.income_cents, cur)} />
        <Kpi label="Spend" value={money(snap.spend_cents, cur)} />
        <Kpi label="Cashflow" value={signed(snap.cashflow_cents, cur)} className={flowClass(snap.cashflow_cents)} hint="Income minus spend" />
        <Kpi label="Savings snapshot" value={money(snap.savings_cents, cur)} hint="As last pushed" />
      </div>
      {(snap.period_start || snap.period_end) && (
        <p className="fin-range">
          {snap.period_start ? fmtKey(snap.period_start, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
          {' – '}
          {snap.period_end ? fmtKey(snap.period_end, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
        </p>
      )}
    </>
  )
}

function Trend({ periods, currency }) {
  const max = Math.max(1, ...periods.flatMap((p) => [p.income_cents, p.spend_cents]))
  return (
    <section className="panel fin-card">
      <div className="sl">Monthly trend <span className="fin-legend"><i className="inc" />Income <i className="spd" />Spend</span></div>
      {periods.length ? (
        <div className="fin-trend" role="img" aria-label="Income and spend by month">
          {periods.map((p) => (
            <div key={p.id} className="fin-col">
              <div className="fin-bars">
                <div className="fin-bar inc" style={{ height: `${(p.income_cents / max) * 100}%` }}
                  title={`${p.label} income ${money(p.income_cents, currency)}`} />
                <div className="fin-bar spd" style={{ height: `${(p.spend_cents / max) * 100}%` }}
                  title={`${p.label} spend ${money(p.spend_cents, currency)}`} />
              </div>
              <div className="fin-col-l">{p.label}</div>
            </div>
          ))}
        </div>
      ) : <div className="empty">No monthly trend pushed yet.</div>}
    </section>
  )
}

function Items({ items, currency }) {
  return (
    <section className="panel fin-card">
      <div className="sl">Upcoming <span className="pbadge">{items.length || ''}</span></div>
      {items.length ? (
        <ul className="fin-items">
          {items.map((item) => (
            <li key={item.id}>
              <div className="fin-item-top">
                <span className="fin-item-ti">{item.title}</span>
                <span className="fin-item-amt">{money(item.amount_cents, currency)}</span>
              </div>
              <div className="fin-item-meta">
                <span className={`fin-status ${item.status}`}>{STATUS[item.status] || item.status}</span>
                {item.due_date && <span>{fmtKey(item.due_date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
                {item.note && <span className="fin-item-note">{item.note}</span>}
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="empty">No upcoming items.</div>}
    </section>
  )
}

function Notes({ notes }) {
  return (
    <section className="panel fin-card">
      <div className="sl">Notes</div>
      {notes.length ? (
        <ul className="fin-notes">
          {notes.map((n) => (
            <li key={n.id} className={n.pinned ? 'pinned' : ''}>
              {n.pinned && <span className="fin-pin">Highlight</span>}
              <p>{n.body}</p>
            </li>
          ))}
        </ul>
      ) : <div className="empty">No notes yet.</div>}
    </section>
  )
}

export default function Finance() {
  const fin = useFinance()
  const [which, setWhich] = useState('month')

  if (fin.status === 'loading') return <div className="center">Loading finance…</div>
  if (fin.status === 'error') {
    return (
      <div className="err">
        <strong>Could not load finance.</strong> {fin.error}
        <div style={{ marginTop: 6, color: 'var(--mut)' }}>
          Run supabase/migrations/20261201_03_finance.sql, then push a digest with scripts/sync-finance/push.mjs.
        </div>
      </div>
    )
  }

  const data = fin.data
  if (data.empty) {
    return (
      <div className="fin">
        <header className="fin-hd">
          <h2>Finance</h2>
          <p>Rolling household snapshot</p>
        </header>
        <div className="panel fin-card">
          <div className="empty">
            Nothing pushed yet. The Family Finance bot fills this tab. See docs/BOX_SYNC.md.
          </div>
        </div>
      </div>
    )
  }

  const hasMonth = !!data.month
  const hasRolling = !!data.rolling
  const snap = which === 'rolling' && hasRolling ? data.rolling : (data.month || data.rolling)
  const active = snap?.period_kind === 'rolling_30' ? 'rolling' : 'month'

  return (
    <div className="fin">
      <header className="fin-hd">
        <div>
          <h2>Finance</h2>
          <p>{snap?.period_label || 'Rolling household snapshot'}</p>
        </div>
        {data.updatedAt && (
          <div className="fin-updated">
            Updated {fmtDate(data.updatedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </div>
        )}
      </header>

      {fin.demo && (
        <div className="banner">
          <p>
            <strong>Sample figures.</strong> These numbers are made-up placeholders so the layout can be reviewed.
            They are not a real household. Connecting the Family Finance bot replaces them.
          </p>
        </div>
      )}

      <section className="panel fin-card">
        <div className="fin-switch" role="tablist" aria-label="Period">
          <button type="button" role="tab" aria-selected={active === 'month'} className={active === 'month' ? 'on' : ''}
            disabled={!hasMonth} onClick={() => setWhich('month')}>This month</button>
          <button type="button" role="tab" aria-selected={active === 'rolling'} className={active === 'rolling' ? 'on' : ''}
            disabled={!hasRolling} onClick={() => setWhich('rolling')}>Rolling 30 days</button>
        </div>
        <Snapshot snap={snap} currency={data.currency} />
      </section>

      <Trend periods={data.periods} currency={data.currency} />

      <div className="fin-split">
        <Items items={data.items} currency={data.currency} />
        <Notes notes={data.notes} />
      </div>
    </div>
  )
}
