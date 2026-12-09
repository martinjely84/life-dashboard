// Browser side of /api/plan?board=projects (Projects & Ideas tab). Same gate
// and 'cc-locked' behaviour as src/lib/plan.js.
import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'

async function call(init) {
  const r = await fetch(`/api/plan${init?.method === 'POST' ? '' : '?board=projects'}`,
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

export function useProjects() {
  const [st, setSt] = useState({ status: hasSupabase ? 'loading' : 'offline', items: [], error: null })
  const load = useCallback(async () => {
    if (!hasSupabase) return
    try {
      const data = await call()
      setSt({ status: 'ready', items: data?.items || [], error: null })
    } catch (e) {
      setSt((s) => ({ status: s.status === 'ready' ? 'ready' : 'error', items: s.items, error: e.message }))
    }
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, 60 * 1000)
    return () => clearInterval(t)
  }, [load])
  return { ...st, reload: load }
}

export const projectsWrite = (op, data) => call({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, data }),
})

