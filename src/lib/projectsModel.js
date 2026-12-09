// ── Pure helpers (tested in tests/projects.test.mjs) ───────────────────────
export const PROJECT_STATUSES = [['idea', 'Idea'], ['in_progress', 'In progress'], ['done', 'Done']]
export const statusLabel = (s) => PROJECT_STATUSES.find(([k]) => k === s)?.[1] || s

/** Counts by status, always with all three keys. */
export function statusCounts(items) {
  const c = { idea: 0, in_progress: 0, done: 0 }
  for (const i of items) if (c[i.status] != null) c[i.status] += 1
  return c
}

/** Distinct category tags, case-insensitively de-duplicated, sorted. */
export function categoriesOf(items) {
  const seen = new Map()
  for (const i of items) {
    const c = (i.category || '').trim()
    if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b))
}

export function filterProjects(items, { status = '', category = '' } = {}) {
  return items.filter((i) => (!status || i.status === status)
    && (!category || (i.category || '').trim().toLowerCase() === category.toLowerCase()))
}

/** Only http(s) links are ever rendered. */
export const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : null)

/** 'from Claude: <title>' / 'from manual' wording. */
export function sourceLine(i) {
  const src = (i.source || 'manual').trim()
  return { from: `from ${src}`, title: (i.source_title || '').trim(), url: safeUrl(i.source_url) }
}

/** Central-time stamp: '8 Dec 2026, 9:05 PM CT' */
export function stamp(iso) {
  if (!iso) return '–'
  const d = new Date(iso)
  return `${d.toLocaleDateString('en-GB', { timeZone: 'America/Chicago', day: 'numeric', month: 'short', year: 'numeric' })}, ${
    d.toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })} CT`
}
