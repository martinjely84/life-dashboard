// /api/gate — the password screen talks to this.
//   GET    → { unlocked: true|false }
//   POST   { password } → 200 + signed httpOnly cookie, or 401 / 429
//   DELETE → clears the cookie (lock)
import { configured, unlocked, passwordOk, makeToken, cookieHeader, sameOrigin, clientId, dbRpc, serverKey } from './_lib/gate.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body
  const chunks = []
  for await (const c of req) chunks.push(c)
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { return {} }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (!configured()) return res.status(503).json({ error: 'Password gate is not configured on the server' })

  if (req.method === 'GET') return res.status(200).json({ unlocked: unlocked(req) })

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', cookieHeader('', 0))
    return res.status(200).json({ unlocked: false })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' })

  const { password } = await body(req)
  const client = clientId(req)

  // Locked out already? (peek: counts nothing)
  let locked = 0
  try { locked = Number(await dbRpc('gate_attempt', { p_key: serverKey(), p_client: client, p_ok: null })) || 0 } catch { /* ignore */ }
  if (locked > 0) return res.status(429).json({ error: `Too many tries. Try again in ${Math.ceil(locked / 60)} min.` })

  const ok = passwordOk(password)
  if (!ok) {
    await sleep(800) // slows down guessing
    let wait = 0
    try { wait = Number(await dbRpc('gate_attempt', { p_key: serverKey(), p_client: client, p_ok: false })) || 0 } catch { /* ignore */ }
    if (wait > 0) return res.status(429).json({ error: `Too many tries. Try again in ${Math.ceil(wait / 60)} min.` })
    return res.status(401).json({ error: 'Wrong password' })
  }
  try { await dbRpc('gate_attempt', { p_key: serverKey(), p_client: client, p_ok: true }) } catch { /* ignore */ }
  res.setHeader('Set-Cookie', cookieHeader(makeToken()))
  return res.status(200).json({ unlocked: true })
}
