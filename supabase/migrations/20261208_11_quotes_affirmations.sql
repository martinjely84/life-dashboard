-- ============================================================
-- Quotes & Affirmations — migration 11 (additive)
--
-- Two new tables behind the Quotes (/quotes) and Affirmations
-- (/affirmations) tabs:
--   quotes        text (required), author (optional), book, themes[], is_example, date added
--   affirmations  text (required), book, themes[], is_example, date added
--
-- Bot-facing read functions (security definer). The forms the owner runs with
-- SQL access take no key: random_quote(book, theme), list_quotes(limit, book,
-- theme), random_affirmation(theme), list_affirmations(limit, theme). The
-- server-key forms (random_quote_gated, …) are for a server route.
-- Themes are matched case-insensitively; book is a case-insensitive substring.
-- Browser path: /api/plan?board=quotes|affirmations (password cookie) →
-- quotes_read(server key, board); writes → quotes_write(server key, op, data).
--
-- RLS on, family-members select only, no anon grants. Nothing existing is
-- altered. Safe to re-run. The 6 example rows are NOT in this file (public
-- repo); they are loaded with the owner's SQL access.
-- ============================================================

create table if not exists quotes (
  id          uuid primary key default gen_random_uuid(),
  text        text not null check (length(btrim(text)) between 1 and 2000),
  author      text check (author is null or length(author) <= 200),
  book        text check (book is null or length(book) <= 200),      -- source book, optional
  themes      text[] not null default '{}',                           -- e.g. productivity, mindset
  approval    text not null default 'approved' check (approval in ('pending', 'approved')),
  created_by  text not null default 'martin' check (created_by in ('martin', 'anchor', 'ceo')),
  drafted_reason text check (drafted_reason is null or length(drafted_reason) <= 500),  -- which conversation theme prompted a draft
  is_example  boolean not null default false,
  archived_at timestamptz,                    -- delete = archive
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists affirmations (
  id          uuid primary key default gen_random_uuid(),
  text        text not null check (length(btrim(text)) between 1 and 2000),
  book        text check (book is null or length(book) <= 200),
  themes      text[] not null default '{}',
  approval    text not null default 'approved' check (approval in ('pending', 'approved')),
  created_by  text not null default 'martin' check (created_by in ('martin', 'anchor', 'ceo')),
  drafted_reason text check (drafted_reason is null or length(drafted_reason) <= 500),
  is_example  boolean not null default false,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);


-- Columns added after the first apply of this migration (approval workflow).
alter table quotes add column if not exists approval text not null default 'approved';
alter table quotes drop constraint if exists quotes_approval_check;
alter table quotes add constraint quotes_approval_check check (approval in ('pending', 'approved'));
alter table quotes add column if not exists created_by text not null default 'martin';
alter table quotes drop constraint if exists quotes_created_by_check;
alter table quotes add constraint quotes_created_by_check check (created_by in ('martin', 'anchor', 'ceo'));
alter table quotes add column if not exists drafted_reason text;

alter table affirmations add column if not exists approval text not null default 'approved';
alter table affirmations drop constraint if exists affirmations_approval_check;
alter table affirmations add constraint affirmations_approval_check check (approval in ('pending', 'approved'));
alter table affirmations add column if not exists created_by text not null default 'martin';
alter table affirmations drop constraint if exists affirmations_created_by_check;
alter table affirmations add constraint affirmations_created_by_check check (created_by in ('martin', 'anchor', 'ceo'));
alter table affirmations add column if not exists drafted_reason text;

do $$
declare t text;
begin
  foreach t in array array['quotes', 'affirmations'] loop
    if exists (select 1 from pg_proc where proname = 'touch_updated_at') then
      execute format('drop trigger if exists %I on %I', t || '_touch', t);
      execute format('create trigger %I before update on %I for each row execute function touch_updated_at()', t || '_touch', t);
    end if;
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists family_members on %I', t);
    execute format('create policy family_members on %I for select to authenticated using ((select public.is_family_member()))', t);
    execute format('revoke all on table %I from anon, authenticated, public', t);
    execute format('grant select on table %I to authenticated', t);
  end loop;
end $$;

-- ── Browser read (server key required) ──
create or replace function public.quotes_read(p_key text, p_board text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  if p_board = 'quotes' then
    return jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at, q.id)
                                                   from quotes q where q.archived_at is null), '[]'::jsonb));
  elsif p_board = 'affirmations' then
    return jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at, a.id)
                                                   from affirmations a where a.archived_at is null), '[]'::jsonb));
  end if;
  raise exception 'unknown board' using errcode = '22023';
