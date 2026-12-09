// Finance tab data. With Supabase, signed-in members read the tables the
// Family Finance bot fills (migration 03). Without it, the tab shows the
// synthetic sample so the layout can be reviewed.

import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'
import { db as supabase } from './gateClient'
import { presentFinance, sampleDigest } from '../../scripts/sync-finance/model.mjs'

const TABLES = ['finance_snapshots', 'finance_periods', 'finance_items', 'finance_notes']

function demoState() {
  return {
    status: 'ready',
    demo: true,
    error: null,
    data: presentFinance(sampleDigest()),
  }
}

export function useFinance() {
  const [st, setSt] = useState(() => (hasSupabase
    ? { status: 'loading', demo: false, error: null, data: null }
    : demoState()))

  const load = useCallback(async () => {
    if (!supabase) return
    const [snapshots, periods, items, notes] = await Promise.all([
      supabase.from('finance_snapshots').select('*').is('archived_at', null),
      supabase.from('finance_periods').select('*').is('archived_at', null).order('sort_order'),
      supabase.from('finance_items').select('*').is('archived_at', null).order('sort_order'),
      supabase.from('finance_notes').select('*').is('archived_at', null).order('pinned', { ascending: false }),
    ])
    const error = snapshots.error || periods.error || items.error || notes.error
    if (error) {
      setSt({ status: 'error', demo: false, data: null, error: error.message })
      return
    }
    setSt({
      status: 'ready',
      demo: false,
      error: null,
      data: presentFinance({
        snapshots: snapshots.data || [],
        periods: periods.data || [],
        items: items.data || [],
        notes: notes.data || [],
      }),
    })
  }, [])

  useEffect(() => { if (hasSupabase) load() }, [load])

  useEffect(() => {
    if (!supabase) return undefined
    let t = null
    const kick = () => { clearTimeout(t); t = setTimeout(load, 400) }
    const ch = supabase.channel('finance-feed')
    TABLES.forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, kick))
    ch.subscribe()
    return () => { clearTimeout(t); supabase.removeChannel(ch) }
  }, [load])

  return st
}
