// Pure helpers for the CEO overview and the deep-dive dashboards
// (no React / Supabase import, so node:test can load them).

const TZ = 'America/Chicago'
const DAY = 864e5

/** 'Dec 8, 4:26 PM CT' */
export function ctStamp(at) {
  if (!at) return null
  const d = new Date(at)
  const date = d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })
  const time = d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
  return `${date}, ${time} CT`
}

/** 'Dec 8' / 'Oct 13, 2026' for a YYYY-MM-DD key (no time zone shift). */
export function keyLabel(key, withYear = false) {
  if (!key) return ''
  const [y, m, d] = String(key).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}),
  })
}

export function ago(at, now = Date.now()) {
  if (!at) return ''
  const mins = Math.max(0, Math.round((now - new Date(at).getTime()) / 60000))
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`
  const d = Math.round(mins / 1440)
  return d === 1 ? 'yesterday' : `${d} days ago`
}

/** An open item that is waiting on Martin (names him, or is addressed to "you"). */
export const needsMartin = (text) => /\bMartin\b/.test(String(text || '')) || /\byou(r)?\b/i.test(String(text || ''))

const items = (b) => (Array.isArray(b.open_items) ? b.open_items : [])

/** Feed rows written by the one-off roster seed are not bot activity. */
export const isSeedRow = (u) => /^Mirrored into Command Centre \(roster seed/.test(String(u?.text || ''))

export const lastSeen = (bot, updates = []) => {
  let t = bot.last_update_at ? new Date(bot.last_update_at).getTime() : 0
  for (const u of updates) if (u.bot_id === bot.id && !isSeedRow(u)) t = Math.max(t, new Date(u.created_at).getTime() || 0)
  return t || null
}

/** Key-metrics strip for the CEO page. */
export function ceoMetrics(bots, updates = [], now = Date.now()) {
  const by = (pred) => bots.filter(pred).length
  const quiet = bots.filter((b) => { const t = lastSeen(b, updates); return !t || now - t > 7 * DAY })
  const recentUpdates = updates.filter((u) => !isSeedRow(u) && now - new Date(u.created_at).getTime() <= DAY)
  const recentBots = new Set([
    ...recentUpdates.map((u) => u.bot_id),
    ...bots.filter((b) => b.last_update_at && now - new Date(b.last_update_at).getTime() <= DAY).map((b) => b.id),
  ])
  const martin = []
  for (const b of bots) for (const t of items(b)) if (needsMartin(t)) martin.push({ bot: b, text: t })
  return {
    total: bots.length,
    active: by((b) => b.status === 'active' || b.status === 'new'),
    watch: by((b) => b.status === 'watch'),
    stopped: by((b) => b.status === 'halted' || b.status === 'paused'),
    quiet: quiet.length,
    quietIds: new Set(quiet.map((b) => b.id)),
    open: bots.reduce((t, b) => t + (b.open_count || 0), 0),
    martin,
    martinBots: new Set(martin.map((m) => m.bot.id)).size,
    updates24: recentUpdates.length,
    bots24: recentBots.size,
  }
}

// ── deep-dive helpers ──
export const WINDOWS = [
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
  { id: 'all', label: 'All', days: null },
]

/** Chicago date key of an instant. */
export const todayKey = (at = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(at)

export function addDaysKey(key, n) {
  const [y, m, d] = key.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d, 12) + n * DAY)
  return t.toISOString().slice(0, 10)
}

/** Rows whose date (field) falls inside the window ending today. */
export function inWindow(rows, field, windowId, today = todayKey()) {
  const w = WINDOWS.find((x) => x.id === windowId) || WINDOWS[2]
  if (!w.days) return rows
  const from = addDaysKey(today, -(w.days - 1))
  return rows.filter((r) => String(r[field]).slice(0, 10) >= from && String(r[field]).slice(0, 10) <= today)
}

export const series = (metrics, metric) => metrics
  .filter((m) => m.metric === metric)
  .map((m) => ({ x: String(m.measured_on).slice(0, 10), y: Number(m.value), note: m.note, source: m.source }))
  .sort((a, b) => a.x.localeCompare(b.x))

export function stats(points) {
  if (!points.length) return null
  const ys = points.map((p) => p.y)
  const avg = ys.reduce((a, b) => a + b, 0) / ys.length
  const first = points[0]; const last = points[points.length - 1]
  return { n: ys.length, avg, min: Math.min(...ys), max: Math.max(...ys), first, last, change: last.y - first.y }
}

export const mmss = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`)
export const hm = (min) => (min == null ? '—' : `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`)

/** Check-ins due on or before today (active only), then upcoming. */
export function splitCheckins(checkins, today = todayKey()) {
  const active = checkins.filter((c) => c.active)
  const due = active.filter((c) => c.next_due && String(c.next_due) <= today)
  const upcoming = active.filter((c) => !c.next_due || String(c.next_due) > today)
  return { due, upcoming, done: checkins.filter((c) => !c.active) }
}