end
$$;
revoke all on function public.quotes_read(text, text) from public;
grant execute on function public.quotes_read(text, text) to anon;

-- ── Browser writes: fixed operations (server key required) ──
create or replace function public.quotes_write(p_key text, p_op text, p_data jsonb)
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

  if p_op = 'quote_save' then
    if coalesce(p_data->>'id', '') = '' then
      if btrim(coalesce(p_data->>'text', '')) = '' then raise exception 'a quote needs text' using errcode = '22023'; end if;
      insert into quotes (text, author, book, themes, is_example)
      values (btrim(p_data->>'text'), nullif(btrim(coalesce(p_data->>'author', '')), ''),
              nullif(btrim(coalesce(p_data->>'book', '')), ''), public.qa_themes(p_data->'themes'), false)
      returning id into v_uuid;
    else
      v_uuid := (p_data->>'id')::uuid;
      if p_data ? 'text' and btrim(coalesce(p_data->>'text', '')) = '' then raise exception 'a quote needs text' using errcode = '22023'; end if;
      update quotes set
        text       = case when p_data ? 'text' then btrim(p_data->>'text') else text end,
        author     = case when p_data ? 'author' then nullif(btrim(coalesce(p_data->>'author', '')), '') else author end,
        book       = case when p_data ? 'book' then nullif(btrim(coalesce(p_data->>'book', '')), '') else book end,
        themes     = case when p_data ? 'themes' then public.qa_themes(p_data->'themes') else themes end,
        is_example = case when p_data ? 'is_example' then coalesce((p_data->>'is_example')::boolean, false) else is_example end
       where id = v_uuid and archived_at is null;
      if not found then raise exception 'unknown quote' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_uuid);

  elsif p_op = 'quote_delete' then
    update quotes set archived_at = now() where id = (p_data->>'id')::uuid and archived_at is null;
    if not found then raise exception 'unknown quote' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);

  elsif p_op = 'affirmation_save' then
    if coalesce(p_data->>'id', '') = '' then
      if btrim(coalesce(p_data->>'text', '')) = '' then raise exception 'an affirmation needs text' using errcode = '22023'; end if;
      insert into affirmations (text, book, themes, is_example)
      values (btrim(p_data->>'text'), nullif(btrim(coalesce(p_data->>'book', '')), ''), public.qa_themes(p_data->'themes'), false)
      returning id into v_uuid;
    else
      v_uuid := (p_data->>'id')::uuid;
      if p_data ? 'text' and btrim(coalesce(p_data->>'text', '')) = '' then raise exception 'an affirmation needs text' using errcode = '22023'; end if;
      update affirmations set
        text       = case when p_data ? 'text' then btrim(p_data->>'text') else text end,
        book       = case when p_data ? 'book' then nullif(btrim(coalesce(p_data->>'book', '')), '') else book end,
        themes     = case when p_data ? 'themes' then public.qa_themes(p_data->'themes') else themes end,
        is_example = case when p_data ? 'is_example' then coalesce((p_data->>'is_example')::boolean, false) else is_example end
       where id = v_uuid and archived_at is null;
      if not found then raise exception 'unknown affirmation' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_uuid);

  -- Browser approval buttons. approve sets approved; reject deletes the row.
  elsif p_op in ('quote_approve', 'affirmation_approve', 'quote_reject', 'affirmation_reject') then
    v_uuid := (p_data->>'id')::uuid;
    if p_op = 'quote_approve' then
      update quotes set approval = 'approved' where id = v_uuid and archived_at is null;
    elsif p_op = 'affirmation_approve' then
      update affirmations set approval = 'approved' where id = v_uuid and archived_at is null;
    elsif p_op = 'quote_reject' then
      delete from quotes where id = v_uuid;
    else
      delete from affirmations where id = v_uuid;
    end if;
    if not found then raise exception 'unknown entry' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);

  elsif p_op = 'affirmation_delete' then
    update affirmations set archived_at = now() where id = (p_data->>'id')::uuid and archived_at is null;
    if not found then raise exception 'unknown affirmation' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'unknown operation' using errcode = '22023';
end
$$;
revoke all on function public.quotes_write(text, text, jsonb) from public;
grant execute on function public.quotes_write(text, text, jsonb) to anon;

