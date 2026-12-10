// Address bar ↔ the view the app shows. Recurring and Renewables used to be
// their own tabs; those paths now open the matching section of Schedules.

export const PATHS = {
  board: '/board', finance: '/finance', calendar: '/calendar', ceo: '/ceo',
  habits: '/habits', goals: '/goals', schedules: '/schedules', projects: '/projects', quotes: '/quotes', affirmations: '/affirmations',
}

export const PLAN_VIEWS = ['habits', 'goals', 'schedules', 'projects', 'quotes', 'affirmations']

export const SCHEDULE_SECTIONS = [
  { id: 'schedules', label: 'Schedules' },
  { id: 'recurring', label: 'Recurring' },
  { id: 'renewables', label: 'Renewables' },
]

const LEGACY_SCHEDULE = {
  '/recurring': 'recurring',
  '/renewables': 'renewables',
}

export function normalizePath(pathname) {
  const path = String(pathname || '/').replace(/\/+$/, '')
  return path || '/'
}

/** View for a pathname. Legacy schedule paths include `section` for the anchor. */
export function viewFromPathname(pathname) {
  const path = normalizePath(pathname)
  if (path === '/board') return { name: 'board' }
  if (path === '/finance') return { name: 'finance' }
  if (path === '/calendar') return { name: 'calendar' }
  if (path === '/ceo') return { name: 'ceo' }
  const section = LEGACY_SCHEDULE[path]
  if (section) return { name: 'schedules', section }
  for (const v of PLAN_VIEWS) if (path === `/${v}`) return { name: v }
  const m = path.match(/^\/bots(?:\/([^/]+))?$/)
  if (m) return { name: 'bots', slug: m[1] ? decodeURIComponent(m[1]) : null }
  return { name: 'dashboard' }
}

export function pathForView(v) {
  if (v.name === 'bots') return v.slug ? `/bots/${encodeURIComponent(v.slug)}` : '/bots'
  return PATHS[v.name] || '/'
}

export function schedulesSectionUrl(section) {
  return `/schedules#${section}`
}
