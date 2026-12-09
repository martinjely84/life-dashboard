-- ============================================================
-- Projects & Ideas — migration 10 (additive)
--
-- One new table behind the "Projects & Ideas" tab (/projects):
--   projects_ideas  title (required), description, status (idea / in progress /
--                   done), a free-text category tag, where it came from
--                   (source, e.g. 'Claude' or 'manual', plus optional
--                   source_title and source_url), created / updated stamps.
-- Starts EMPTY: nothing is seeded.
--
-- Access follows the password gate: RLS on, family-members select only, no
-- anon grants. The browser reaches it only through /api/plan (needs the signed
-- password cookie), which calls the two NEW functions below with the server
-- key (gate_key_ok()). plan_read(), plan_write() and every other existing
-- object are untouched.
-- Safe to re-run. Nothing is dropped or altered.
-- ============================================================

create table if not exists projects_ideas (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(btrim(title)) between 1 and 300),
  description  text check (description is null or length(description) <= 4000),
  status       text not null default 'idea' check (status in ('idea', 'in_progress', 'done')),
  category     text check (category is null or length(category) <= 100),   -- free text (dashboard domains offered as suggestions)
  source       text not null default 'manual' check (length(source) <= 100),  -- 'manual', 'Claude', a bot name, …
  source_title text check (source_title is null or length(source_title) <= 300),
  source_url   text check (source_url is null or source_url ~ '^https?://'),
  archived_at  timestamptz,                    -- delete = archive
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists projects_ideas_status_idx on projects_ideas (status, updated_at desc);

do $$
begin
  if exists (select 1 from pg_proc where proname = 'touch_updated_at') then
    drop trigger if exists projects_ideas_touch on projects_ideas;
    create trigger projects_ideas_touch before update on projects_ideas
      for each row execute function touch_updated_at();
  end if;
  alter table projects_ideas enable row level security;
  drop policy if exists family_members on projects_ideas;
  create policy family_members on projects_ideas for select to authenticated
    using ((select public.is_family_member()));
  revoke all on table projects_ideas from anon, authenticated, public;
  grant select on table projects_ideas to authenticated;
end $$;

-- ── Read (server key required) ──
create or replace function public.projects_read(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  return jsonb_build_object('items', coalesce((
    select jsonb_agg(to_jsonb(p) order by p.updated_at desc, p.created_at desc)
      from projects_ideas p where p.archived_at is null), '[]'::jsonb));
end
$$;
revoke all on function public.projects_read(text) from public;
grant execute on function public.projects_read(text) to anon;

-- ── Fixed write operations (server key required) ──
-- project_save with no id inserts; with an id it updates. Bulk inserts can also
-- go straight into projects_ideas with SQL.
create or replace function public.projects_write(p_key text, p_op text, p_data jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  v_uuid uuid;
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_op = 'project_save' then
    if coalesce(p_data->>'id', '') = '' then
      if btrim(coalesce(p_data->>'title', '')) = '' then
        raise exception 'a project or idea needs a title' using errcode = '22023';
      end if;
      insert into projects_ideas (title, description, status, category, source, source_title, source_url)
      values (btrim(p_data->>'title'), nullif(btrim(coalesce(p_data->>'description', '')), ''),
              coalesce(nullif(p_data->>'status', ''), 'idea'), nullif(btrim(coalesce(p_data->>'category', '')), ''),
              coalesce(nullif(btrim(p_data->>'source'), ''), 'manual'),
              nullif(btrim(coalesce(p_data->>'source_title', '')), ''), nullif(btrim(coalesce(p_data->>'source_url', '')), ''))
      returning id into v_uuid;
    else
      v_uuid := (p_data->>'id')::uuid;
      if p_data ? 'title' and btrim(coalesce(p_data->>'title', '')) = '' then
        raise exception 'a project or idea needs a title' using errcode = '22023';
      end if;
      update projects_ideas set
        title        = case when p_data ? 'title' then btrim(p_data->>'title') else title end,
        description  = case when p_data ? 'description' then nullif(btrim(coalesce(p_data->>'description', '')), '') else description end,
        status       = case when p_data ? 'status' then p_data->>'status' else status end,
        category     = case when p_data ? 'category' then nullif(btrim(coalesce(p_data->>'category', '')), '') else category end,
        source       = case when p_data ? 'source' then coalesce(nullif(btrim(p_data->>'source'), ''), 'manual') else source end,
        source_title = case when p_data ? 'source_title' then nullif(btrim(coalesce(p_data->>'source_title', '')), '') else source_title end,
        source_url   = case when p_data ? 'source_url' then nullif(btrim(coalesce(p_data->>'source_url', '')), '') else source_url end
       where id = v_uuid and archived_at is null;
      if not found then raise exception 'unknown project or idea' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_uuid);

  elsif p_op = 'project_status' then
    update projects_ideas set status = p_data->>'status'
     where id = (p_data->>'id')::uuid and archived_at is null;
    if not found then raise exception 'unknown project or idea' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);

  elsif p_op = 'project_delete' then
    update projects_ideas set archived_at = now()
     where id = (p_data->>'id')::uuid and archived_at is null;
    if not found then raise exception 'unknown project or idea' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'unknown operation' using errcode = '22023';
end
$$;
revoke all on function public.projects_write(text, text, jsonb) from public;
grant execute on function public.projects_write(text, text, jsonb) to anon;
