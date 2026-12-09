// /api/db — the browser's only way to the dashboard data.
// Requires the signed password cookie; then calls public.gate_query() with
// the server key. Supabase RLS and anon table grants stay closed.
import { configured, unlocked, sameOrigin, dbRpc, serverKey } from './_lib/gate.js'

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body
  const chunks = []
  for await (const c of req) chunks.push(c)
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { return {} }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (!configured()) return res.status(503).json({ error: 'Password gate is not configured on the server' })
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' })
  if (!unlocked(req)) return res.status(401).json({ error: 'locked', locked: true })

  const reqs = await body(req)
  const list = Array.isArray(reqs.batch) ? reqs.batch : [reqs]
  if (list.length > 20) return res.status(400).json({ error: 'too many requests' })
  try {
    const out = await Promise.all(list.map((r) => dbRpc('gate_query', { p_key: serverKey(), p_req: r })))
    return res.status(200).json(Array.isArray(reqs.batch) ? { results: out } : { data: out[0] })
  } catch (e) {
    const status = e.code === '28000' ? 500 : 400
    return res.status(status).json({ error: e.code === '28000' ? 'Server key rejected by the database' : e.message })
  }
}
