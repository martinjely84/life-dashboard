// Pure helpers for the CEO roster (no Supabase import, so node:test can load them).

export const LANE_ORDER = [
  'Command & ops', 'Family & kids', 'Spouse', 'Health & fitness', 'Money & tax', 'Career & learning',
  'Ventures & side projects', 'Travel & food', 'Build & dev',
]

export const STATUS = {
  active: { label: 'Active', cls: 'ok' },
  new: { label: 'New', cls: 'new' },
  watch: { label: 'Watch', cls: 'warn' },
  halted: { label: 'Halted', cls: 'bad' },
  paused: { label: 'Paused', cls: 'mute' },
}

const SAMPLE_AT = '2026-01-05T15:00:00Z'
export function sampleBots() {
  const bot = (id, name, lane, domain_ids, status, role, last_update, open_items, n) => ({
    id, name, lane, domain_ids, status, role, last_update, last_update_at: SAMPLE_AT, last_update_src: 'sample data',
    status_note: null, open_items, open_count: open_items.length, sort_order: n,
  })
  return {
    bots: [
      bot('sample-ops', 'Sample Ops', 'Command & ops', [], 'active', 'Sample: routes work between the other bots.', 'Sample update: morning round finished.', ['Sample open item'], 1),
      bot('sample-family', 'Sample Family', 'Family & kids', ['family'], 'active', 'Sample: family logistics.', 'Sample update: week planned.', [], 2),
      bot('sample-money', 'Sample Money', 'Money & tax', ['money'], 'watch', 'Sample: household money picture.', 'Sample update: one charge to check.', ['Check a sample charge'], 3),
    ],
    updates: [
      { id: 'u1', bot_id: 'sample-ops', kind: 'update', text: 'Sample update: morning round finished.', owner: 'sample', created_at: SAMPLE_AT },
      { id: 'u2', bot_id: 'sample-money', kind: 'status', text: 'Status active → watch: sample.', owner: 'sample', created_at: SAMPLE_AT },
    ],
  }
}

export const groupByLane = (bots) => {
  const lanes = [...new Set(bots.map((b) => b.lane || 'Other'))]
    .sort((a, b) => (LANE_ORDER.indexOf(a) + 1 || 99) - (LANE_ORDER.indexOf(b) + 1 || 99))
  return lanes.map((lane) => ({ lane, bots: bots.filter((b) => (b.lane || 'Other') === lane) }))
}

export const botsForDomain = (bots, domainId) => bots.filter((b) => (b.domain_ids || []).includes(domainId))
