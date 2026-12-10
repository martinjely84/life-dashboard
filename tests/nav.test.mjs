import test from 'node:test'
import assert from 'node:assert/strict'
import { NAV, viewFromPathname, pathForView, schedulesSectionUrl, SCHEDULE_SECTIONS } from '../src/lib/nav.js'

test('recurring and renewables open the schedules page at that section', () => {
  assert.deepEqual(viewFromPathname('/recurring'), { name: 'schedules', section: 'recurring' })
  assert.deepEqual(viewFromPathname('/renewables/'), { name: 'schedules', section: 'renewables' })
  assert.equal(schedulesSectionUrl('recurring'), '/schedules#recurring')
  assert.equal(schedulesSectionUrl('renewables'), '/schedules#renewables')
  assert.deepEqual(SCHEDULE_SECTIONS.map((s) => s.id), ['schedules', 'recurring', 'renewables'])
})

test('dashboard is the first tab and the signed-in home page', () => {
  assert.equal(NAV[0].name, 'dashboard')
  assert.equal(NAV[0].label, 'Dashboard')
  assert.equal(NAV[1].name, 'lists')
  assert.deepEqual(viewFromPathname('/'), { name: 'dashboard' })
  assert.deepEqual(viewFromPathname(''), { name: 'dashboard' })
  assert.deepEqual(viewFromPathname('/not-a-page'), { name: 'dashboard', fallback: true })
  assert.equal(pathForView({ name: 'dashboard' }), '/')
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

test('removed Family board, Finance, Bots and Today addresses open the dashboard', () => {
  assert.deepEqual(viewFromPathname('/board'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/finance/'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/bots'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/bots/health'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/today'), { name: 'dashboard', removed: true })
  assert.deepEqual(viewFromPathname('/today/'), { name: 'dashboard', removed: true })
  assert.equal(NAV.some((item) => item.name === 'today' || item.label === 'Today'), false)
})

test('lists is the second tab and meals stays last', () => {
  assert.deepEqual(NAV.map((n) => n.name), [
    'dashboard', 'lists', 'calendar', 'ceo', 'habits', 'goals', 'schedules',
    'projects', 'quotes', 'affirmations', 'meals',
  ])
})
