-- ============================================================
-- Password gate — migration 05 (additive)
--
-- The email magic-link screen is replaced by a password screen. The password
-- itself is checked by the Vercel function /api/gate against the server-only
-- env var DASHBOARD_PASSWORD; it is never stored here.
--
-- After the password is right, the browser holds a signed httpOnly cookie.
-- Data is then read and written by the Vercel function /api/db, which calls
-- public.gate_query() below with a long random server key (env
-- DASHBOARD_GATE_KEY). Only the SHA-256 of that key is stored here, in
-- gate_keys, and nobody but the owner of the database can read that table.
--
-- Tables stay closed to anon: no anon policies, no anon table grants. anon can
-- only call gate_query(), and only with the server key.
-- Safe to re-run.
-- ============================================================

create table if not exists gate_keys (
  id          smallint primary key default 1 check (id = 1),
  key_hash    text not null,
  rotated_at  timestamptz not null default now()
);
alter table gate_keys enable row level security;
revoke all on table gate_keys from anon, authenticated, public;

-- Wrong-password counter per client (hashed IP). Written only by gate_attempt().
create table if not exists gate_attempts (
  client        text primary key,
  fails         integer not null default 0,
  window_start  timestamptz not null default now(),
  locked_until  timestamptz
);
alter table gate_attempts enable row level security;
revoke all on table gate_attempts from anon, authenticated, public;