-- ── Helpers (new) ──
-- jsonb array of strings, or a comma-separated string, → clean text[] (trimmed, no blanks, no duplicates)
create or replace function public.qa_themes(p jsonb)
returns text[]
language sql immutable
set search_path = public
as $$
  select coalesce(array_agg(distinct t order by t), '{}'::text[])
    from (
      select btrim(x) t from jsonb_array_elements_text(
        case jsonb_typeof(coalesce(p, 'null'::jsonb))
          when 'array' then p
          when 'string' then to_jsonb(string_to_array(p #>> '{}', ','))
          else '[]'::jsonb end) x
    ) s
   where t <> ''
$$;
revoke all on function public.qa_themes(jsonb) from public, anon, authenticated;

-- does a text[] hold this theme (case-insensitive)? null filter = yes
create or replace function public.qa_has_theme(p_themes text[], p_theme text)
returns boolean
language sql immutable
set search_path = public
as $$
  select p_theme is null or btrim(p_theme) = '' or exists (
    select 1 from unnest(coalesce(p_themes, '{}')) t where lower(btrim(t)) = lower(btrim(p_theme)))
$$;
revoke all on function public.qa_has_theme(text[], text) from public, anon, authenticated;

-- does the book match (case-insensitive substring)? null filter = yes
create or replace function public.qa_book_match(p_book text, p_filter text)
returns boolean
language sql immutable
set search_path = public
as $$
  select p_filter is null or btrim(p_filter) = '' or coalesce(p_book, '') ilike '%' || btrim(p_filter) || '%'
$$;
revoke all on function public.qa_book_match(text, text) from public, anon, authenticated;

-- The four read functions below were created earlier in this same task (never
-- shipped in a release) and are re-created here with extra output columns.
drop function if exists public.random_quote(text, text);
drop function if exists public.list_quotes(integer, text, text);
drop function if exists public.random_affirmation(text, text);
drop function if exists public.list_affirmations(integer, text, text);

-- ── Bot-facing reads (owner SQL access; not granted to anon) ──
create or replace function public.random_quote(p_book text default null, p_theme text default null)
returns table (id uuid, text text, author text, book text, themes text[], is_example boolean, created_at timestamptz, approval text, created_by text)
language sql volatile
set search_path = public
as $$
  select q.id, q.text, q.author, q.book, q.themes, q.is_example, q.created_at, q.approval, q.created_by
    from quotes q
   where q.archived_at is null and q.approval = 'approved'
     and public.qa_book_match(q.book, p_book)
     and public.qa_has_theme(q.themes, p_theme)
   order by random() limit 1
$$;

create or replace function public.list_quotes(p_limit integer default 50, p_book text default null, p_theme text default null)
returns table (id uuid, text text, author text, book text, themes text[], is_example boolean, created_at timestamptz, approval text, created_by text)
language sql stable
set search_path = public
as $$
  select q.id, q.text, q.author, q.book, q.themes, q.is_example, q.created_at, q.approval, q.created_by
    from quotes q
   where q.archived_at is null and q.approval = 'approved'
     and public.qa_book_match(q.book, p_book)
     and public.qa_has_theme(q.themes, p_theme)
   order by q.created_at, q.id
   limit greatest(1, least(coalesce(p_limit, 50), 500))
$$;

create or replace function public.random_affirmation(p_theme text default null, p_book text default null)
returns table (id uuid, text text, book text, themes text[], is_example boolean, created_at timestamptz, approval text, created_by text)
language sql volatile
set search_path = public
as $$
  select a.id, a.text, a.book, a.themes, a.is_example, a.created_at, a.approval, a.created_by
    from affirmations a
   where a.archived_at is null and a.approval = 'approved'
     and public.qa_book_match(a.book, p_book)
     and public.qa_has_theme(a.themes, p_theme)
   order by random() limit 1
$$;

create or replace function public.list_affirmations(p_limit integer default 50, p_theme text default null, p_book text default null)
returns table (id uuid, text text, book text, themes text[], is_example boolean, created_at timestamptz, approval text, created_by text)
language sql stable
set search_path = public
as $$
  select a.id, a.text, a.book, a.themes, a.is_example, a.created_at, a.approval, a.created_by
    from affirmations a
   where a.archived_at is null and a.approval = 'approved'
     and public.qa_book_match(a.book, p_book)
     and public.qa_has_theme(a.themes, p_theme)
   order by a.created_at, a.id
   limit greatest(1, least(coalesce(p_limit, 50), 500))
$$;

revoke all on function public.random_quote(text, text) from public, anon, authenticated;
revoke all on function public.list_quotes(integer, text, text) from public, anon, authenticated;
revoke all on function public.random_affirmation(text, text) from public, anon, authenticated;
revoke all on function public.list_affirmations(integer, text, text) from public, anon, authenticated;

-- ── Anchor drafts and approval (owner SQL access; not granted to anon) ──
-- A draft is always inserted with approval = 'pending'.
create or replace function public.draft_affirmation(
  p_text text, p_themes text[] default '{}', p_reason text default null, p_created_by text default 'anchor')
returns uuid
language plpgsql volatile
set search_path = public
as $$
declare v_id uuid;
begin
  if btrim(coalesce(p_text, '')) = '' then raise exception 'an affirmation needs text' using errcode = '22023'; end if;
  if coalesce(p_created_by, 'anchor') not in ('martin', 'anchor', 'ceo') then
    raise exception 'created_by must be martin, anchor or ceo' using errcode = '22023';
  end if;
  insert into affirmations (text, themes, approval, created_by, drafted_reason)
  values (btrim(p_text), coalesce(p_themes, '{}'), 'pending', coalesce(p_created_by, 'anchor'), nullif(btrim(coalesce(p_reason, '')), ''))
  returning id into v_id;
  return v_id;
end
$$;

create or replace function public.draft_quote(
  p_text text, p_author text default null, p_book text default null, p_themes text[] default '{}',
  p_reason text default null, p_created_by text default 'anchor')
returns uuid
language plpgsql volatile
set search_path = public
as $$
declare v_id uuid;
begin
  if btrim(coalesce(p_text, '')) = '' then raise exception 'a quote needs text' using errcode = '22023'; end if;
  if coalesce(p_created_by, 'anchor') not in ('martin', 'anchor', 'ceo') then
    raise exception 'created_by must be martin, anchor or ceo' using errcode = '22023';
  end if;
  insert into quotes (text, author, book, themes, approval, created_by, drafted_reason)
  values (btrim(p_text), nullif(btrim(coalesce(p_author, '')), ''), nullif(btrim(coalesce(p_book, '')), ''),
          coalesce(p_themes, '{}'), 'pending', coalesce(p_created_by, 'anchor'), nullif(btrim(coalesce(p_reason, '')), ''))
  returning id into v_id;
  return v_id;
end
$$;

-- p_kind: 'quote' | 'affirmation'
create or replace function public.approve_entry(p_kind text, p_id uuid)
returns jsonb
language plpgsql volatile
set search_path = public
as $$
declare n integer;
begin
  if p_kind = 'quote' then
    update quotes set approval = 'approved' where id = p_id and archived_at is null;
  elsif p_kind = 'affirmation' then
    update affirmations set approval = 'approved' where id = p_id and archived_at is null;
  else
    raise exception 'kind must be quote or affirmation' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'unknown entry' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'kind', p_kind, 'id', p_id, 'approval', 'approved');
end
$$;

-- Reject deletes the row (hard delete).
create or replace function public.reject_entry(p_kind text, p_id uuid)
returns jsonb
language plpgsql volatile
set search_path = public
as $$
declare n integer;
begin
  if p_kind = 'quote' then
    delete from quotes where id = p_id;
  elsif p_kind = 'affirmation' then
    delete from affirmations where id = p_id;
  else
    raise exception 'kind must be quote or affirmation' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'unknown entry' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'kind', p_kind, 'id', p_id, 'deleted', true);
end
$$;

create or replace function public.list_pending()
returns table (kind text, id uuid, text text, author text, book text, themes text[], created_by text, drafted_reason text, created_at timestamptz)
language sql stable
set search_path = public
as $$
  select 'quote', q.id, q.text, q.author, q.book, q.themes, q.created_by, q.drafted_reason, q.created_at
    from quotes q where q.approval = 'pending' and q.archived_at is null
  union all
  select 'affirmation', a.id, a.text, null, a.book, a.themes, a.created_by, a.drafted_reason, a.created_at
    from affirmations a where a.approval = 'pending' and a.archived_at is null
  order by 9
$$;

revoke all on function public.draft_affirmation(text, text[], text, text) from public, anon, authenticated;
revoke all on function public.draft_quote(text, text, text, text[], text, text) from public, anon, authenticated;
revoke all on function public.approve_entry(text, uuid) from public, anon, authenticated;
revoke all on function public.reject_entry(text, uuid) from public, anon, authenticated;
revoke all on function public.list_pending() from public, anon, authenticated;
