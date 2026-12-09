// Pure helpers for the Quotes and Affirmations tabs (tested in tests/quotes.test.mjs).

/** "a, b ,c" → ['a','b','c'] (trimmed, blanks and case-insensitive duplicates removed). */
export function parseThemes(text) {
  const out = []
  for (const part of String(text ?? '').split(',')) {
    const t = part.trim().replace(/\s+/g, ' ')
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t)
  }
  return out
}
export const themesText = (arr) => (arr || []).join(', ')

const addUnique = (map, v) => {
  const t = String(v ?? '').trim()
  if (t && !map.has(t.toLowerCase())) map.set(t.toLowerCase(), t)
}

/** Distinct books in use, sorted. */
export function booksOf(items) {
  const m = new Map()
  for (const i of items) addUnique(m, i.book)
  return [...m.values()].sort((a, b) => a.localeCompare(b))
}

/** Distinct themes in use, sorted. */
export function themesOf(items) {
  const m = new Map()
  for (const i of items) for (const t of i.themes || []) addUnique(m, t)
  return [...m.values()].sort((a, b) => a.localeCompare(b))
}

export const hasTheme = (item, theme) => (item.themes || []).some((t) => t.trim().toLowerCase() === theme.trim().toLowerCase())

export function filterEntries(items, { book = '', theme = '' } = {}) {
  return items.filter((i) => (!book || (i.book || '').trim().toLowerCase() === book.trim().toLowerCase())
    && (!theme || hasTheme(i, theme)))
}

/** Group a list by book, or by theme (an entry with several themes appears in each). */
export function groupEntries(items, by) {
  const groups = new Map()
  const put = (key, i) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(i) }
  for (const i of items) {
    if (by === 'book') put((i.book || '').trim() || 'No book', i)
    else if (!(i.themes || []).length) put('No theme', i)
    else for (const t of i.themes) put(t.trim(), i)
  }
  const none = by === 'book' ? 'No book' : 'No theme'
  return [...groups.entries()]
    .sort(([a], [b]) => (a === none) - (b === none) || a.localeCompare(b))
    .map(([name, list]) => ({ name, list }))
}

/** A random entry, avoiding `avoidId` when there is a choice. */
export function pickRandom(items, avoidId, rnd = Math.random) {
  if (!items.length) return null
  const pool = items.length > 1 && avoidId ? items.filter((i) => i.id !== avoidId) : items
  return pool[Math.floor(rnd() * pool.length)]
}
