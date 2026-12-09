// Pure helpers for Habits, Goals, Schedules, Recurring and Renewables.
// Dates are Chicago calendar keys ('YYYY-MM-DD'), never instants (see tz.js).
import { addDays, daysBetween, dateKey } from './tz.js'

export const today = () => dateKey()

// ── Habits: periods in America/Chicago ────────────────────────────────
const noon = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)) }

/** Monday of the week containing key. */
export const weekStart = (key) => addDays(key, -((noon(key).getUTCDay() + 6) % 7))

export function periodKey(key, cadence) {
  if (cadence === 'monthly') return key.slice(0, 7)
  if (cadence === 'weekly') return `W${weekStart(key)}`
  return key
}

/** The day before the current period began, then a date inside the previous period. */
export function previousPeriodKey(key, cadence) {
  if (cadence === 'monthly') {
    const [y, m] = key.split('-').map(Number)
    const py = m === 1 ? y - 1 : y
    const pm = m === 1 ? 12 : m - 1
    return `${py}-${String(pm).padStart(2, '0')}-01`
  }
  if (cadence === 'weekly') return addDays(key, -7)
  return addDays(key, -1)
}

export const habitDone = (h, now = today()) => {
  if (!h.last_done) return false
  const c = h.cadence || 'daily'
  return periodKey(h.last_done, c) === periodKey(now, c)
}

/** Streak as it should read now: it survives only if done this period or last period. */
export function habitStreak(h, now = today()) {
  if (!h.last_done || !h.streak) return 0
  const c = h.cadence || 'daily'
  if (habitDone(h, now)) return h.streak
  return periodKey(h.last_done, c) === periodKey(previousPeriodKey(now, c), c) ? h.streak : 0
}

/** The patch to store when Martin ticks / unticks a habit. */
export function habitTogglePatch(h, now = today()) {
  const c = h.cadence || 'daily'
  const prev = previousPeriodKey(now, c)
  if (habitDone(h, now)) {
    const streak = Math.max(0, (h.streak || 0) - 1)
    return { last_done: streak > 0 ? prev : null, streak }
  }
  const continues = h.last_done && periodKey(h.last_done, c) === periodKey(prev, c)
  return { last_done: now, streak: continues ? (h.streak || 0) + 1 : 1 }
}

export const PERIOD_WORD = { daily: 'today', weekly: 'this week', monthly: 'this month' }
export const STREAK_UNIT = { daily: 'day', weekly: 'week', monthly: 'month' }

// ── Goals ─────────────────────────────────────────────────────────────
export function fmtValue(v, unit) {
  if (v == null || v === '') return '–'
  const n = Number(v)
  if (unit === 'mm:ss') {
    const s = Math.round(n)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100)
}

/** '26:30' → 1590 for mm:ss goals; plain numbers otherwise; '' → null. */
export function parseValue(text, unit) {
  const t = String(text ?? '').trim()
  if (!t) return null
  if (unit === 'mm:ss') {
    const m = t.match(/^(\d+):([0-5]?\d)$/)
    if (m) return Number(m[1]) * 60 + Number(m[2])
    return Number.isFinite(Number(t)) ? Number(t) : NaN
  }
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}

/** 0–100, or null when the goal has no target yet. Works for "lower is better" goals. */
export function goalProgress(g) {
  if (g.target_value == null || g.current_value == null) return g.target_value == null ? null : 0
  const target = Number(g.target_value)
  const cur = Number(g.current_value)
  const start = g.start_value == null ? (g.direction === 'down' ? cur : 0) : Number(g.start_value)
  const span = g.direction === 'down' ? start - target : target - start
  if (span <= 0) return cur === target ? 100 : (g.direction === 'down' ? (cur <= target ? 100 : 0) : (cur >= target ? 100 : 0))
  const done = g.direction === 'down' ? start - cur : cur - start
  return Math.max(0, Math.min(100, Math.round((done / span) * 100)))
}

// ── Renewables ────────────────────────────────────────────────────────
export const RENEW_WINDOW_DAYS = 60

/** { days, level } level: overdue | soon | later | settled */
export function renewalState(r, now = today()) {
  const days = daysBetween(now, r.renew_on)
  if (r.status === 'renewed') return { days, level: 'settled' }
  if (days < 0 || r.status === 'lapsed') return { days, level: 'overdue' }
  if (days <= RENEW_WINDOW_DAYS) return { days, level: 'soon' }
  return { days, level: 'later' }
}

export const sortRenewables = (list) => [...list].sort((a, b) =>
  a.renew_on.localeCompare(b.renew_on) || a.item.localeCompare(b.item))

export function daysLabel(days) {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return '1 day overdue'
  return days < 0 ? `${-days} days overdue` : days < 90 ? `in ${days} days` : `in ${Math.round(days / 30.4)} months`
}

// ── Recurring: mirror of plan_write('recurring_done') ────────────────
export function rollNext(task, now = today()) {
  const base = !task.next_due || task.next_due <= now ? now : task.next_due
  switch (task.cadence) {
    case 'daily': return addDays(base, 1)
    case 'weekly': return addDays(base, 7)
    case 'biweekly': return addDays(base, 14)
    case 'monthly': {
      const [y, m, d] = base.split('-').map(Number)
      const ny = m === 12 ? y + 1 : y
      const nm = m === 12 ? 1 : m + 1
      const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
      return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
    }
    default: return task.every_days ? addDays(base, Number(task.every_days)) : null
  }
}

export const CADENCE_LABEL = { daily: 'Daily', weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', custom: 'Custom' }
export const recurringCadence = (t) => t.cadence_text || (t.cadence === 'custom' && t.every_days ? `Every ${t.every_days} days` : CADENCE_LABEL[t.cadence] || t.cadence)

export function dueLevel(next_due, now = today()) {
  if (!next_due) return { days: null, level: 'none' }
  const days = daysBetween(now, next_due)
  return { days, level: days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 7 ? 'soon' : 'later' }
}

// ── Schedules ─────────────────────────────────────────────────────────
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function scheduleWhen(s) {
  const t = s.start_time ? clock(s.start_time) : ''
  const d = noon(s.start_date)
  if (s.cadence_text && !s.recur) return [s.cadence_text, t].filter(Boolean).join(' · ')
  if (s.recur === 'weekly') return `Every ${WD[d.getUTCDay()]}${t ? ` ${t}` : ''}`
  if (s.recur === 'yearly') return `Every ${d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' })}`
  return [s.cadence_text, t].filter(Boolean).join(' · ') || 'One-off'
}
export function clock(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  const ap = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 || 12
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${ap} CT`
}

/** '2027-04-28' → '28 Apr 2027' */
export const fmtDate = (key) => (key ? new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : '–')
