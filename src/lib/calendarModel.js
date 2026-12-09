// Calendar maths for the daily / weekly / monthly / yearly views. Pure functions,
// no React, no network. Everything is a Chicago calendar-date key ('YYYY-MM-DD')
// and a local wall-clock time ('HH:MM'): a dentist visit is "9:00 AM in Texas"
// whatever timezone the phone is set to, so nothing here turns a date into an
// instant (see tz.js for the bug that avoids).

import { addDays, daysBetween } from './tz.js'

export const CATEGORIES = {
  dental:   { label: 'Dental',          color: '#1f8a8a' },
  medical:  { label: 'Medical / ENT',   color: '#b4322a' },
  vehicle:  { label: 'Vehicles',        color: '#8a5a00' },
  document: { label: 'Documents',       color: '#6a3fa0' },
  school:   { label: 'School',          color: '#1d4e89' },
  family:   { label: 'Family',          color: '#2f7d4f' },
  travel:   { label: 'Travel',          color: '#c4651b' },
  birthday: { label: 'Birthdays',       color: '#c2417a' },
  home:     { label: 'Home',            color: '#5b6b7c' },
  admin:    { label: 'Money / admin',   color: '#1b3a57' },
}
export const catInfo = (c) => CATEGORIES[c] || { label: c || 'Other', color: '#5b6b7c' }

const parts = (key) => key.split('-').map(Number)
const pad = (n) => String(n).padStart(2, '0')
export const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** 0 = Monday … 6 = Sunday, for a date key. */
export function weekdayMon(key) {
  const [y, m, d] = parts(key)
  return (new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() + 6) % 7
}

export const startOfWeek = (key) => addDays(key, -weekdayMon(key))
export const startOfMonth = (key) => key.slice(0, 8) + '01'
export function addMonths(key, n) {
  const [y, m, d] = parts(key)
  const t = y * 12 + (m - 1) + n
  const ny = Math.floor(t / 12), nm = (t % 12) + 1
  return keyOf(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}
export const addYears = (key, n) => addMonths(key, 12 * n)

/** Does this item land on this date? */
export function occursOn(item, key) {
  const start = item.start_date
  if (!start || key < start) return false
  if (item.recur_until && key > item.recur_until) return false
  if (item.recur === 'weekly') return weekdayMon(key) === weekdayMon(start)
  if (item.recur === 'yearly') return key.slice(5) === start.slice(5)
  const end = item.end_date && item.end_date >= start ? item.end_date : start
  return key <= end
}

const timeVal = (t) => (t ? t : '')

/** Items on one date: all-day first, then by time, then title. */
export function itemsOn(items, key) {
  return items
    .filter((i) => occursOn(i, key))
    .sort((a, b) => (timeVal(a.start_time) === timeVal(b.start_time)
      ? a.title.localeCompare(b.title)
      : (a.start_time ? 1 : 0) - (b.start_time ? 1 : 0) || timeVal(a.start_time).localeCompare(timeVal(b.start_time))))
}

/** Map of date key → items, for every day from a to b inclusive. */
export function itemsByDay(items, a, b) {
  const out = {}
  const n = daysBetween(a, b)
  for (let i = 0; i <= n; i += 1) {
    const k = addDays(a, i)
    const list = itemsOn(items, k)
    if (list.length) out[k] = list
  }
  return out
}

/** The six-or-fewer Monday-first weeks that cover a month, as arrays of date keys. */
export function monthGrid(key) {
  const first = startOfMonth(key)
  const [y, m] = parts(first)
  const last = keyOf(y, m, daysInMonth(y, m))
  let cur = startOfWeek(first)
  const weeks = []
  while (cur <= last) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(cur, i)))
    cur = addDays(cur, 7)
  }
  return weeks
}

export function fmtClock(t) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const ap = h >= 12 ? 'PM' : 'AM'
  return `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ''} ${ap}`
}

export function timeRange(item) {
  if (!item.start_time) return ''
  const a = fmtClock(item.start_time)
  return item.end_time ? `${a} – ${fmtClock(item.end_time)}` : a
}

const NAMES = {
  month: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  dow: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  dowLong: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
}
export const monthName = (m) => NAMES.month[m - 1]
export const DOW = NAMES.dow
export function longDate(key) {
  const [y, m, d] = parts(key)
  return `${NAMES.dowLong[weekdayMon(key)]}, ${monthName(m)} ${d}, ${y}`
}
export function shortDate(key) {
  const [, m, d] = parts(key)
  return `${NAMES.dow[weekdayMon(key)]} ${monthName(m).slice(0, 3)} ${d}`
}

/** Every item that happens in a year, once each (recurring ones listed once, with the next date). */
export function yearList(items, year) {
  const a = keyOf(year, 1, 1), b = keyOf(year, 12, 31)
  const rows = []
  for (const it of items) {
    if (it.recur) {
      // first occurrence inside the year
      let first = null
      for (let i = 0; i <= daysBetween(a, b) && !first; i += 1) {
        const k = addDays(a, i)
        if (occursOn(it, k)) first = k
      }
      if (first) rows.push({ item: it, key: first, repeats: it.recur })
    } else {
      const end = it.end_date && it.end_date >= it.start_date ? it.end_date : it.start_date
      if (end >= a && it.start_date <= b) rows.push({ item: it, key: it.start_date < a ? a : it.start_date, repeats: null })
    }
  }
  return rows.sort((x, y) => x.key.localeCompare(y.key) || (x.item.start_time || '').localeCompare(y.item.start_time || '') || x.item.title.localeCompare(y.item.title))
}

// ── Citizenship planning aid (nothing is stored) ─────────────────────────
// N-400: 5 years as a permanent resident, counted from the "resident since"
// date on the green card — not from the move to the US. USCIS lets you file
// up to 90 days before the 5 years are complete.
export function earliestN400(residentSince) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(residentSince || '')) return null
  const [y, m, d] = parts(residentSince)
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null
  const eligible = keyOf(y + 5, m, Math.min(d, daysInMonth(y + 5, m)))
  return { fiveYears: eligible, earliestFiling: addDays(eligible, -90) }
}

/** Add n months to a date key (passport planning windows etc.). */
export const minusMonths = (key, n) => addMonths(key, -n)
