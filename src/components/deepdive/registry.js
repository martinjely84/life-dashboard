// Tier 2: which bots have a custom deep-dive module on /bots/<slug>.
// Add a bot by writing a module and one entry here; every other bot page
// keeps the standard roster layout.
import { lazy } from 'react'

export const DEEP_DIVES = {
  'personal-trainer': {
    title: 'Fitness dashboard',
    blurb: 'Training records, calories, heart rate and sleep over time.',
    load: lazy(() => import('./TrainerDashboard')),
    sources: [
      { name: 'Apple Health', state: 'missing', note: 'Not connected. Needs the iPhone (Health Auto Export → webhook, or the Grok Bot iPhone bridge).' },
      { name: 'Garmin Venu 3', state: 'partial', note: 'No live feed. Readings below were read by Personal Trainer from Garmin Connect, Oct 12–22, 2026.' },
      { name: 'Manual log', state: 'ok', note: 'HOTWORX bike times from Martin and console photos.' },
    ],
  },
  career: {
    title: 'Career dashboard',
    blurb: 'Timeline, development areas, target state and scheduled check-ins.',
    load: lazy(() => import('./CareerDashboard')),
    sources: [
      { name: 'Career bot notes', state: 'ok', note: 'Profile, certifications and open items on the box (Dec 8, 2026).' },
      { name: 'ASQ / Coursera', state: 'partial', note: 'From the study notes and the weekly Coursera check; no live link.' },
      { name: 'LinkedIn', state: 'missing', note: 'Not connected. Profile URL and resume still to come from Martin.' },
    ],
  },
  'health-bot': {
    title: 'Health dashboard',
    blurb: 'Heart valve history and the current ear issue, as supplied by Health Bot.',
    load: lazy(() => import('./HealthDashboard')),
    sources: [
      { name: 'Health Bot notes', state: 'missing', note: 'Waiting for Health Bot to supply its dashboard section. Nothing has been entered yet.' },
    ],
  },
}

export const hasDeepDive = (slug) => Boolean(DEEP_DIVES[slug])
