import test from 'node:test'
import assert from 'node:assert/strict'
import { occursOn, itemsOn, monthGrid, weekdayMon, startOfWeek, addMonths, yearList, earliestN400, timeRange, longDate, itemsByDay } from '../src/lib/calendarModel.js'

const one = { id: 'a', title: 'Dentist', start_date: '2026-11-04', start_time: '09:00', end_time: '10:00' }
const span = { id: 'b', title: 'Winter break', start_date: '2026-12-21', end_date: '2027-01-05' }
const weekly = { id: 'c', title: 'Riding', start_date: '2026-10-21', start_time: '16:00', recur: 'weekly' }
const yearly = { id: 'd', title: 'Birthday', start_date: '2027-01-21', recur: 'yearly' }

test('single day, span, weekly and yearly occurrences', () => {
  assert.equal(occursOn(one, '2026-11-04'), true)
  assert.equal(occursOn(one, '2026-11-05'), false)
  assert.equal(occursOn(span, '2026-12-20'), false)
  assert.equal(occursOn(span, '2027-01-05'), true)
  assert.equal(occursOn(span, '2027-01-06'), false)
  assert.equal(occursOn(weekly, '2026-10-28'), true) // a Wednesday
  assert.equal(occursOn(weekly, '2026-10-29'), false)
  assert.equal(occursOn(weekly, '2026-10-14'), false) // before it started
  assert.equal(occursOn(yearly, '2028-01-21'), true)
  assert.equal(occursOn(yearly, '2028-01-22'), false)
})

test('weekday maths is Monday-first and DST-proof', () => {
  assert.equal(weekdayMon('2026-12-08'), 1) // Tuesday
  assert.equal(startOfWeek('2026-12-08'), '2026-12-07')
  assert.equal(startOfWeek('2026-12-06'), '2026-11-30') // Sunday belongs to the week before
  assert.equal(weekdayMon('2027-03-14'), 6) // US DST change day, a Sunday
})

test('month arithmetic clamps to the end of the month', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28')
  assert.equal(addMonths('2026-12-08', 1), '2027-01-08')
  assert.equal(addMonths('2026-01-15', -2), '2025-11-15')
})

test('month grid covers the month in whole weeks', () => {
  const g = monthGrid('2026-12-08')
  assert.equal(g[0][0], '2026-11-30')
  assert.equal(g[g.length - 1][6], '2027-01-03')
  assert.ok(g.every((w) => w.length === 7))
})

test('all-day items sort before timed ones, timed by clock', () => {
  const list = itemsOn([{ id: 'x', title: 'Late', start_date: '2026-12-11', start_time: '18:30' },
    { id: 'y', title: 'All day', start_date: '2026-12-11' },
    { id: 'z', title: 'Early', start_date: '2026-12-11', start_time: '10:00' }], '2026-12-11')
  assert.deepEqual(list.map((i) => i.id), ['y', 'z', 'x'])
})

test('year list shows recurring items once and clips spans to the year', () => {
  const rows = yearList([one, span, weekly, yearly], 2027)
  assert.deepEqual(rows.map((r) => r.item.id), ['b', 'c', 'd'])
  assert.equal(rows.find((r) => r.item.id === 'b').key, '2027-01-01'.replace('01-01', '01-01'))
  assert.equal(rows.find((r) => r.item.id === 'c').repeats, 'weekly')
  assert.equal(itemsByDay([one, weekly], '2026-11-01', '2026-11-07')['2026-11-04'].length, 2)
})

test('naturalization: 5 years from the resident-since date, filing up to 90 days early', () => {
  assert.deepEqual(earliestN400('2020-06-15'), { fiveYears: '2025-06-15', earliestFiling: '2025-03-17' })
  assert.deepEqual(earliestN400('2020-02-29'), { fiveYears: '2025-02-28', earliestFiling: '2024-11-30' })
  assert.equal(earliestN400(''), null)
  assert.equal(earliestN400('not a date'), null)
})

test('formatting', () => {
  assert.equal(timeRange(one), '9 AM – 10 AM')
  assert.equal(timeRange({ start_time: '18:30' }), '6:30 PM')
  assert.equal(longDate('2026-12-18'), 'Friday, December 18, 2026')
})
