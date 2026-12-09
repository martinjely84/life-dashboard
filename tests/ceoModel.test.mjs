import test from 'node:test'
import assert from 'node:assert/strict'
import { ceoMetrics, needsMartin, inWindow, series, stats, mmss, hm, splitCheckins, addDaysKey } from '../src/lib/ceoModel.js'

const now = Date.parse('2026-12-09T00:00:00Z')
const bots = [
  { id: 'a', status: 'active', open_count: 2, open_items: ['Martin to confirm X', 'Bot task'], last_update_at: '2026-12-08T22:00:00Z' },
  { id: 'b', status: 'new', open_count: 1, open_items: ['Send your CV'], last_update_at: '2026-11-01T00:00:00Z' },
  { id: 'c', status: 'watch', open_count: 0, open_items: [], last_update_at: null },
  { id: 'd', status: 'halted', open_count: 0, open_items: [] },
]

test('ceo metrics', () => {
  const m = ceoMetrics(bots, [{ bot_id: 'c', created_at: '2026-12-08T12:00:00Z' }], now)
  assert.equal(m.total, 4)
  assert.equal(m.active, 2)
  assert.equal(m.watch, 1)
  assert.equal(m.stopped, 1)
  assert.equal(m.open, 3)
  assert.equal(m.martin.length, 2)
  assert.equal(m.updates24, 1)
  assert.equal(m.bots24, 2)
  assert.equal(m.quiet, 2) // b (old) and d (never)
})

test('needsMartin', () => {
  assert.ok(needsMartin('Martin to sign'))
  assert.ok(needsMartin('Tell Career your next goal'))
  assert.ok(!needsMartin('Roster lists 21 bots'))
})

test('windows and series', () => {
  const rows = [{ d: '2026-12-08' }, { d: '2026-11-15' }, { d: '2026-10-12' }]
  assert.equal(inWindow(rows, 'd', '7d', '2026-12-08').length, 1)
  assert.equal(inWindow(rows, 'd', '30d', '2026-12-08').length, 2)
  assert.equal(inWindow(rows, 'd', '90d', '2026-12-08').length, 3)
  assert.equal(addDaysKey('2026-12-08', -89), '2026-09-10')
  const s = series([{ metric: 'resting_hr', value: '56', measured_on: '2026-10-12' }, { metric: 'resting_hr', value: 58, measured_on: '2026-10-22' }, { metric: 'x', value: 1, measured_on: '2026-10-01' }], 'resting_hr')
  assert.equal(s.length, 2)
  assert.equal(stats(s).change, 2)
  assert.equal(mmss(1782), '29:42')
  assert.equal(hm(503), '8h 23m')
})

test('check-ins split', () => {
  const r = splitCheckins([
    { id: 'a', active: true, next_due: '2026-12-09' },
    { id: 'b', active: true, next_due: '2026-12-20' },
    { id: 'c', active: false, next_due: '2026-12-01' },
  ], '2026-12-09')
  assert.deepEqual(r.due.map((c) => c.id), ['a'])
  assert.deepEqual(r.upcoming.map((c) => c.id), ['b'])
  assert.deepEqual(r.done.map((c) => c.id), ['c'])
})

test('roster seed rows are not activity', () => {
  const m = ceoMetrics([{ id: 'z', status: 'active', open_items: [] }], [{ bot_id: 'z', text: 'Mirrored into Command Centre (roster seed, Dec 8 2026)', created_at: '2026-12-08T22:00:00Z' }], now)
  assert.equal(m.updates24, 0)
  assert.equal(m.quiet, 1)
})
