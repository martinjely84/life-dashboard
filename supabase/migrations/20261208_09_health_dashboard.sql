-- ============================================================
-- Health Bot deep dive — migration 09 (additive)
--
-- Storage for /bots/health-bot: a "Heart valve history" timeline and a
-- "Current ear issue" summary. This is MEDICAL data, so:
--   * the rows are NOT in this repository (it is public); they are loaded
--     with the owner's SQL access from the Health Bot's own file
--   * RLS on, family-members select only, no anon grants
--   * the browser reads through /api/dash (needs the password cookie) →
--     health_dash_read(server key); there is no browser write path
--
-- Nothing existing is altered (dash_read() is untouched; this is a new function).
-- Safe to re-run. The tables start EMPTY: the panels show "Health Bot to fill".
-- ============================================================

create table if not exists health_dashboard_entries (
  id          text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  panel       text not null check (panel in ('heart_valve', 'ear')),
  kind        text not null default 'event' check (kind in ('event', 'summary', 'detail', 'next_step')),
  title       text not null,
  detail      text,
  happened_on date,                       -- timeline date when known
  date_label  text,                       -- '2019', 'Aug 2026', …
  status      text,                       -- free label supplied by Health Bot
  source      text,                       -- where Health Bot got it (visit note, portal, …)
  sort_order  integer not null default 0,
  archived_at timestamptz,
  updated_at  timestamptz not null default now()
);
create index if not exists health_dashboard_entries_idx on health_dashboard_entries (panel, sort_order, happened_on);

do $$
begin
  if exists (select 1 from pg_proc where proname = 'touch_updated_at') then
    drop trigger if exists health_dashboard_entries_touch on health_dashboard_entries;
    create trigger health_dashboard_entries_touch before update on health_dashboard_entries
      for each row execute function touch_updated_at();
  end if;
  alter table health_dashboard_entries enable row level security;
  drop policy if exists family_members on health_dashboard_entries;
  create policy family_members on health_dashboard_entries for select to authenticated
    using ((select public.is_family_member()));
  revoke all on table health_dashboard_entries from anon, authenticated, public;
  grant select on table health_dashboard_entries to authenticated;
end $$;

create or replace function public.health_dash_read(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  return jsonb_build_object('entries', coalesce((
    select jsonb_agg(to_jsonb(e) order by e.panel, e.sort_order, e.happened_on nulls last, e.id)
      from health_dashboard_entries e where e.archived_at is null), '[]'::jsonb));
end
$$;
revoke all on function public.health_dash_read(text) from public;
grant execute on function public.health_dash_read(text) to anon;
