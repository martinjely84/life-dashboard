# Bot dashboards (two tiers)

## Tier 1: `/ceo`
One card per bot from `bots` (+ `bot_updates`), read through the gated `/api/db`.
Order: header → key-metrics strip (bots · active/idle · watch/halted · quiet 7+ days ·
open items · waiting on Martin · updates in 24 h) → career check-ins due banner →
"Waiting on Martin" list → filters → cards grouped by lane (role, status, last update
in CT, open count + top item, "Dashboard ›" badge when a deep dive exists).
"Waiting on Martin" counts the synced open items (first 12 per bot) that name Martin
or are addressed to "you".

## Tier 2: `/bots/<slug>`
`src/components/deepdive/registry.js` maps a slug to a lazy module and its data-source
status. `DeepDive.jsx` renders the frame (title, source chips, module) above the
standard roster panels ("Desk status"). Bots without an entry keep the standard page.
To add one: write `XDashboard.jsx`, add an entry to `DEEP_DIVES`, and if it needs
data, add a board to `dash_read()` and `api/dash.js`.

## Data path
Browser → `/api/dash` (needs the `cc_gate` cookie) → `dash_read(p_key, board)` /
`dash_checkin_answer(p_key, id, answer)` (security definer, `gate_key_ok()`).
Tables (migration 07) have RLS on, family-only select for authenticated, no anon grants.
`gate_query()` is not changed.

## Filling health data later
`health_metrics` is one row per (person, metric, Central date, source); a feed upserts on
that key. Metrics: resting_hr, avg_hr, peak_hr, hrv_ms, sleep_minutes, sleep_score,
active_kcal, total_kcal, steps, body_battery, weight_lb, vo2max. Workouts go to
`training_sessions` with a unique `source_ref` (the feed's workout id).
Realistic feeds:
- **Apple Health**: the "Health Auto Export" iPhone app (REST API automation) posting JSON to
  a small authenticated webhook (a future `api/health-ingest.js` with its own secret), or the
  Grok Bot iPhone bridge. A server cannot read HealthKit directly.
- **Garmin**: the Garmin Connect Developer Program (Health API) needs Garmin's business approval;
  otherwise Garmin → Apple Health sync on the phone and use the Apple Health route, or a
  read-only evening read from Garmin Connect web (what Personal Trainer did in Oct 2026).
