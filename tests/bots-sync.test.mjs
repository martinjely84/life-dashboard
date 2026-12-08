import test from 'node:test'
import assert from 'node:assert/strict'
import { mapBot, mapUpdates, botsSql, LANE_DOMAINS } from '../scripts/sync-box/bots.mjs'
import { groupByLane, botsForDomain } from '../src/lib/botsModel.js'

const box = (over = {}) => ({
  id: 'family-finance', name: 'Family Finance', role: 'Money', lane: 'Money & tax', status: 'active',
  open_items: ['one', 'two'], open_count: 5, last_update: 'x', last_update_at: '2026-12-06T18:00:00.000Z', sort_order: 12, ...over,
})

test('maps lanes to Life Domain ids, with the Britex override', () => {
  assert.deepEqual(mapBot(box()).domain_ids, ['money'])
  assert.deepEqual(mapBot(box({ id: 'britex-bot', lane: 'Ventures & side projects' })).domain_ids, ['venture', 'jely-consulting'])
  assert.deepEqual(mapBot(box({ lane: 'Command & ops' })).domain_ids, [])
  assert.ok(Object.values(LANE_DOMAINS).flat().every((d) => /^[a-z-]+$/.test(d)))
})

test('open items arrive as JSON text, are capped at 12, and open_count never undercounts', () => {
  const b = mapBot(box({ open_items: JSON.stringify(Array.from({ length: 20 }, (_, i) => `item ${i}`)), open_count: 3 }))
  assert.equal(b.open_items.length, 12)
  assert.equal(b.open_count, 12)
  assert.deepEqual(mapBot(box({ open_items: 'not json' })).open_items, [])
})

test('unknown status falls back to active; bad dates become null', () => {
  const b = mapBot(box({ status: 'weird', last_update_at: 'nope' }))
  assert.equal(b.status, 'active')
  assert.equal(b.last_update_at, null)
})

test('long digit runs (account/application numbers) are scrubbed', () => {
  const b = mapBot(box({ last_update: 'approved, app 4233182637 ok', open_items: ['ref 123456789012'] }))
  assert.ok(!/\d{9,}/.test(b.last_update))
  assert.ok(!/\d{9,}/.test(b.open_items[0]))
  assert.match(b.last_update, /\[number removed\]/)
})

test('updates: newest 40 per bot, archived dropped', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ id: `u${i}`, bot_id: 'a', kind: 'update', text: `t${i}`, created_at: new Date(2026, 11, 1, 0, i).toISOString() }))
  rows.push({ id: 'old', bot_id: 'a', kind: 'update', text: 'x', created_at: '2026-12-01T00:00:00Z', archived_at: '2026-12-02T00:00:00Z' })
  const out = mapUpdates(rows)
  assert.equal(out.length, 40)
  assert.equal(out[0].id, 'u49')
  assert.ok(!out.some((u) => u.id === 'old'))
})

test('sql: idempotent upserts, quotes survive, archives bots that left', () => {
  const sql = botsSql([mapBot(box({ role: "Sophia's Pantry $botsjson$ tricky" }))], [])
  assert.match(sql, /on conflict \(id\) do update set name = excluded\.name/)
  assert.match(sql, /id not in \('family-finance'\)/)
  const tags = [...sql.matchAll(/\$(botsjson\w*)\$/g)].map((m) => m[1])
  assert.ok(new Set(tags).size >= 1)
  assert.match(sql, /\$botsjsonx\$\[/) // tag widened because the content contained $botsjson$
  assert.doesNotMatch(sql, /drop |delete from|truncate/i)
})

test('grouping and domain lookup', () => {
  const bots = [mapBot(box()), mapBot(box({ id: 'ceo', name: 'CEO', lane: 'Command & ops' }))]
  assert.deepEqual(groupByLane(bots).map((g) => g.lane), ['Command & ops', 'Money & tax'])
  assert.deepEqual(botsForDomain(bots, 'money').map((b) => b.id), ['family-finance'])
  assert.deepEqual(botsForDomain(bots, 'home'), [])
})
