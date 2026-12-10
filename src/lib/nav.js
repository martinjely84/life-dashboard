// Address bar ↔ the view the app shows. Recurring and Renewables used to be
// their own tabs; those paths now open the matching section of Schedules.

export const PATHS = {
  dashboard: '/',
  calendar: '/calendar', ceo: '/ceo',
  habits: '/habits', goals: '/goals', schedules: '/schedules', projects: '/projects', quotes: '/quotes', affirmations: '/affirmations',
}

// Dashboard is the home tab and Lists is second. The rest keep their previous order.
export const NAV = [
  { name: 'dashboard', label: 'Dashboard' },
  { name: 'lists', label: 'Lists' },
  { name: 'calendar', label: 'Calendar' },
  { name: 'ceo', label: 'CEO' },
  { name: 'today', label: 'Today' },
  { name: 'habits', label: 'Habits' },
  { name: 'goals', label: 'Goals' },
  { name: 'schedules', label: 'Schedules' },
  { name: 'projects', label: 'Projects & Ideas' },
  { name: 'quotes', label: 'Quotes' },
  { name: 'affirmations', label: 'Affirmations' },
  { name: 'meals', label: 'Meals' },
]

// Old Family board, Finance and Bots addresses. They no longer have pages.
export const REMOVED_PATH = /^\/(board|finance|bots)(\/.*)?$/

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
  if (path === '/') return { name: 'dashboard' }
  if (REMOVED_PATH.test(path)) return { name: 'dashboard', removed: true }
  if (path === '/calendar') return { name: 'calendar' }
  if (path === '/ceo') return { name: 'ceo' }
  const section = LEGACY_SCHEDULE[path]
  if (section) return { name: 'schedules', section }
  for (const v of PLAN_VIEWS) if (path === `/${v}`) return { name: v }
  return { name: 'dashboard', fallback: true }
}

export function pathForView(v) {
  return PATHS[v.name] || '/'
}

export function schedulesSectionUrl(section) {
  return `/schedules#${section}`
}
