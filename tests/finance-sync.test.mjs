import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FinanceInputError, normalizeDigest, planSync, sampleDigest, presentFinance, formatMoney,
} from '../scripts/sync-finance/model.mjs'

test('sample digest is accepted and obviously a sample', () => {
  const rows = normalizeDigest(sampleDigest(new Date('2026-12-01T18:00:00Z')))
  assert.equal(rows.snapshots.length, 2)
  assert.deepEqual(rows.snapshots.map((s) => s.period_kind).sort(), ['month', 'rolling_30'])
  assert.equal(rows.periods.length, 6)
  assert.equal(rows.periods.at(-1).id, '2026-12')
  assert.ok(rows.snapshots.every((s) => /sample/i.test(s.period_label)))
  assert.equal(rows.snapshots[0].source, 'sample')
  const view = presentFinance(rows)
  assert.equal(view.empty, false)
  assert.equal(view.month.cashflow_cents, 840000 - 615000)
  assert.equal(view.rolling.income_cents, 820000)
  assert.equal(formatMoney(840000), '$8,400')
  assert.equal(formatMoney(14200), '$142')
  assert.equal(formatMoney(14250), '$142.50')
  assert.equal(formatMoney(null), '—')
})

test('a second push archives rows the payload no longer includes', () => {
  const digest = sampleDigest(new Date('2026-12-01T18:00:00Z'))
  const existing = {
    snapshots: [{ id: 'month' }, { id: 'old-window', archived_at: null }],
    periods: [{ id: '2026-07' }, { id: '2025-01', archived_at: null }, { id: '2024-01', archived_at: '2026-01-01' }],
    items: [{ id: 'sample-rent' }, { id: 'gone-bill' }],
    notes: [],
  }
  const plan = planSync(digest, existing)
  assert.deepEqual(plan.archive.snapshots, ['old-window'])
  assert.deepEqual(plan.archive.periods, ['2025-01'])
  assert.deepEqual(plan.archive.items, ['gone-bill'])
  assert.equal(plan.upsert.snapshots.find((s) => s.id === 'month').archived_at, null)
})

test('refuses account-shaped text and forbidden keys', () => {
  const base = sampleDigest(new Date('2026-12-01T18:00:00Z'))
  assert.throws(() => normalizeDigest({
    ...base,
    notes: [{ id: 'n', body: 'card 4111 1111 1111 1111', pinned: false }],
  }), FinanceInputError)
  assert.throws(() => normalizeDigest({ ...base, account_number: '12' }), FinanceInputError)
  assert.throws(() => normalizeDigest({
    ...base,
    items: [{ id: 'x', title: 'ok', routing_number: '021000021' }],
  }), FinanceInputError)
})

test('refuses a bad shape', () => {
  assert.throws(() => normalizeDigest({ snapshots: [] }), /at least one period/)
  assert.throws(() => normalizeDigest({
    snapshots: [{ id: 'month', period_kind: 'week', period_label: 'X', income_cents: 1, spend_cents: 1 }],
  }), /period_kind/)
  assert.throws(() => normalizeDigest({
    snapshots: [{ id: 'month', period_kind: 'month', period_label: 'X', income_cents: 1.5, spend_cents: 1 }],
  }), /integer cents/)
  assert.throws(() => normalizeDigest({
    snapshots: [{ id: 'month', period_kind: 'month', period_label: 'X', income_cents: -1, spend_cents: 1 }],
  }), /out of range/)
  assert.throws(() => normalizeDigest({
    snapshots: [{ id: 'month', period_kind: 'month', period_label: 'X', income_cents: 1, spend_cents: 1 }],
    periods: [{ id: 'December', label: 'Dec', income_cents: 1, spend_cents: 1 }],
  }), /YYYY-MM/)
})

test('presentFinance hides archived rows and prefers kind over id', () => {
  const view = presentFinance({
    snapshots: [
      { id: 'other', period_kind: 'month', period_label: 'Live month', income_cents: 100, spend_cents: 40, currency: 'USD', archived_at: null },
      { id: 'rolling-30', period_kind: 'rolling_30', period_label: 'Live 30', income_cents: 90, spend_cents: 50, archived_at: '2026-01-01' },
    ],
    periods: [{ id: '2026-11', label: 'Nov', income_cents: 1, spend_cents: 1, sort_order: 0, archived_at: '2026-01-01' }],
    items: [],
    notes: [
      { id: 'b', body: 'later', pinned: false, created_at: '2026-02-01' },
      { id: 'a', body: 'pinned', pinned: true, created_at: '2026-01-01' },
    ],
  })
  assert.equal(view.month.period_label, 'Live month')
  assert.equal(view.month.cashflow_cents, 60)
  assert.equal(view.rolling, null)
  assert.equal(view.periods.length, 0)
  assert.equal(view.notes[0].id, 'a')
})
