// Access state for the password gate. The password is checked on the server
// (/api/gate); on success the browser gets a signed httpOnly cookie for 30
// days, so this module only asks the server whether the cookie is valid.
//
// status: local     — no Supabase configured (localStorage demo mode)
//         loading   — asking the server
//         signed-out — show the password screen
//         member    — unlocked

import { useSyncExternalStore } from 'react'
import { supabase } from './backend'
import { gateStatus, gateLock } from './gateClient'

let auth = { status: supabase ? 'loading' : 'local', email: null, error: null }
const listeners = new Set()
const set = (patch) => { auth = { ...auth, ...patch }; listeners.forEach((fn) => fn()) }

export const useAuth = () => useSyncExternalStore(
  (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
  () => auth,
)

export async function refreshGate() {
  if (!supabase) return
  const ok = await gateStatus()
  set({ status: ok ? 'member' : 'signed-out' })
}

if (supabase && typeof window !== 'undefined') {
  refreshGate()
  window.addEventListener('cc-locked', () => set({ status: 'signed-out' }))
}

export const signOut = () => gateLock()
