// Browser side of /api/dash (per-bot deep-dive data). Behind the password
// gate: a 401 fires the same 'cc-locked' event the rest of the app uses.
import { useCallback, useEffect, useState } from 'react'
import { hasSupabase } from './backend'

async function call(url, init) {
  const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init })
  let data = null
  try { data = await r.json() } catch { /* empty */ }
  if (r.status === 401) {
    window.dispatchEvent(new Event('cc-locked'))
    throw new Error('Locked. Enter the password again.')
  }
  if (!r.ok) throw new Error(data?.error || `Request failed (${r.status})`)
  return data?.data
}

export function useBoard(board) {
  const [st, setSt] = useState({ status: hasSupabase ? 'loading' : 'offline', data: null, error: null })
  const load = useCallback(async () => {
    if (!hasSupabase) return
    try {
      const data = await call(`/api/dash?board=${encodeURIComponent(board)}`)
      setSt({ status: 'ready', data, error: null })
    } catch (e) {
      setSt((s) => ({ status: s.data ? 'ready' : 'error', data: s.data, error: e.message }))
    }
  }, [board])
  useEffect(() => { load() }, [load])
  return { ...st, reload: load }
}

export const answerCheckin = (checkin, answer) => call('/api/dash', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ board: 'career', action: 'answer', checkin, answer }),
})
