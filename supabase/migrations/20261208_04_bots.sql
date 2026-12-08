-- ============================================================
-- Bots tab — migration 04 (additive)
--
-- A read-only mirror of the Grok Bot desk roster (one row per bot, plus a
-- short update feed per bot) so the web app can show a Bots tab and one
-- page per bot. The box Command Centre is the source of truth; it pushes
-- here with the service-role key (`cc bot push`) or, with no key, by
-- running the SQL printed by `cc bot export --sql` (see README-bots.md in
-- the box Command Centre and docs/BOX_SYNC.md).
--
-- Signed-in family members can read; nobody can write from the browser.
-- No anon policy, and anon is revoked explicitly (same pattern as 03).
--
-- Run after migration 01 (it uses is_family_member() and touch_updated_at()).
-- Safe to re-run. Nothing is dropped or renamed.
--
-- Store summaries only: short status lines and open-item titles. No
-- account numbers, passwords, keys or full documents.
-- ============================================================

create table if not exists bots (
  id              text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),   -- slug, e.g. 'family-finance'
  name            text not null,
  role            text,
  lane            text,                                   -- life area on the box ('Money & tax', …)
  domain_ids      text[] not null default '{}',           -- Life Domain cards this bot shows on (domains.id)
  status          text not null default 'active' check (status in ('active', 'new', 'watch', 'halted', 'paused')),
  status_note     text,
  last_update     text,
  last_update_at  timestamptz,
  last_update_src text,
  open_items      jsonb not null default '[]'::jsonb,     -- array of short strings (first 12)
  open_count      integer not null default 0,
  sort_order      integer not null default 0,
  archived_at     timestamptz,
  updated_at      timestamptz not null default now()
);

create table if not exists bot_updates (
  id          text primary key,
  bot_id      text not null references bots(id) on delete cascade,
  kind        text not null default 'update' check (kind in ('update', 'status', 'items', 'note')),
  text        text not null,
  owner       text,
  created_at  timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists bot_updates_bot_idx on bot_updates (bot_id, created_at desc);

drop trigger if exists bots_touch on bots;
create trigger bots_touch before update on bots
  for each row execute function touch_updated_at();

-- ── RLS: family members read; service role writes ──────────
do $$
declare t text;
begin
  foreach t in array array['bots', 'bot_updates'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists family_members on %I', t);
    execute format(
      'create policy family_members on %I for select to authenticated '
      'using ((select public.is_family_member()))', t);
    execute format('revoke all on table %I from anon, authenticated, public', t);
    execute format('grant select on table %I to authenticated', t);
  end loop;
end $$;

-- ── REALTIME (the open Bots tab updates when the box pushes) ──
do $$
declare t text;
begin
  foreach t in array array['bots', 'bot_updates'] loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;
