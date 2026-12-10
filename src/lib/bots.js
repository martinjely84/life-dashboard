// CEO roster data. With Supabase, signed-in members read the `bots` and
// `bot_updates` tables the box Command Centre fills (migration 04). Without
// it, the CEO page shows a synthetic sample so the layout can be reviewed.
// Read-only: nothing here writes.

import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'
import { db as supabase } from './gateClient'
import { sampleBots } from './botsModel'

export { LANE_ORDER, STATUS, groupByLane, botsForDomain, sampleBots } from './botsModel'


export function useBots() {
  const [st, setSt] = useState(() => (hasSupabase
    ? { status: 'loading', demo: false, error: null, bots: [], updates: [] }
    : { status: 'ready', demo: true, error: null, ...sampleBots() }))

  const load = useCallback(async () => {
    if (!supabase) return
    const [bots, updates] = await Promise.all([
      supabase.from('bots').select('*').is('archived_at', null).order('sort_order'),
      supabase.from('bot_updates').select('*').is('archived_at', null).order('created_at', { ascending: false }).limit(1200),
    ])
    const error = bots.error || updates.error
    if (error) { setSt({ status: 'error', demo: false, error: error.message, bots: [], updates: [] }); return }
    setSt({ status: 'ready', demo: false, error: null, bots: bots.data || [], updates: updates.data || [] })
  }, [])

  useEffect(() => { if (hasSupabase) load() }, [load])

  useEffect(() => {
    if (!supabase) return undefined
    let t = null
    const kick = () => { clearTimeout(t); t = setTimeout(load, 400) }
    const ch = supabase.channel('bots-feed')
    ;['bots', 'bot_updates'].forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, kick))
    ch.subscribe()
    return () => { clearTimeout(t); supabase.removeChannel(ch) }
  }, [load])

  return st
}

