import test from 'node:test'
import assert from 'node:assert/strict'
import {
  periodKey, habitDone, habitStreak, habitTogglePatch, goalProgress, fmtValue, parseValue,
  renewalState, sortRenewables, rollNext, dueLevel, scheduleWhen, weekStart,
} from '../src/lib/planModel.js'
import { OPS } from '../api/plan.js'

test('habit periods use Monday weeks and calendar months', () => {
  assert.equal(weekStart('2026-12-09'), '2026-12-07') // Wed -> Mon
  assert.equal(weekStart('2026-12-13'), '2026-12-07') // Sun belongs to the Mon-start week
  assert.equal(periodKey('2026-12-31', 'monthly'), '2026-12')
  assert.equal(periodKey('2026-12-09', 'daily'), '2026-12-09')
})

test('habit tick, streak chain, untick', () => {
  const h = { cadence: 'daily', last_done: null, streak: 0 }
  let p = habitTogglePatch(h, '2026-12-08'); assert.deepEqual(p, { last_done: '2026-12-08', streak: 1 })
  const h2 = { ...h, ...p }
  assert.equal(habitDone(h2, '2026-12-08'), true)
  assert.equal(habitDone(h2, '2026-12-09'), false)
  p = habitTogglePatch(h2, '2026-12-09'); assert.deepEqual(p, { last_done: '2026-12-09', streak: 2 })
  p = habitTogglePatch(h2, '2026-12-11'); assert.deepEqual(p, { last_done: '2026-12-11', streak: 1 }) // gap resets
  assert.equal(habitStreak({ ...h2, streak: 5 }, '2026-12-09'), 5) // survives one period
  assert.equal(habitStreak({ ...h2, streak: 5 }, '2026-12-10'), 0) // broken
  p = habitTogglePatch({ cadence: 'daily', last_done: '2026-12-09', streak: 2 }, '2026-12-09')
  assert.deepEqual(p, { last_done: '2026-12-08', streak: 1 }) // untick keeps chain
})

test('weekly and monthly habits cross period boundaries', () => {
  const w = { cadence: 'weekly', last_done: '2026-12-06', streak: 3 } // Sunday of week of Nov 30
  assert.equal(habitDone(w, '2026-12-07'), false)
  assert.equal(habitTogglePatch(w, '2026-12-07').streak, 4)
  const m = { cadence: 'monthly', last_done: '2026-11-30', streak: 2 }
  assert.equal(habitDone(m, '2026-12-01'), false)
  assert.equal(habitTogglePatch(m, '2026-12-01').streak, 3)
  assert.equal(habitTogglePatch({ cadence: 'monthly', last_done: '2026-12-02', streak: 1 }, '2027-01-05').streak, 2)
})

test('goal progress, including lower-is-better times', () => {
  const bike = { direction: 'down', start_value: 1782, target_value: 1560, current_value: 1782, unit: 'mm:ss' }
  assert.equal(goalProgress(bike), 0)
  assert.equal(goalProgress({ ...bike, current_value: 1671 }), 50)
  assert.equal(goalProgress({ ...bike, current_value: 1500 }), 100)
  assert.equal(goalProgress({ direction: 'up', start_value: 2, target_value: 111, current_value: 56.5 }), 50)
  assert.equal(goalProgress({ direction: 'up', target_value: 26, current_value: 0 }), 0)
  assert.equal(goalProgress({ direction: 'up', target_value: null, current_value: null }), null)
})

test('value formatting and parsing', () => {
  assert.equal(fmtValue(1782, 'mm:ss'), '29:42')
  assert.equal(fmtValue(1560, 'mm:ss'), '26:00')
  assert.equal(parseValue('26:27', 'mm:ss'), 1587)
  assert.equal(parseValue('', 'mm:ss'), null)
  assert.ok(Number.isNaN(parseValue('abc', 'fasts')))
  assert.equal(parseValue('12', 'fasts'), 12)
})

test('renewables: 60-day window, overdue, renewed, sort order', () => {
  const now = '2026-12-08'
  assert.equal(renewalState({ renew_on: '2027-04-28', status: 'ok' }, now).level, 'later')
  assert.equal(renewalState({ renew_on: '2026-12-31', status: 'ok' }, now).level, 'soon')
  assert.equal(renewalState({ renew_on: '2027-02-06', status: 'ok' }, now).level, 'soon') // exactly 60 days
  assert.equal(renewalState({ renew_on: '2027-02-07', status: 'ok' }, now).level, 'later')
  assert.equal(renewalState({ renew_on: '2026-11-10', status: 'ok' }, now).level, 'overdue')
  assert.equal(renewalState({ renew_on: '2026-11-10', status: 'renewed' }, now).level, 'settled')
  assert.equal(renewalState({ renew_on: '2027-09-01', status: 'lapsed' }, now).level, 'overdue')
  const s = sortRenewables([{ renew_on: '2027-04-28', item: 'b' }, { renew_on: '2026-12-10', item: 'a' }])
  assert.equal(s[0].item, 'a')
})

test('recurring roll-forward mirrors plan_write', () => {
  assert.equal(rollNext({ cadence: 'weekly', next_due: '2026-12-13' }, '2026-12-08'), '2026-12-20') // early: from due date
  assert.equal(rollNext({ cadence: 'weekly', next_due: '2026-12-01' }, '2026-12-08'), '2026-12-15') // late: from today
  assert.equal(rollNext({ cadence: 'daily', next_due: null }, '2026-12-08'), '2026-12-09')
  assert.equal(rollNext({ cadence: 'monthly', next_due: '2026-01-31' }, '2026-01-31'), '2026-02-28')
  assert.equal(rollNext({ cadence: 'monthly', next_due: null }, '2026-12-08'), '2027-01-08')
  assert.equal(rollNext({ cadence: 'custom', every_days: 42, next_due: null }, '2026-12-08'), '2027-01-19')
  assert.equal(rollNext({ cadence: 'custom', every_days: null, next_due: null }, '2026-12-08'), null)
  assert.equal(dueLevel('2026-12-07', '2026-12-08').level, 'overdue')
  assert.equal(dueLevel(null, '2026-12-08').level, 'none')
})

test('schedule wording', () => {
  assert.equal(scheduleWhen({ recur: 'weekly', start_date: '2026-10-15', start_time: '18:00' }), 'Every Thursday 6 PM CT')
  assert.equal(scheduleWhen({ recur: 'yearly', start_date: '2027-01-04' }), 'Every 4 January')
  assert.equal(scheduleWhen({ recur: null, cadence_text: 'first Monday', start_date: '2026-12-07', start_time: '09:30' }), 'first Monday · 9:30 AM CT')
})

test('plan API only allows the fixed operations', () => {
  for (const op of ['goal_save', 'goal_progress', 'recurring_done', 'renewable_status', 'schedule_save']) assert.ok(OPS.has(op))
  for (const op of ['delete', 'sql', 'todo_add', '']) assert.ok(!OPS.has(op))
})
