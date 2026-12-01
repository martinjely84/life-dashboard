-- ============================================================
-- Finance tab — migration 03 (additive)
--
-- A rolling household summary the Family Finance bot pushes with the
-- service-role key (scripts/sync-finance/push.mjs). Signed-in family
-- members can read it. There is no anon policy, and anon is revoked
-- explicitly so a later default privilege cannot open the table.
--
-- Run after migration 01 (it uses is_family_member()). Safe before or
-- after migration 02. Safe to re-run. Nothing is dropped or renamed.
--
-- Store summaries only: income, spend, a savings snapshot, upcoming
-- items and short notes. Do not put account numbers, salaries or
-- mortgage details in these columns.
-- ============================================================

-- ── CURRENT PERIODS (month + rolling 30 days) ──────────────
create table if not exists finance_snapshots (
  id             text primary key,
  period_kind    text not null check (period_kind in ('month', 'rolling_30')),
  period_label   text not null,
  period_start   date,
  period_end     date,
  currency       text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  income_cents   bigint not null check (income_cents >= 0),
  spend_cents    bigint not null check (spend_cents >= 0),
  savings_cents  bigint,
  headline       text,
  source         text not null default 'family-finance',
  archived_at    timestamptz,
  updated_at     timestamptz not null default now(),
  constraint finance_snapshots_range check (period_end is null or period_start is null or period_end >= period_start)
);

-- ── MONTHLY TREND ──────────────────────────────────────────
create table if not exists finance_periods (
  id            text primary key check (id ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  label         text not null,
  period_start  date,
  period_end    date,
  income_cents  bigint not null check (income_cents >= 0),
  spend_cents   bigint not null check (spend_cents >= 0),
  sort_order    integer not null default 0,
  archived_at   timestamptz,
  updated_at    timestamptz not null default now(),
  constraint finance_periods_range check (period_end is null or period_start is null or period_end >= period_start)
);

-- ── UPCOMING ITEMS ─────────────────────────────────────────
create table if not exists finance_items (
  id            text primary key,
  title         text not null,
  kind          text not null default 'bill' check (kind in ('bill', 'upcoming', 'watch')),
  amount_cents  bigint check (amount_cents is null or amount_cents >= 0),
  due_date      date,
  status        text not null default 'upcoming' check (status in ('upcoming', 'paid', 'watch')),
  note          text,
  sort_order    integer not null default 0,
  archived_at   timestamptz,
  updated_at    timestamptz not null default now()
);

-- ── NOTES / HIGHLIGHTS ─────────────────────────────────────
create table if not exists finance_notes (
  id           text primary key,
  body         text not null,
  pinned       boolean not null default false,
  created_at   timestamptz not null default now(),
  archived_at  timestamptz,
  updated_at   timestamptz not null default now()
);

drop trigger if exists finance_snapshots_touch on finance_snapshots;
create trigger finance_snapshots_touch before update on finance_snapshots
  for each row execute function touch_updated_at();
drop trigger if exists finance_periods_touch on finance_periods;
create trigger finance_periods_touch before update on finance_periods
  for each row execute function touch_updated_at();
drop trigger if exists finance_items_touch on finance_items;
create trigger finance_items_touch before update on finance_items
  for each row execute function touch_updated_at();
drop trigger if exists finance_notes_touch on finance_notes;
create trigger finance_notes_touch before update on finance_notes
  for each row execute function touch_updated_at();

-- ── RLS: family members read; service role writes ──────────
-- Same is_family_member() check as migration 01. SELECT only, so a
-- signed-in browser cannot overwrite what the bot pushed. The
-- service-role key bypasses RLS, which is how the push script writes.
do $$
declare t text;
begin
  foreach t in array array[
    'finance_snapshots', 'finance_periods', 'finance_items', 'finance_notes'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists family_members on %I', t);
    execute format(
      'create policy family_members on %I for select to authenticated '
      'using ((select public.is_family_member()))', t);
    execute format('revoke all on table %I from anon, authenticated, public', t);
    execute format('grant select on table %I to authenticated', t);
  end loop;
end $$;

-- ── REALTIME (the open Finance tab updates when the bot pushes) ──
do $$
declare t text;
begin
  foreach t in array array[
    'finance_snapshots', 'finance_periods', 'finance_items', 'finance_notes'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;
