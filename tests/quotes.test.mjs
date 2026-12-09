import test from 'node:test'
import assert from 'node:assert/strict'
import { parseThemes, booksOf, themesOf, filterEntries, groupEntries, pickRandom } from '../src/lib/quotesModel.js'
import { QUOTE_OPS } from '../api/plan.js'

const items = [
  { id: '1', book: 'Meditations', themes: ['mindset', 'resilience'] },
  { id: '2', book: 'Letters from a Stoic', themes: ['Mindset', 'anxiety'] },
  { id: '3', book: null, themes: [] },
]

test('parseThemes splits, trims and de-duplicates', () => {
  assert.deepEqual(parseThemes('productivity, mindset ,,Productivity'), ['productivity', 'mindset'])
  assert.deepEqual(parseThemes(''), [])
})

test('books and themes in use', () => {
  assert.deepEqual(booksOf(items), ['Letters from a Stoic', 'Meditations'])
  assert.deepEqual(themesOf(items), ['anxiety', 'mindset', 'resilience'])
})

test('filter by book and theme (case-insensitive)', () => {
  assert.equal(filterEntries(items, { theme: 'mindset' }).length, 2)
  assert.equal(filterEntries(items, { book: 'meditations' }).length, 1)
  assert.equal(filterEntries(items, { book: 'Meditations', theme: 'anxiety' }).length, 0)
})

test('group by book or theme', () => {
  const byBook = groupEntries(items, 'book')
  assert.deepEqual(byBook.map((g) => g.name), ['Letters from a Stoic', 'Meditations', 'No book'])
  const byTheme = groupEntries(items, 'theme')
  assert.equal(byTheme.find((g) => g.name === 'mindset').list.length + byTheme.find((g) => g.name === 'Mindset').list.length, 2)
  assert.equal(byTheme.at(-1).name, 'No theme')
})

test('random pick avoids the previous one when possible', () => {
  assert.equal(pickRandom([], null), null)
  assert.equal(pickRandom([items[0]], '1').id, '1')
  for (let n = 0; n < 20; n++) assert.notEqual(pickRandom(items, '1').id, '1')
})

test('api allows the quote and affirmation operations', () => {
  for (const op of ['quote_save', 'quote_delete', 'quote_approve', 'quote_reject', 'affirmation_save', 'affirmation_approve']) assert.ok(QUOTE_OPS.has(op))
  assert.ok(!QUOTE_OPS.has('drop'))
})
