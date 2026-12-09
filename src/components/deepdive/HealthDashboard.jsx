import { useBoard } from '../../lib/dash'
import { keyLabel } from '../../lib/ceoModel'
import { Card } from './DeepDive'

// Health Bot deep dive: a heart valve timeline and a current-ear-issue summary.
// Rows live in health_dashboard_entries (migration 09, medical data, gated).
// Nothing is filled in by this code: until Health Bot supplies its section the
// panels say so.

const TO_FILL = 'Health Bot to fill'

function Empty({ what }) {
  return (
    <div className="dd-empty">
      <strong>{TO_FILL}</strong>
      <span>{what}</span>
    </div>
  )
}

export default function HealthDashboard() {
  const st = useBoard('health-bot')
  if (st.status === 'loading') return <div className="center">Loading health data…</div>
  if (st.status === 'offline') return <p className="empty">No database connected in this build.</p>
  if (st.status === 'error') return <div className="err"><strong>Could not load health data.</strong> {st.error}</div>

  const entries = st.data?.entries || []
  const valve = entries.filter((e) => e.panel === 'heart_valve')
    .sort((a, b) => (a.happened_on || '9999').localeCompare(b.happened_on || '9999') || a.sort_order - b.sort_order)
  const ear = entries.filter((e) => e.panel === 'ear')
  const summary = ear.filter((e) => e.kind === 'summary')
  const rest = ear.filter((e) => e.kind !== 'summary')

  return (
    <div className="dd-body">
      <Card title="Heart valve history" sub="oldest first">
        {valve.length ? (
          <ol className="dd-tl">
            {valve.map((e) => (
              <li key={e.id}>
                <time>{e.happened_on ? keyLabel(e.happened_on, true) : (e.date_label || 'date to fill in')}</time>
                <div>
                  <strong>{e.title}</strong>{e.status && <> <span className="dd-st plan">{e.status}</span></>}
                  {e.detail && <p>{e.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
        ) : <Empty what="No heart valve history has been entered yet." />}
      </Card>

      <Card title="Current ear issue">
        {ear.length ? (
          <>
            {summary.map((e) => (
              <div key={e.id} className="dd-ear-sum">
                <strong>{e.title}</strong>
                {e.detail && <p>{e.detail}</p>}
              </div>
            ))}
            {rest.length > 0 && (
              <ul className="dd-kv">
                {rest.map((e) => (
                  <li key={e.id}><b>{e.title}</b>{e.detail && <span>{e.detail}</span>}{e.date_label && <small>{e.date_label}</small>}</li>
                ))}
              </ul>
            )}
          </>
        ) : <Empty what="No summary of the current ear issue has been entered yet." />}
      </Card>
    </div>
  )
}
