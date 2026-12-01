// Shape, checks and sample data for the Family Finance push.
// No I/O. The push script and `npm test` both use this.
//
// The public repo must never contain real household figures. sampleDigest()
// is obviously synthetic. The push refuses payloads that look like they
// carry account numbers or other secrets.

const DATE = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
const MONTH_ID = /^\d{4}-(0[1-9]|1[0-2])$/
const CURRENCY = /^[A-Z]{3}$/
const KINDS = new Set(['month', 'rolling_30'])
const ITEM_KINDS = new Set(['bill', 'upcoming', 'watch'])
const STATUSES = new Set(['upcoming', 'paid', 'watch'])

// Keys a household summary must not carry. Figures belong in the cents fields.
const FORBIDDEN_KEY = /^(account|account_number|account_no|iban|routing|routing_number|sort_code|ssn|sin|salary|wage|wages|mortgage|password|secret|api_key|token|card|card_number|pan|acct)$/i

// 12+ digits, allowing spaces or dashes between them (card / account shaped).
const DIGIT_RUN = /\d(?:[\s-]?\d){11,}/

const MONEY_MIN = 0
const MONEY_MAX = 1_000_000_000_000 // cents: far above any household total
const SAVINGS_MIN = -MONEY_MAX

const LIMITS = { snapshots: 8, periods: 24, items: 40, notes: 20 }

export class FinanceInputError extends Error {
  constructor(message) {
    super(message)
    this.name = 'FinanceInputError'
  }
}

const fail = (message) => { throw new FinanceInputError(message) }

const isDate = (v) => typeof v === 'string' && DATE.test(v)
  && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v

function walkKeys(value, path, fn) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => walkKeys(v, `${path}[${i}]`, fn))
    return
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      fn(k, `${path}.${k}`)
      walkKeys(v, `${path}.${k}`, fn)
    }
  }
}

function assertNoSecrets(value) {
  walkKeys(value, '$', (key, path) => {
    if (FORBIDDEN_KEY.test(key)) fail(`${path} is not allowed in a finance push`)
  })
  const texts = []
  const collect = (v) => {
    if (typeof v === 'string') texts.push(v)
    else if (Array.isArray(v)) v.forEach(collect)
    else if (v && typeof v === 'object') Object.values(v).forEach(collect)
  }
  collect(value)
  for (const text of texts) {
    if (DIGIT_RUN.test(text)) fail('a text field looks like an account or card number; the push was refused')
  }
}

function text(value, label, max) {
  if (value == null || value === '') return null
  if (typeof value !== 'string') fail(`${label} must be text`)
  const v = value.trim()
  if (!v) return null
  if (v.length > max) fail(`${label} is longer than ${max} characters`)
  return v
}

function requiredText(value, label, max) {
  const v = text(value, label, max)
  if (!v) fail(`${label} is required`)
  return v
}

function money(value, label, { allowNull = false, allowNegative = false } = {}) {
  if (value == null || value === '') {
    if (allowNull) return null
    fail(`${label} is required`)
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) fail(`${label} must be integer cents`)
  const min = allowNegative ? SAVINGS_MIN : MONEY_MIN
  if (value < min || value > MONEY_MAX) fail(`${label} is out of range`)
  return value
}

function id(value, label) {
  const v = requiredText(value, label, 64)
  if (!ID.test(v)) fail(`${label} must be a short id (letters, numbers, . _ : -)`)
  return v
}

function dateOrNull(value, label) {
  if (value == null || value === '') return null
  if (!isDate(value)) fail(`${label} must be YYYY-MM-DD`)
  return value
}

function bool(value, label) {
  if (value == null) return false
  if (typeof value !== 'boolean') fail(`${label} must be true or false`)
  return value
}

function int(value, label, fallback = 0) {
  if (value == null || value === '') return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -10000 || value > 10000) {
    fail(`${label} must be a small integer`)
  }
  return value
}

