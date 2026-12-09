-- ============================================================
-- Calendar views — migration 06 (additive)
--
-- Two small tables behind the Calendar tab (day / week / month / year):
--   calendar_items  dated household items (appointments, expiries, school
--                   dates, deadlines, recurring events), each with its source
--   calendar_gaps   the "Missing information" card: what is still needed to
--                   fill the yearly calendar, grouped by person / vehicle /
--                   provider
-- Dates are Chicago calendar dates and local clock times, never instants.
--
-- Not stored, by design: passport, licence, green-card or VIN numbers. Only
-- document type + issue/expiry dates.
--
-- Same family-only pattern as the bots tables: signed-in family members can
-- read; the browser never writes; no anon policy or grant. With the password
-- gate (migration 05) the Vercel function /api/calendar reads through
-- public.calendar_query(), which checks the same server key as gate_query().
-- Safe to re-run. Nothing is dropped or renamed. The rows themselves are NOT
-- in this repository (they are personal); they are loaded with the owner's
-- SQL access.
-- ============================================================

create table if not exists calendar_items (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  title        text not null,
  who          text,
  category     text not null check (category in
                 ('dental','medical','vehicle','document','school','family','travel','birthday','home','admin')),
  kind         text not null default 'event' check (kind in ('event','expiry','window','deadline')),
  start_date   date not null,
  end_date     date,                       -- inclusive; null = single day
  start_time   time,                       -- Chicago wall clock; null = all day
  end_time     time,
  recur        text check (recur in ('weekly','yearly')),
  recur_until  date,
  approx       boolean not null default false,   -- month-only or estimated date
  note         text,
  source       text not null,
  archived_at  timestamptz,
  updated_at   timestamptz not null default now(),
  constraint calendar_items_span check (end_date is null or end_date >= start_date)
);
create index if not exists calendar_items_start_idx on calendar_items (start_date);

create table if not exists calendar_gaps (
  id          uuid primary key default gen_random_uuid(),
  group_name  text not null,
  who         text,
  field       text not null,
  note        text,
  status      text not null default 'unknown' check (status in ('unknown','not_stored','found')),
  sort_order  integer not null default 0,
  archived_at timestamptz,
  updated_at  timestamptz not null default now()
);

do $$
begin
  if exists (select 1 from pg_proc where proname = 'touch_updated_at') then
    drop trigger if exists calendar_items_touch on calendar_items;
    create trigger calendar_items_touch before update on calendar_items
      for each row execute function touch_updated_at();
    drop trigger if exists calendar_gaps_touch on calendar_gaps;
    create trigger calendar_gaps_touch before update on calendar_gaps
      for each row execute function touch_updated_at();
  end if;
end $$;

-- ── RLS: family members read; service role writes ──────────
do $$
declare t text;
begin
  foreach t in array array['calendar_items', 'calendar_gaps'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists family_members on %I', t);
    execute format(
      'create policy family_members on %I for select to authenticated '
      'using ((select public.is_family_member()))', t);
    execute format('revoke all on table %I from anon, authenticated, public', t);
    execute format('grant select on table %I to authenticated', t);
  end loop;
end $$;

-- ── Password-gate read path ────────────────────────────────
-- /api/calendar (needs the signed password cookie) calls this with the server
-- key. Read-only; anon can call it but gate_key_ok() refuses without the key.
create or replace function public.calendar_query(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'title', title, 'who', who, 'category', category, 'kind', kind,
        'start_date', start_date, 'end_date', end_date,
        'start_time', to_char(start_time, 'HH24:MI'), 'end_time', to_char(end_time, 'HH24:MI'),
        'recur', recur, 'recur_until', recur_until, 'approx', approx, 'note', note, 'source', source)
        order by start_date, start_time nulls first, id)
      from calendar_items where archived_at is null), '[]'::jsonb),
    'gaps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'group_name', group_name, 'who', who, 'field', field, 'note', note, 'status', status)
        order by sort_order, field)
      from calendar_gaps where archived_at is null), '[]'::jsonb)
  );
end
$$;
revoke all on function public.calendar_query(text) from public;
grant execute on function public.calendar_query(text) to anon;
