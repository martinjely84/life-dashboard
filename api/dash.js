// /api/dash — data for the per-bot deep-dive dashboards (/bots/<slug>).
// Same rules as /api/db: needs the signed password cookie, then calls the
// database with the server key. Only two fixed operations exist:
//   GET  /api/dash?board=personal-trainer|career   → dash_read()
//   GET  /api/dash?board=health-bot                → health_dash_read()
//   POST /api/dash { board:'career', action:'answer', checkin, answer }
//                                                   → dash_checkin_answer()
import { configured, unlocked, sameOrigin, dbRpc, serverKey } from './_lib/gate.js'

const BOARDS = new Set(['personal-trainer', 'career', 'health-bot'])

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
      const board = String(req.query?.board || new URL(req.url, 'http://x').searchParams.get('board') || '')
      if (!BOARDS.has(board)) return res.status(400).json({ error: 'unknown board' })
      // health-bot has its own function so dash_read() stays untouched.
      const data = board === 'health-bot'
        ? await dbRpc('health_dash_read', { p_key: serverKey() })
        : await dbRpc('dash_read', { p_key: serverKey(), p_board: board })
      return res.status(200).json({ data })
    }
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' })
      const b = await body(req)
      if (b.board !== 'career' || b.action !== 'answer') return res.status(400).json({ error: 'unknown action' })
      const checkin = String(b.checkin || '')
      const answer = String(b.answer || '').trim()
      if (!/^[a-z0-9][a-z0-9-]*$/.test(checkin)) return res.status(400).json({ error: 'bad check-in id' })
      if (!answer || answer.length > 4000) return res.status(400).json({ error: 'Answer must be 1–4000 characters' })
      const data = await dbRpc('dash_checkin_answer', { p_key: serverKey(), p_checkin: checkin, p_answer: answer })
      return res.status(200).json({ data })
    }
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (e) {
    const status = e.code === '28000' ? 500 : 400
    return res.status(status).json({ error: e.code === '28000' ? 'Server key rejected by the database' : e.message })
  }
}
