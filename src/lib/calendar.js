// Calendar tab data. Behind the password gate the browser asks /api/calendar
// (signed cookie required). Without the gate it falls back to a signed-in
// Supabase read, and with no Supabase at all it shows a tiny sample so the
// layout can be reviewed. Read-only: nothing here writes.

import { useCallback, useEffect, useState } from 'react'
import { hasSupabase, supabase } from './backend'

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
  const err = new Error(body?.error || `Request failed (${r.status})`)
  err.fallback = r.status === 404 || r.status === 503
  throw err
}

async function viaSupabase() {
  if (!supabase) throw new Error('No database connected')
  const [items, gaps] = await Promise.all([
    supabase.from('calendar_items').select('*').is('archived_at', null).order('start_date'),
    supabase.from('calendar_gaps').select('*').is('archived_at', null).order('sort_order'),
  ])
  const error = items.error || gaps.error
  if (error) throw new Error(error.message)
  const hhmm = (t) => (t ? String(t).slice(0, 5) : null)
  return {
    items: (items.data || []).map((i) => ({ ...i, start_time: hhmm(i.start_time), end_time: hhmm(i.end_time) })),
    gaps: gaps.data || [],
  }
}

export function useCalendar() {
  const [st, setSt] = useState(() => (hasSupabase
    ? { status: 'loading', demo: false, error: null, items: [], gaps: [] }
    : { status: 'ready', demo: true, error: null, ...sampleCalendar() }))

  const load = useCallback(async () => {
    let data
    try {
      try { data = await viaApi() } catch (e) { if (e.fallback) data = await viaSupabase(); else throw e }
    } catch (e) {
      setSt({ status: 'error', demo: false, error: e.message, items: [], gaps: [] })
      return
    }
    setSt({ status: 'ready', demo: false, error: null, items: data.items || [], gaps: data.gaps || [] })
  }, [])

  useEffect(() => { if (hasSupabase) load() }, [load])
  return st
}
