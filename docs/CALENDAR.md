# Calendar tab

Day / week / month / year views at `/calendar` (Central time, read-only).

- Data: `calendar_items` (dated items, each with a source) and `calendar_gaps` (the
  "Missing information" card), from `supabase/migrations/20261208_06_calendar_items.sql`.
- Read path: `/api/calendar` (needs the password cookie) -> `public.calendar_query(server key)`.
  Tables have RLS on, a family-members select policy, and no anon grants.
- The rows are personal and are **not** in this repo. They were loaded with the owner's SQL
  access; the sourced list lives on the box at `/workspace/desk/yearly-calendar-items.md`.
- Never stored: passport, licence, green-card or VIN numbers. Only document type and dates.
- Citizenship dates typed on the page are not saved.
- Dates are Chicago calendar dates and local clock times (see `src/lib/calendarModel.js`, tests in
  `tests/calendar.test.mjs`).
