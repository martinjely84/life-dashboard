import test from 'node:test'
import assert from 'node:assert/strict'
import { statusCounts, categoriesOf, filterProjects, safeUrl, sourceLine, statusLabel, stamp } from '../src/lib/projectsModel.js'
import { PROJECT_OPS } from '../api/plan.js'

const items = [
  { title: 'a', status: 'idea', category: 'Career', source: 'Claude', source_title: 'Venture chat', source_url: 'https://claude.ai/chat/1' },
  { title: 'b', status: 'idea', category: 'career ', source: 'manual' },
  { title: 'c', status: 'in_progress', category: null, source: 'Claude', source_url: 'javascript:alert(1)' },
  { title: 'd', status: 'done', category: 'Home' },
]

test('status counts always include all three', () => {
  assert.deepEqual(statusCounts(items), { idea: 2, in_progress: 1, done: 1 })
  assert.deepEqual(statusCounts([]), { idea: 0, in_progress: 0, done: 0 })
  assert.equal(statusLabel('in_progress'), 'In progress')
})

test('categories are de-duplicated case-insensitively', () => {
  assert.deepEqual(categoriesOf(items), ['Career', 'Home'])
})

test('filters by status and category', () => {
  assert.equal(filterProjects(items, {}).length, 4)
  assert.equal(filterProjects(items, { status: 'idea' }).length, 2)
  assert.equal(filterProjects(items, { category: 'CAREER' }).length, 2)
  assert.equal(filterProjects(items, { status: 'idea', category: 'Home' }).length, 0)
})

test('only http(s) links are rendered', () => {
  assert.equal(safeUrl('https://claude.ai/x'), 'https://claude.ai/x')
  assert.equal(safeUrl('javascript:alert(1)'), null)
  assert.deepEqual(sourceLine(items[0]), { from: 'from Claude', title: 'Venture chat', url: 'https://claude.ai/chat/1' })
  assert.deepEqual(sourceLine(items[2]), { from: 'from Claude', title: '', url: null })
  assert.deepEqual(sourceLine({}), { from: 'from manual', title: '', url: null })
})

test('timestamps are shown in Central time', () => {
  assert.equal(stamp('2026-12-09T02:05:00Z'), '8 Dec 2026, 8:05 PM CT')
})

test('plan API allows the three project operations only', () => {
  assert.deepEqual([...PROJECT_OPS].sort(), ['project_delete', 'project_save', 'project_status'])
})