create or replace function public.gate_key_ok(p_key text)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select p_key is not null and length(p_key) >= 32 and exists (
    select 1 from gate_keys
     where id = 1 and key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex'))
$$;
revoke all on function public.gate_key_ok(text) from public, anon, authenticated;

-- Rate limit: returns seconds to wait (0 = allowed). p_ok null = peek only. 8 wrong tries per
-- 15 minutes per client locks that client for 15 minutes.
create or replace function public.gate_attempt(p_key text, p_client text, p_ok boolean)
returns integer
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare r gate_attempts;
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  if p_client is null or length(p_client) < 8 then p_client := 'unknown'; end if;

  insert into gate_attempts (client) values (p_client) on conflict (client) do nothing;
  select * into r from gate_attempts where client = p_client for update;

  if r.locked_until is not null and r.locked_until > now() then
    return ceil(extract(epoch from (r.locked_until - now())))::int;
  end if;
  if p_ok is null then return 0; end if;  -- peek

  if r.window_start < now() - interval '15 minutes' or (r.locked_until is not null and r.locked_until <= now()) then
    update gate_attempts set fails = 0, window_start = now(), locked_until = null where client = p_client;
    r.fails := 0;
  end if;

  if p_ok then
    update gate_attempts set fails = 0, window_start = now(), locked_until = null where client = p_client;
    return 0;
  end if;

  update gate_attempts set fails = fails + 1,
         locked_until = case when fails + 1 >= 8 then now() + interval '15 minutes' else null end
   where client = p_client;
  return 0;
end
$$;
revoke all on function public.gate_attempt(text, text, boolean) from public;
grant execute on function public.gate_attempt(text, text, boolean) to anon;

-- One allowlisted database operation per call. p_req:
--   { op:'select', table, columns?, filters?:[{col,op:'eq'|'is',val}], order?:[{col,asc}], limit?, single?:'maybe' }
--   { op:'insert', table, rows:[...] }
--   { op:'upsert', table, rows:[...] }
--   { op:'update', table, filters:[...], patch:{...} }
--   { op:'delete', table, filters:[...] }
--   { op:'rpc', fn, args:{...} }
create or replace function public.gate_query(p_key text, p_req jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  readable constant text[] := array['domains','folders','items','people','todos','habits','notes',
    'calendar_sources','review_weeks','review_cards','review_session','board_devices',
    'finance_snapshots','finance_periods','finance_items','finance_notes','bots','bot_updates'];
  writable constant text[] := array['domains','folders','items','people','todos','habits','notes',
    'review_weeks','review_cards'];
  rpcs constant text[] := array['board_events','review_control','create_board_device','revoke_board_device'];
  hidden constant text[] := array['token_hash'];   -- never returned
  v_op text := p_req->>'op';
  v_table text := p_req->>'table';
  v_cols text;
  v_where text := '';
  v_order text := '';
  v_sql text;
  v_out jsonb;
  f jsonb;
  v_col text;
  v_set text;
  v_names text;
  v_args text;
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;

  -- ── RPC passthrough (allowlisted) ──
  if v_op = 'rpc' then
    if not (p_req->>'fn' = any (rpcs)) then
      raise exception 'function not allowed' using errcode = '42501';
    end if;
    select string_agg(format('%I => %L', k, v), ', '), string_agg(format('%I', k), ', ' order by k)
      into v_args, v_names
      from jsonb_each_text(coalesce(p_req->'args', '{}'::jsonb)) as e(k, v);
    -- exact argument names only
    if (p_req->>'fn' = 'board_events' and v_names is distinct from 'p_days, p_from')
       or (p_req->>'fn' = 'review_control' and v_names is distinct from 'p_action')
       or (p_req->>'fn' = 'create_board_device' and v_names is distinct from 'p_label')
       or (p_req->>'fn' = 'revoke_board_device' and v_names is distinct from 'p_id') then
      raise exception 'bad arguments' using errcode = '22023';
    end if;
    if p_req->>'fn' = 'revoke_board_device' then
      execute format('select public.revoke_board_device(%s)', v_args);
      return 'null'::jsonb;
    end if;
    if p_req->>'fn' = 'board_events' then
      execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from public.board_events(%s) r', v_args) into v_out;
    else
      -- review_control (jsonb) and create_board_device (text): one value
      execute format('select to_jsonb(public.%I(%s))', p_req->>'fn', v_args) into v_out;
    end if;
    return v_out;
  end if;

  -- ── table ops ──
  if v_table is null or not (v_table = any (readable)) then
    raise exception 'table not allowed' using errcode = '42501';
  end if;
  if v_op <> 'select' and not (v_table = any (writable)) then
    raise exception 'table is read-only here' using errcode = '42501';
  end if;

  -- filters
  for f in select * from jsonb_array_elements(coalesce(p_req->'filters', '[]'::jsonb)) loop
    v_col := f->>'col';
    if v_col !~ '^[a-z_]+$' or not exists (select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = v_table and c.column_name = v_col) then
      raise exception 'bad filter column' using errcode = '22023';
    end if;
    if f->>'op' = 'eq' then
      v_where := v_where || format(' and t.%I::text = %L', v_col, f->>'val');
    elsif f->>'op' = 'is' and (f->'val') = 'null'::jsonb then
      v_where := v_where || format(' and t.%I is null', v_col);
    else
      raise exception 'bad filter' using errcode = '22023';
    end if;
  end loop;

  if v_op = 'select' then
    select string_agg(format('%L, t.%I', c.column_name, c.column_name), ', ' order by c.ordinal_position)
      into v_cols
      from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = v_table and not (c.column_name = any (hidden));
    if coalesce(p_req->>'columns', '*') <> '*' then
      -- keep only requested columns
      select string_agg(format('%L, t.%I', c.column_name, c.column_name), ', ' order by c.ordinal_position)
        into v_cols
        from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = v_table and not (c.column_name = any (hidden))
         and c.column_name = any (select trim(x) from unnest(string_to_array(p_req->>'columns', ',')) x);
    end if;
    if v_cols is null then raise exception 'bad columns' using errcode = '22023'; end if;

    for f in select * from jsonb_array_elements(coalesce(p_req->'order', '[]'::jsonb)) loop
      v_col := f->>'col';
      if v_col !~ '^[a-z_]+$' or not exists (select 1 from information_schema.columns c
          where c.table_schema = 'public' and c.table_name = v_table and c.column_name = v_col) then
        raise exception 'bad order column' using errcode = '22023';
      end if;
      v_order := v_order || case when v_order = '' then ' order by ' else ', ' end
                 || format('t.%I %s', v_col, case when (f->>'asc') = 'false' then 'desc' else 'asc' end);
    end loop;

    v_sql := format('select coalesce(jsonb_agg(jsonb_build_object(%s)), ''[]''::jsonb) from (select * from public.%I t where true%s%s%s) t',
      v_cols, v_table, v_where, v_order,
      case when (p_req->>'limit') ~ '^[0-9]+$' then format(' limit %s', least((p_req->>'limit')::int, 5000)) else '' end);
    execute v_sql into v_out;
    if p_req->>'single' = 'maybe' then
      return coalesce(v_out->0, 'null'::jsonb);
    end if;
    return v_out;
  end if;

  if v_op in ('insert', 'upsert') then
    -- Only the columns present in the rows, so column defaults (ids, now()) still apply.
    select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position),
           string_agg(format('x.%I', c.column_name), ', ' order by c.ordinal_position),
           string_agg(format('%I %s', c.column_name, format_type(a.atttypid, a.atttypmod)), ', ' order by c.ordinal_position)
      into v_cols, v_set, v_names
      from information_schema.columns c
      join pg_attribute a on a.attrelid = format('public.%I', v_table)::regclass and a.attname = c.column_name
     where c.table_schema = 'public' and c.table_name = v_table
       and exists (select 1 from jsonb_array_elements(coalesce(p_req->'rows', '[]'::jsonb)) e where e ? c.column_name);
    if v_cols is null then return '[]'::jsonb; end if;
    v_sql := format('with r as (insert into public.%I (%s) select %s from jsonb_to_recordset($1) as x(%s)',
      v_table, v_cols, v_set, v_names);
    if v_op = 'upsert' then
      select string_agg(format('%I', a.attname), ', ') into v_order
        from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
       where i.indrelid = format('public.%I', v_table)::regclass and i.indisprimary;
      v_sql := v_sql || format(' on conflict (%s) do update set %s', v_order,
        (select string_agg(format('%I = excluded.%I', c.column_name, c.column_name), ', ')
           from information_schema.columns c
          where c.table_schema = 'public' and c.table_name = v_table
            and exists (select 1 from jsonb_array_elements(p_req->'rows') e where e ? c.column_name)
            and c.column_name not in (select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
                                       where i.indrelid = format('public.%I', v_table)::regclass and i.indisprimary)));
    end if;
    v_sql := v_sql || ' returning *) select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from r';
    execute v_sql using coalesce(p_req->'rows', '[]'::jsonb) into v_out;
    return v_out;
  end if;

  if v_op = 'update' then
    if v_where = '' then raise exception 'update needs a filter' using errcode = '22023'; end if;
    select string_agg(format('%I = (jsonb_populate_record(null::public.%I, $1)).%I', k, v_table, k), ', ')
      into v_set from jsonb_object_keys(coalesce(p_req->'patch', '{}'::jsonb)) k;
    if v_set is null then return '[]'::jsonb; end if;
    v_sql := format('with r as (update public.%I t set %s where true%s returning *) select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from r',
      v_table, v_set, v_where);
    execute v_sql using p_req->'patch' into v_out;
    return v_out;
  end if;

  if v_op = 'delete' then
    if v_where = '' then raise exception 'delete needs a filter' using errcode = '22023'; end if;
    v_sql := format('with r as (delete from public.%I t where true%s returning *) select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from r',
      v_table, v_where);
    execute v_sql into v_out;
    return v_out;
  end if;

  raise exception 'unknown op' using errcode = '22023';
end
$$;
revoke all on function public.gate_query(text, jsonb) from public;
grant execute on function public.gate_query(text, jsonb) to anon;