function take(list, label, max, map) {
  if (list == null) return []
  if (!Array.isArray(list)) fail(`${label} must be a list`)
  if (list.length > max) fail(`${label} has more than ${max} rows`)
  return list.map((row, i) => map(row, i))
}

/**
 * A Family Finance bot payload → rows ready to upsert.
 * Throws FinanceInputError. Does not include updated_at; the database sets it.
 */
export function normalizeDigest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('payload must be an object')
  assertNoSecrets(input)

  const source = text(input.source, 'source', 40) || 'family-finance'

  const snapshots = take(input.snapshots, 'snapshots', LIMITS.snapshots, (row, i) => {
    const kind = requiredText(row?.period_kind, `snapshots[${i}].period_kind`, 20)
    if (!KINDS.has(kind)) fail(`snapshots[${i}].period_kind must be month or rolling_30`)
    const start = dateOrNull(row.period_start, `snapshots[${i}].period_start`)
    const end = dateOrNull(row.period_end, `snapshots[${i}].period_end`)
    if (start && end && end < start) fail(`snapshots[${i}] ends before it starts`)
    return {
      id: id(row.id, `snapshots[${i}].id`),
      period_kind: kind,
      period_label: requiredText(row.period_label, `snapshots[${i}].period_label`, 80),
      period_start: start,
      period_end: end,
      currency: text(row.currency, `snapshots[${i}].currency`, 3)?.toUpperCase() || 'USD',
      income_cents: money(row.income_cents, `snapshots[${i}].income_cents`),
      spend_cents: money(row.spend_cents, `snapshots[${i}].spend_cents`),
      savings_cents: money(row.savings_cents, `snapshots[${i}].savings_cents`, { allowNull: true, allowNegative: true }),
      headline: text(row.headline, `snapshots[${i}].headline`, 280),
      source,
      archived_at: null,
    }
  })
  if (!snapshots.length) fail('snapshots must include at least one period')
  for (const s of snapshots) {
    if (!CURRENCY.test(s.currency)) fail(`snapshot ${s.id} currency must be a 3-letter code`)
  }
  const snapIds = new Set()
  for (const s of snapshots) {
    if (snapIds.has(s.id)) fail(`duplicate snapshot id ${s.id}`)
    snapIds.add(s.id)
  }

  const periods = take(input.periods, 'periods', LIMITS.periods, (row, i) => {
    const start = dateOrNull(row?.period_start, `periods[${i}].period_start`)
    const end = dateOrNull(row?.period_end, `periods[${i}].period_end`)
    if (start && end && end < start) fail(`periods[${i}] ends before it starts`)
    const pid = id(row?.id, `periods[${i}].id`)
    if (!MONTH_ID.test(pid)) fail(`periods[${i}].id must be YYYY-MM`)
    return {
      id: pid,
      label: requiredText(row.label, `periods[${i}].label`, 20),
      period_start: start,
      period_end: end,
      income_cents: money(row.income_cents, `periods[${i}].income_cents`),
      spend_cents: money(row.spend_cents, `periods[${i}].spend_cents`),
      sort_order: int(row.sort_order, `periods[${i}].sort_order`, i),
      archived_at: null,
    }
  })
  assertUnique(periods, 'period')

  const items = take(input.items, 'items', LIMITS.items, (row, i) => {
    const kind = text(row?.kind, `items[${i}].kind`, 20) || 'bill'
    if (!ITEM_KINDS.has(kind)) fail(`items[${i}].kind must be bill, upcoming or watch`)
    const status = text(row?.status, `items[${i}].status`, 20) || 'upcoming'
    if (!STATUSES.has(status)) fail(`items[${i}].status must be upcoming, paid or watch`)
    return {
      id: id(row?.id, `items[${i}].id`),
      title: requiredText(row.title, `items[${i}].title`, 140),
      kind,
      amount_cents: money(row.amount_cents, `items[${i}].amount_cents`, { allowNull: true }),
      due_date: dateOrNull(row.due_date, `items[${i}].due_date`),
      status,
      note: text(row.note, `items[${i}].note`, 500),
      sort_order: int(row.sort_order, `items[${i}].sort_order`, i),
      archived_at: null,
    }
  })
  assertUnique(items, 'item')

  const notes = take(input.notes, 'notes', LIMITS.notes, (row, i) => ({
    id: id(row?.id, `notes[${i}].id`),
    body: requiredText(row?.body, `notes[${i}].body`, 1000),
    pinned: bool(row?.pinned, `notes[${i}].pinned`),
    archived_at: null,
  }))
  assertUnique(notes, 'note')

  return { snapshots, periods, items, notes }
}

