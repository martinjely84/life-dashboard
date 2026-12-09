import { useMemo, useState } from 'react'
import { useBoard } from '../../lib/dash'
import { WINDOWS, inWindow, series, stats, mmss, hm, todayKey, addDaysKey, keyLabel } from '../../lib/ceoModel'
import { Card, NotConnected } from './DeepDive'
import { LineChart } from './Charts'

// Personal Trainer deep dive. Plots only stored readings (health_metrics /
// training_sessions, migration 07). Nothing is estimated: a metric with no
// readings shows a "not connected" state instead of a chart.

const KIND = { bike: 'Bike', weights: 'Weights', boxing: 'Boxing', walk: 'Walk', cardio: 'Cardio', other: 'Session' }
const SRC = { garmin: 'Garmin', apple_health: 'Apple Health', manual: 'Manual', bot_transcript: 'Bot notes' }

export default function TrainerDashboard() {
  const st = useBoard('personal-trainer')
  const [win, setWin] = useState('90d')
  const today = todayKey()
  const w = WINDOWS.find((x) => x.id === win)

  const all = st.data || { metrics: [], sessions: [] }
  const metrics = useMemo(() => inWindow(all.metrics || [], 'measured_on', win, today), [all.metrics, win, today])
  const sessions = useMemo(() => inWindow(all.sessions || [], 'session_on', win, today), [all.sessions, win, today])

  if (st.status === 'loading') return <div className="center">Loading fitness data…</div>
  if (st.status === 'offline') return <p className="empty">No database connected in this build.</p>
  if (st.status === 'error') return <div className="err"><strong>Could not load fitness data.</strong> {st.error}</div>

  const allKeys = [...(all.metrics || []).map((m) => m.measured_on), ...(all.sessions || []).map((s) => s.session_on)].map((k) => String(k).slice(0, 10)).sort()
  const firstKey = allKeys[0] || today
  const latestKey = allKeys[allKeys.length - 1]
  const range = [w.days ? addDaysKey(today, -(w.days - 1)) : firstKey, today]

  const bikeAll = (all.sessions || []).filter((s) => s.kind === 'bike' && Number(s.distance_mi) === 10 && s.duration_s)
  const bike = sessions.filter((s) => s.kind === 'bike' && Number(s.distance_mi) === 10 && s.duration_s)
  const best = bikeAll.reduce((b, s) => (!b || s.duration_s < b.duration_s ? s : b), null)
  const lastBike = bikeAll[bikeAll.length - 1]
  const rhr = series(metrics, 'resting_hr')
  const sleepMin = series(metrics, 'sleep_minutes')
  const sleepScore = series(metrics, 'sleep_score')
  const kcal = [...series(metrics, 'active_kcal'), ...series(metrics, 'total_kcal')]
  const sessHr = sessions.filter((s) => s.avg_hr || s.peak_hr)
  const peaks = sessHr.filter((s) => s.peak_hr).map((s) => ({ x: String(s.session_on).slice(0, 10), y: s.peak_hr, note: s.title }))
  const rs = stats(rhr); const ss = stats(sleepMin); const sc = stats(sleepScore)
  const weight = series(all.metrics || [], 'weight_lb').pop()
  const empty = !metrics.length && !sessions.length

  return (
    <div className="dd-body">
      <div className="dd-bar">
        <div className="dd-win">
          {WINDOWS.map((x) => <button key={x.id} className={win === x.id ? 'on' : ''} onClick={() => setWin(x.id)}>{x.label}</button>)}
        </div>
        <span className="dd-note">{latestKey ? `Latest reading ${keyLabel(latestKey, true)}` : 'No readings stored yet'}</span>
      </div>

      {empty && (
        <p className="dd-warn">
          No readings in the last {w.label}. The last stored reading is from {latestKey ? keyLabel(latestKey, true) : '—'}, because no
          Apple Health or Garmin feed is connected yet. Try “All”.
        </p>
      )}

      <div className="dd-tiles">
        <Tile label="Best 10 mi bike" value={best ? mmss(best.duration_s) : '—'} sub={best ? `${keyLabel(best.session_on, true)}${best.location ? ` · ${best.location}` : ''}` : 'no bike times yet'} />
        <Tile label="Latest 10 mi" value={lastBike ? mmss(lastBike.duration_s) : '—'} sub={lastBike ? `${keyLabel(lastBike.session_on, true)}${lastBike.room_temp_f ? ` · ${lastBike.room_temp_f}°F room` : ''}` : ''} />
        <Tile label={`Resting HR (${w.label})`} value={rs ? `${Math.round(rs.avg)} bpm` : '—'} sub={rs ? `${rs.n} readings · ${rs.min}–${rs.max}` : 'no readings in window'} />
        <Tile label={`Sleep (${w.label})`} value={ss ? hm(ss.avg) : '—'} sub={ss ? `avg of ${ss.n} nights${sc ? ` · score ${Math.round(sc.avg)}` : ''}` : 'no readings in window'} />
        <Tile label="Calories burnt" value="—" sub="not connected yet" muted />
        <Tile label="Weight" value={weight ? `${weight.y} lb` : '—'} sub={weight ? `${keyLabel(weight.x, true)} · self-reported` : 'not recorded'} />
      </div>

      <div className="dd-grid2">
        <Card title="Training records" sub="10 miles on the HOTWORX bike, lower is better">
          {bike.length
            ? <LineChart points={bike.map((s) => ({ x: String(s.session_on).slice(0, 10), y: s.duration_s, note: s.room_temp_f ? `${s.room_temp_f}°F` : s.note }))} range={range} yFmt={mmss} invert refY={1800} refLabel="30:00" />
            : <p className="empty">No bike times in this window.{bikeAll.length ? ' Try “All”.' : ''}</p>}
          <table className="dd-table">
            <thead><tr><th>Date</th><th>Session</th><th>Time</th><th>HR avg / peak</th><th>Source</th></tr></thead>
            <tbody>
              {[...sessions].reverse().map((s) => (
                <tr key={s.id}>
                  <td>{keyLabel(s.session_on, true)}</td>
                  <td>{KIND[s.kind] || s.kind}: {s.title}{s.note ? <small>{s.note}</small> : null}</td>
                  <td>{s.duration_s ? (s.duration_s >= 3600 ? hm(s.duration_s / 60) : mmss(s.duration_s)) : '—'}</td>
                  <td>{s.avg_hr || '—'} / {s.peak_hr || '—'}</td>
                  <td>{SRC[s.source] || s.source}</td>
                </tr>
              ))}
              {!sessions.length && <tr><td colSpan="5" className="empty">No sessions in this window.</td></tr>}
            </tbody>
          </table>
        </Card>

        <Card title="Calories burnt" sub="active and total energy">
          {kcal.length
            ? <LineChart points={kcal} range={range} unit=" kcal" />
            : <NotConnected what="No calorie readings have ever been stored. HOTWORX shows calories only in its phone app, and Garmin calories were not read."
                how="Fills in once Apple Health (Active Energy) or Garmin daily summaries feed health_metrics." />}
        </Card>

        <Card title="Heart rate" sub="resting, plus session average / peak">
          {rhr.length
            ? <LineChart points={rhr} range={range} unit=" bpm" yFmt={(v) => Math.round(v)} />
            : <p className="empty">No resting heart-rate readings in this window.</p>}
          {rs && <p className="dd-trend">Resting HR {rs.first.y} → {rs.last.y} bpm ({keyLabel(rs.first.x)} to {keyLabel(rs.last.x)})</p>}
          {peaks.length > 0 && (
            <>
              <h5>Session peaks <small>keep around 170 or below</small></h5>
              <LineChart points={peaks} range={range} unit=" bpm" yFmt={(v) => Math.round(v)} refY={170} refLabel="170 cap" height={120} />
            </>
          )}
        </Card>

        <Card title="Sleep" sub="duration and Garmin sleep score">
          {sleepMin.length
            ? <LineChart points={sleepMin} range={range} yFmt={(v) => hm(v)} />
            : <p className="empty">No sleep durations in this window.</p>}
          {sleepScore.length > 0 && (
            <>
              <h5>Sleep score</h5>
              <LineChart points={sleepScore} range={range} yFmt={(v) => Math.round(v)} height={110} />
            </>
          )}
        </Card>
      </div>

      <Card title="Training profile" sub="from Personal Trainer">
        <ul className="dd-list">
          <li>HOTWORX hot-room bike (Keiser M3, 128°F): 10 miles, target under 30:00</li>
          <li>Upper-body / full-body weights on Fridays at Planet Fitness; no leg training</li>
          <li>Boxing bag rounds plus abs</li>
          <li>Fasting regime; electrolytes and creatine in the morning</li>
          <li>Heart-rate rule: keep session peaks around 170 or below, stop on any warning sign</li>
        </ul>
      </Card>
    </div>
  )
}

function Tile({ label, value, sub, muted }) {
  return (
    <div className={`dd-tile${muted ? ' muted' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  )
}
