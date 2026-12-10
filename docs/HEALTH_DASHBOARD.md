# Health Bot deep dive

The `/bots/health-bot` page has been removed. The table and `/api/dash?board=health-bot` are unchanged.

Two panels: **Heart valve history** (timeline) and **Current ear issue** (summary).

- Table: `health_dashboard_entries` (migration `20261208_09_health_dashboard.sql`). Medical data:
  RLS on, family-members select only, no anon grants. The browser reads through
  `/api/dash?board=health-bot` (password cookie) → `health_dash_read(server key)`. There is no browser write path.
- **The rows are never committed here (this repo is public).** Health Bot supplies
  `/workspace/health/dashboard-section.md` (or `.json`); the owner loads it with SQL access.
- Row shape: `id` (slug), `panel` (`heart_valve` | `ear`), `kind` (`event` | `summary` | `detail` | `next_step`),
  `title`, `detail`, `happened_on` (date) and/or `date_label`, `status`, `source`, `sort_order`.
- Empty tables render "Health Bot to fill". Nothing is inferred or invented by the app.
