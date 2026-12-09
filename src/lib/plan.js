// Browser side of /api/plan (Goals, Schedules, Recurring, Renewables).
// Behind the password gate: a 401 fires the same 'cc-locked' event as the rest of the app.
import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'

async function call(init) {
  const r = await fetch('/api/plan', { credentials: 'same-origin', cache: 'no-store', ...init })
  let data = null
  try { data = await r.json() } catch { /* empty */ }
  if (r.status === 401) {
    window.dispatchEvent(new Event('cc-locked'))
    throw new Error('Locked. Enter the password again.')
  }
  if (!r.ok) throw new Error(data?.error || `Request failed (${r.status})`)
  return data?.data
}

const EMPTY = { goals: [], schedules: [], recurring: [], renewables: [], gaps: [] }

export function usePlan() {
  const [st, setSt] = useState({ status: hasSupabase ? 'loading' : 'offline', data: EMPTY, error: null })
  const load = useCallback(async () => {
    if (!hasSupabase) return
    try {
      const data = await call()
      setSt({ status: 'ready', data: { ...EMPTY, ...data }, error: null })
    } catch (e) {
      setSt((s) => ({ status: s.status === 'ready' ? 'ready' : 'error', data: s.data, error: e.message }))
    }
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, 60 * 1000)
    return () => clearInterval(t)
  }, [load])
  return { ...st, reload: load }
}

/** Run one fixed write operation, then refresh. Throws with a readable message. */
export async function planWrite(op, data) {
  return call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, data }) })
}
