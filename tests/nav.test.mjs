import test from 'node:test'
import assert from 'node:assert/strict'
import { viewFromPathname, pathForView, schedulesSectionUrl, SCHEDULE_SECTIONS } from '../src/lib/nav.js'

test('recurring and renewables open the schedules page at that section', () => {
  assert.deepEqual(viewFromPathname('/recurring'), { name: 'schedules', section: 'recurring' })
  assert.deepEqual(viewFromPathname('/renewables/'), { name: 'schedules', section: 'renewables' })
  assert.equal(schedulesSectionUrl('recurring'), '/schedules#recurring')
  assert.equal(schedulesSectionUrl('renewables'), '/schedules#renewables')
  assert.deepEqual(SCHEDULE_SECTIONS.map((s) => s.id), ['schedules', 'recurring', 'renewables'])
})

test('schedules and the other tabs keep their own addresses', () => {
  assert.deepEqual(viewFromPathname('/schedules'), { name: 'schedules' })
  assert.deepEqual(viewFromPathname('/goals/'), { name: 'goals' })
  assert.deepEqual(viewFromPathname('/calendar'), { name: 'calendar' })
  assert.deepEqual(viewFromPathname('/ceo'), { name: 'ceo' })
  assert.deepEqual(viewFromPathname('/habits'), { name: 'habits' })
  assert.deepEqual(viewFromPathname('/projects'), { name: 'projects' })
  assert.deepEqual(viewFromPathname('/quotes'), { name: 'quotes' })
  assert.deepEqual(viewFromPathname('/affirmations'), { name: 'affirmations' })
  assert.deepEqual(viewFromPathname('/'), { name: 'dashboard' })
  assert.equal(pathForView({ name: 'schedules' }), '/schedules')
  assert.equal(pathForView({ name: 'goals' }), '/goals')
  assert.equal(pathForView({ name: 'calendar' }), '/calendar')
  assert.equal(pathForView({ name: 'dashboard' }), '/')
})

test('removed Family board, Finance and Bots addresses open the dashboard', () => {
  assert.deepEqual(viewFromPathname('/board'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/finance/'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/bots'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/bots/health'), { name: 'dashboard', removed: true })
})
