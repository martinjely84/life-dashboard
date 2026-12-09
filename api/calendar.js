// /api/calendar — the Calendar tab's data (calendar_items + calendar_gaps).
// Behind the password gate: it needs the signed cookie, then reads through
// public.calendar_query() with the server key. Read-only.
import { configured, unlocked, dbRpc, serverKey } from './_lib/gate.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (!configured()) return res.status(503).json({ error: 'Password gate is not configured on the server' })
  if (!unlocked(req)) return res.status(401).json({ error: 'locked', locked: true })
  try {
    const data = await dbRpc('calendar_query', { p_key: serverKey() })
    return res.status(200).json({ data })
  } catch (e) {
    const status = e.code === '28000' ? 500 : 400
    return res.status(status).json({ error: e.code === '28000' ? 'Server key rejected by the database' : e.message })
  }
}
