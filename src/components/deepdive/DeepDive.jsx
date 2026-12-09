import '../../dashboards.css'
import { Suspense } from 'react'
import { DEEP_DIVES } from './registry'

// Shared frame for a bot's deep-dive module: title, data-source status,
// then the module itself. Renders nothing for bots without a module.
const STATE = { ok: 'Connected', partial: 'Partial', missing: 'Not connected' }

export default function DeepDive({ bot }) {
  const dd = DEEP_DIVES[bot.id]
  if (!dd) return null
  const Module = dd.load
  return (
    <section className="dd">
      <div className="dd-hd">
        <div>
          <h3>{dd.title}</h3>
          <p>{dd.blurb}</p>
        </div>
        <ul className="dd-src">
          {dd.sources.map((s) => (
            <li key={s.name} className={`dd-s-${s.state}`} title={s.note}>
              <i />{s.name}<small>{STATE[s.state]}</small>
            </li>
          ))}
        </ul>
      </div>
      <Suspense fallback={<div className="center">Loading dashboard…</div>}>
        <Module bot={bot} sources={dd.sources} />
      </Suspense>
      <div className="sl dd-desk">Desk status</div>
    </section>
  )
}

export function Card({ title, sub, children, className = '' }) {
  return (
    <section className={`panel dd-card ${className}`}>
      <h4>{title}{sub && <small>{sub}</small>}</h4>
      {children}
    </section>
  )
}

export function NotConnected({ what, how }) {
  return (
    <div className="dd-empty">
      <strong>Not connected yet</strong>
      <span>{what}</span>
      {how && <small>{how}</small>}
    </div>
  )
}
