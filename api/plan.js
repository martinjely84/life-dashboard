// /api/plan — data for the Goals, Schedules, Recurring and Renewables tabs.
// Same rules as /api/dash: needs the signed password cookie, then calls the
// database with the server key. Two fixed database functions only:
//   GET  /api/plan                  → plan_read()
//   POST /api/plan { op, data }     → plan_write()   (op must be on the list below)
// Habits do not use this: they live in the existing `habits` table and go
// through /api/db like the to-do list.
import { configured, unlocked, sameOrigin, dbRpc, serverKey } from './_lib/gate.js'

export const OPS = new Set([
  'goal_save', 'goal_progress', 'goal_delete',
  'schedule_save', 'schedule_status',
  'recurring_save', 'recurring_done', 'recurring_status', 'recurring_delete',
  'renewable_save', 'renewable_status',
])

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
  if (!unlocked(req)) return res.status(401).json({ error: 'locked', locked: true })

  try {
    if (req.method === 'GET') {
      const data = await dbRpc('plan_read', { p_key: serverKey() })
      return res.status(200).json({ data })
    }
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' })
      const b = await body(req)
      if (!OPS.has(b.op)) return res.status(400).json({ error: 'unknown operation' })
      if (b.data == null || typeof b.data !== 'object' || Array.isArray(b.data)) return res.status(400).json({ error: 'bad data' })
      if (JSON.stringify(b.data).length > 20000) return res.status(400).json({ error: 'too large' })
      const data = await dbRpc('plan_write', { p_key: serverKey(), p_op: b.op, p_data: b.data })
      return res.status(200).json({ data })
    }
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (e) {
    const status = e.code === '28000' ? 500 : 400
    return res.status(status).json({ error: e.code === '28000' ? 'Server key rejected by the database' : e.message })
  }
}
