// Calendar tab data. The browser asks /api/calendar, which needs the signed
// password cookie and reads through public.calendar_query() with the server
// key (migration 06). With no Supabase configured at all it shows a tiny
// sample so the layout can be reviewed. Read-only: nothing here writes.

import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'

export function sampleCalendar() {
  return {
    items: [
      { id: 's1', title: 'Sample: dentist visit', who: 'Sample', category: 'dental', kind: 'event', start_date: '2026-12-15', start_time: '09:00', end_time: '10:00', source: 'sample' },
      { id: 's2', title: 'Sample: passport expires', who: 'Sample', category: 'document', kind: 'expiry', start_date: '2027-04-28', source: 'sample' },
    ],
    gaps: [{ id: 'g1', group_name: 'Sample', who: 'Sample', field: 'Sample missing field', note: 'Sample data - no database connected.', status: 'unknown' }],
  }
}

async function viaApi() {
  const r = await fetch('/api/calendar', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
  let body = null
  try { body = await r.json() } catch { /* empty */ }
  if (r.status === 401) { window.dispatchEvent(new Event('cc-locked')); throw new Error('Locked. Enter the password again.') }
  if (r.ok && body?.data) return body.data
  throw new Error(body?.error || `Request failed (${r.status})`)
}

export function useCalendar() {
  const [st, setSt] = useState(() => (hasSupabase
    ? { status: 'loading', demo: false, error: null, items: [], gaps: [] }
    : { status: 'ready', demo: true, error: null, ...sampleCalendar() }))

  const load = useCallback(async () => {
    let data
    try { data = await viaApi() } catch (e) {
      setSt((cur) => (cur.status === 'ready' ? cur : { status: 'error', demo: false, error: e.message, items: [], gaps: [] }))
      return
    }
    setSt({ status: 'ready', demo: false, error: null, items: data.items || [], gaps: data.gaps || [] })
  }, [])

  useEffect(() => {
    if (!hasSupabase) return undefined
    load()
    const t = setInterval(load, 60 * 1000) // no realtime behind the gate; poll
    return () => clearInterval(t)
  }, [load])
  return st
}
