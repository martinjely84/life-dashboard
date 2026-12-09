// Browser side of the password gate. Data goes through /api/db (which needs
// the signed password cookie); the TV device link keeps talking to Supabase
// directly through board_snapshot(token).
//
// `db` copies the small part of the supabase-js API the app uses, so the
// call sites did not have to change:
//   db.from(t).select(cols).eq(..).is(..).order(..).limit(..).maybeSingle()
//   db.from(t).insert(rows) / .upsert(rows) / .update(patch).eq(..) / .delete().eq(..)
//   db.rpc(fn, args)
//   db.channel(name).on('postgres_changes', …, cb).subscribe()   → polling


const POLL_MS = 30 * 1000

async function post(url, payload, method = 'POST') {
  const r = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  })
  let data = null
  try { data = await r.json() } catch { /* empty */ }
  return { ok: r.ok, status: r.status, data }
}

async function run(req) {
  try {
    const r = await post('/api/db', req)
    if (r.status === 401) {
      window.dispatchEvent(new Event('cc-locked'))
      return { data: null, error: { message: 'Locked. Enter the password again.' } }
    }
    if (!r.ok) return { data: null, error: { message: r.data?.error || `Request failed (${r.status})` } }
    return { data: r.data?.data ?? null, error: null }
  } catch (e) {
    return { data: null, error: { message: e.message || 'Network error' } }
  }
}

class Query {
  constructor(table) {
    this.req = { table, filters: [], order: [] }
  }

  select(columns = '*') { this.req.op = this.req.op || 'select'; this.req.columns = columns; return this }
  insert(rows) { this.req.op = 'insert'; this.req.rows = Array.isArray(rows) ? rows : [rows]; return this }
  upsert(rows) { this.req.op = 'upsert'; this.req.rows = Array.isArray(rows) ? rows : [rows]; return this }
  update(patch) { this.req.op = 'update'; this.req.patch = patch; return this }
  delete() { this.req.op = 'delete'; return this }

  eq(col, val) { this.req.filters.push({ col, op: 'eq', val }); return this }
  is(col, val) { this.req.filters.push({ col, op: 'is', val }); return this }
  order(col, opts = {}) { this.req.order.push({ col, asc: opts.ascending !== false }); return this }
  limit(n) { this.req.limit = n; return this }
  maybeSingle() { this.req.single = 'maybe'; return this }

  then(resolve, reject) { return run(this.req).then(resolve, reject) }
}

const listeners = new Set()
const kick = () => listeners.forEach((fn) => { try { fn() } catch { /* ignore */ } })
if (typeof window !== 'undefined') {
  setInterval(() => { if (document.visibilityState === 'visible') kick() }, POLL_MS)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick() })
}

export const db = {
  from: (table) => new Query(table),
  rpc: (fn, args = {}) => {
    // The TV's own device link is checked inside board_snapshot(); no password needed.
    if (fn === 'board_snapshot') return import('./backend').then(({ supabase }) => supabase.rpc(fn, args))
    return run({ op: 'rpc', fn, args })
  },
  channel: () => {
    const cbs = []
    const ch = {
      on(_type, _filter, cb) { cbs.push(cb); return ch },
      subscribe() { cbs.forEach((cb) => listeners.add(cb)); return ch },
      _cbs: cbs,
    }
    return ch
  },
  removeChannel: (ch) => { ch?._cbs?.forEach((cb) => listeners.delete(cb)) },
}

// ── password screen ──────────────────────────────────────────────────
export async function gateStatus() {
  try {
    const r = await fetch('/api/gate', { credentials: 'same-origin', cache: 'no-store' })
    if (!r.ok) return false
    return Boolean((await r.json()).unlocked)
  } catch { return false }
}

export async function gateUnlock(password) {
  const r = await post('/api/gate', { password })
  if (r.ok && r.data?.unlocked) return { ok: true }
  return { ok: false, error: r.data?.error || (r.status === 503 ? 'The password gate is not set up on the server yet.' : 'Wrong password') }
}

export async function gateLock() {
  await post('/api/gate', null, 'DELETE')
  window.location.reload()
}
