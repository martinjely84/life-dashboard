import test from 'node:test'
import assert from 'node:assert/strict'
process.env.DASHBOARD_GATE_KEY = 'k'.repeat(64)
process.env.DASHBOARD_PASSWORD = 'pw-for-test'
const g = await import('../api/_lib/gate.js')

test('cookie round-trip, tamper and expiry', () => {
  const t = g.makeToken()
  assert.equal(g.tokenValid(t), true)
  assert.equal(g.tokenValid(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A')), false)
  const future = g.makeToken(Date.now() - (g.MAX_AGE_S + 60) * 1000)
  assert.equal(g.tokenValid(future), false)
  assert.equal(g.tokenValid('v1.9999999999999.abc'), false)
  assert.equal(g.tokenValid(undefined), false)
})

test('password check', () => {
  assert.equal(g.passwordOk('pw-for-test'), true)
  assert.equal(g.passwordOk('pw-for-tes'), false)
  assert.equal(g.passwordOk(''), false)
  assert.equal(g.passwordOk(null), false)
})

test('cookie header flags', () => {
  const h = g.cookieHeader('x')
  for (const f of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(h.includes(f), f)
})
