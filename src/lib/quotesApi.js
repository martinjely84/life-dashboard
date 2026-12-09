// Browser side of /api/plan?board=quotes|affirmations (same gate as src/lib/plan.js).
import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'

async function call(board, init) {
  const r = await fetch(`/api/plan${init?.method === 'POST' ? '' : `?board=${board}`}`,
    { credentials: 'same-origin', cache: 'no-store', ...init })
  let data = null
  try { data = await r.json() } catch { /* empty */ }
  if (r.status === 401) {
    window.dispatchEvent(new Event('cc-locked'))
    throw new Error('Locked. Enter the password again.')
  }
  if (!r.ok) throw new Error(data?.error || `Request failed (${r.status})`)
  return data?.data
}

export function useEntries(board) {
  const [st, setSt] = useState({ status: hasSupabase ? 'loading' : 'offline', items: [], error: null })
  const load = useCallback(async () => {
    if (!hasSupabase) return
    try {
      const data = await call(board)
      setSt({ status: 'ready', items: data?.items || [], error: null })
    } catch (e) {
      setSt((s) => ({ status: s.status === 'ready' ? 'ready' : 'error', items: s.items, error: e.message }))
    }
  }, [board])
  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, 60 * 1000)
    return () => clearInterval(t)
  }, [load])
  return { ...st, reload: load }
}

export const entriesWrite = (op, data) => call('quotes', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, data }),
})