function assertUnique(rows, label) {
  const seen = new Set()
  for (const r of rows) {
    if (seen.has(r.id)) fail(`duplicate ${label} id ${r.id}`)
    seen.add(r.id)
  }
}

/**
 * Given the normalized payload and the ids already in the database,
 * which rows to upsert and which previously-active ids to archive.
 * `existing` is { snapshots, periods, items, notes } of { id, archived_at }.
 */
export function planSync(digest, existing = {}) {
  const next = normalizeDigest(digest)
  const archive = {}
  for (const key of ['snapshots', 'periods', 'items', 'notes']) {
    const keep = new Set(next[key].map((r) => r.id))
    archive[key] = (existing[key] || [])
      .filter((r) => r && r.id && !r.archived_at && !keep.has(r.id))
      .map((r) => r.id)
  }
  return { upsert: next, archive }
}

function addUtcMonths(date, n) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1))
}

function monthId(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function isoDate(date) {
  return date.toISOString().slice(0, 10)
}

function monthEnd(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * Obviously fake figures for demo mode and for `--print-sample`.
 * Round placeholder amounts only. Not a real household.
 */
export function sampleDigest(now = new Date()) {
  const thisMonth = addUtcMonths(now, 0)
  const end = isoDate(monthEnd(thisMonth))
  const today = isoDate(now)
  const rollingStart = new Date(now.getTime() - 29 * 864e5)

  // Six made-up months. The shape is a gentle trend, not anyone's books.
  const trend = [
    [720000, 690000],
    [720000, 705000],
    [780000, 640000],
    [780000, 710000],
    [840000, 660000],
    [840000, 615000],
  ]
  const periods = trend.map(([income, spend], i) => {
    const d = addUtcMonths(thisMonth, i - (trend.length - 1))
    return {
      id: monthId(d),
      label: MONTHS[d.getUTCMonth()],
      period_start: isoDate(d),
      period_end: isoDate(monthEnd(d)),
      income_cents: income,
      spend_cents: spend,
      sort_order: i,
    }
  })

  const due = (days) => isoDate(new Date(now.getTime() + days * 864e5))

  return {
    source: 'sample',
    snapshots: [
      {
        id: 'month',
        period_kind: 'month',
        period_label: `Sample · ${MONTHS_LONG[thisMonth.getUTCMonth()]} ${thisMonth.getUTCFullYear()}`,
        period_start: isoDate(thisMonth),
        period_end: end,
        currency: 'USD',
        income_cents: 840000,
        spend_cents: 615000,
        savings_cents: 1250000,
        headline: 'Sample only: made-up month, income ahead of spend.',
      },
      {
        id: 'rolling-30',
        period_kind: 'rolling_30',
        period_label: 'Sample · rolling 30 days',
        period_start: isoDate(rollingStart),
        period_end: today,
        currency: 'USD',
        income_cents: 820000,
        spend_cents: 640000,
        savings_cents: 1250000,
        headline: 'Sample only: a made-up 30-day window.',
      },
    ],
    periods,
    items: [
      { id: 'sample-rent', title: 'Sample rent', kind: 'bill', amount_cents: 180000, due_date: due(3), status: 'upcoming', note: 'Placeholder, not a real bill.', sort_order: 0 },
      { id: 'sample-utilities', title: 'Sample utilities', kind: 'bill', amount_cents: 14200, due_date: due(8), status: 'upcoming', note: 'Placeholder.', sort_order: 1 },
      { id: 'sample-insurance', title: 'Sample insurance premium', kind: 'bill', amount_cents: 9600, due_date: due(14), status: 'upcoming', note: 'Placeholder.', sort_order: 2 },
      { id: 'sample-groceries', title: 'Sample grocery budget', kind: 'watch', amount_cents: 65000, due_date: null, status: 'watch', note: 'A sample watch item, not a balance.', sort_order: 3 },
    ],
    notes: [
      { id: 'sample-highlight', body: 'Placeholder highlight. These figures are synthetic and exist so the Finance tab has something to show before the bot is connected.', pinned: true },
      { id: 'sample-note', body: 'Sample note: the Family Finance bot replaces this whole feed. Do not put account numbers in the push.', pinned: false },
    ],
  }
}

function shapeSnap(row) {
  if (!row) return null
  const income = Number(row.income_cents) || 0
  const spend = Number(row.spend_cents) || 0
  return {
    id: row.id,
    period_kind: row.period_kind,
    period_label: row.period_label,
    period_start: row.period_start || null,
    period_end: row.period_end || null,
    currency: row.currency || 'USD',
    income_cents: income,
    spend_cents: spend,
    cashflow_cents: income - spend,
    savings_cents: row.savings_cents == null ? null : Number(row.savings_cents),
    headline: row.headline || null,
    source: row.source || null,
    updated_at: row.updated_at || null,
  }
}

/** Rows from the database, or a digest, → the view the Finance tab renders. */
export function presentFinance(input = {}) {
  const snapshots = (input.snapshots || []).filter((r) => !r.archived_at)
  const month = snapshots.find((s) => s.period_kind === 'month')
    || snapshots.find((s) => s.id === 'month')
    || null
  const rolling = snapshots.find((s) => s.period_kind === 'rolling_30')
    || snapshots.find((s) => s.id === 'rolling-30')
    || null
  const periods = (input.periods || [])
    .filter((r) => !r.archived_at)
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.id).localeCompare(String(b.id)))
    .map((r) => ({
      id: r.id,
      label: r.label,
      income_cents: Number(r.income_cents) || 0,
      spend_cents: Number(r.spend_cents) || 0,
    }))
  const items = (input.items || [])
    .filter((r) => !r.archived_at)
    .slice()
    .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))
      || (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const notes = (input.notes || [])
    .filter((r) => !r.archived_at)
    .slice()
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.created_at || '').localeCompare(String(a.created_at || '')))
  const stamps = [...snapshots, ...periods, ...items, ...notes].map((r) => r.updated_at).filter(Boolean).sort()
  const shapedMonth = shapeSnap(month)
  const shapedRolling = shapeSnap(rolling)
  return {
    currency: shapedMonth?.currency || shapedRolling?.currency || 'USD',
    month: shapedMonth,
    rolling: shapedRolling,
    periods,
    items,
    notes,
    updatedAt: stamps.at(-1) || null,
    empty: !shapedMonth && !shapedRolling && !periods.length && !items.length && !notes.length,
  }
}

/** USD (or another ISO currency) from integer cents. Whole dollars drop the cents. */
export function formatMoney(cents, currency = 'USD') {
  if (cents == null || Number.isNaN(Number(cents))) return '—'
  const n = Number(cents)
  const frac = n % 100 === 0 ? 0 : 2
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency, minimumFractionDigits: frac, maximumFractionDigits: frac,
    }).format(n / 100)
  } catch {
    return `${(n / 100).toFixed(frac)} ${currency}`
  }
}
