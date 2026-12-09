// Password gate, server side only. Nothing here reaches the browser bundle.
//
//   DASHBOARD_PASSWORD  the password typed on the password screen
//   DASHBOARD_GATE_KEY  long random server key; the database stores only its
//                       SHA-256 (gate_keys) and checks it in gate_query()
//
// The cookie is "v1.<expiry ms>.<hmac>", signed with an HMAC key derived from
// DASHBOARD_GATE_KEY, so it cannot be forged without the server key and it
// stops working if the server key is rotated.
import crypto from 'node:crypto'

export const COOKIE = 'cc_gate'
export const MAX_AGE_S = 30 * 24 * 3600

const gateKey = () => process.env.DASHBOARD_GATE_KEY || ''
const password = () => process.env.DASHBOARD_PASSWORD || ''

export const configured = () => gateKey().length >= 32 && password().length > 0

const hmacKey = () => crypto.createHmac('sha256', gateKey()).update('cc-gate-cookie-v1').digest()
const sign = (payload) => crypto.createHmac('sha256', hmacKey()).update(payload).digest('base64url')

export function makeToken(now = Date.now()) {
  const payload = `v1.${now + MAX_AGE_S * 1000}`
  return `${payload}.${sign(payload)}`
}

export function tokenValid(token, now = Date.now()) {
  if (!configured() || typeof token !== 'string') return false
  const m = token.match(/^v1\.(\d{10,16})\.([A-Za-z0-9_-]{43})$/)
  if (!m) return false
  const want = Buffer.from(sign(`v1.${m[1]}`))
  const got = Buffer.from(m[2])
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return false
  return Number(m[1]) > now
}

export function passwordOk(given) {
  if (!configured() || typeof given !== 'string') return false
  const a = crypto.createHash('sha256').update(given).digest()
  const b = crypto.createHash('sha256').update(password()).digest()
  return crypto.timingSafeEqual(a, b)
}

export function readCookie(req, name = COOKIE) {
  const raw = req.headers?.cookie || ''
  for (const part of raw.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

export const unlocked = (req) => tokenValid(readCookie(req))

export function cookieHeader(token, maxAge = MAX_AGE_S) {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}

// Same-origin check for POSTs (defence in depth on top of SameSite=Lax).
export function sameOrigin(req) {
  const origin = req.headers?.origin
  if (!origin) return true
  try { return new URL(origin).host === req.headers.host } catch { return false }
}

export function clientId(req) {
  const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim()
  return crypto.createHash('sha256').update(`${gateKey()}|${ip}`).digest('hex').slice(0, 32)
}

// Call a database function with the public (publishable) key. The database
// only lets anon run gate_query / gate_attempt / board_snapshot, and the first
// two refuse to do anything without the server key.
export async function dbRpc(fn, body) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Supabase URL / publishable key not set on the server')
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await r.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { message: text } }
  if (!r.ok) {
    const err = new Error(data?.message || `database error ${r.status}`)
    err.code = data?.code
    throw err
  }
  return data
}

export const serverKey = gateKey
