-- ============================================================
-- Planning sections — migration 08 (additive)
--
-- Backs five tabs: Habits, Goals, Schedules, Recurring, Renewables.
--
--   Habits      NO new table. Reuses the existing `habits` table
--               (cadence daily / weekly / monthly, last_done, streak) and the
--               existing gate_query() read/write path.
--   Schedules   VIEW over existing `calendar_items` (recurring rows) plus the
--               small side table calendar_item_meta (status, location,
--               custom cadence text).
--   Renewables  VIEW over existing `calendar_items` (kind = 'expiry': passports,
--               registrations) plus calendar_item_meta (status, cost) and the
--               new `renewables` table for things the calendar never held
--               (subscriptions, course access, keys). "Missing dates" reads the
--               existing `calendar_gaps`.
--   Recurring   NEW table recurring_tasks (nothing existed for routines).
--   Goals       NEW table yearly_goals, grouped by the existing `domains`
--               rows. The old text-only goals in `items` are left alone.
--
-- Nothing existing is altered, dropped or renamed. New tables have RLS on, a
-- family-members select policy and no anon grants. The browser reaches them
-- only through /api/plan, which needs the signed password cookie and then
-- calls plan_read() / plan_write() with the server key (gate_key_ok()).
-- Safe to re-run. No personal rows are in this file; seed rows are loaded
-- with the owner's SQL access. Never store document numbers or VINs.
-- ============================================================

-- ── Side table: status / location / cost for existing calendar rows ──
create table if not exists calendar_item_meta (
  item_id         text primary key references calendar_items(id) on delete cascade,
  status          text not null default 'active' check (status in ('active', 'paused', 'ended')),
  renewal_status  text check (renewal_status in ('ok', 'due_soon', 'renewing', 'renewed', 'lapsed')),
  location        text,
  cadence_text    text,                       -- 'monthly', 'every 6 weeks', … (custom text)
  cost_usd        numeric(10, 2),
  updated_at      timestamptz not null default now()
);

-- ── Renewables the calendar does not hold ──
create table if not exists renewables (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  item         text not null,
  category     text not null default 'other' check (category in
                 ('document', 'vehicle', 'insurance', 'subscription', 'software', 'registration', 'license', 'other')),
  who          text,
  renew_on     date not null,
  approx       boolean not null default false,
  cost_usd     numeric(10, 2),
  status       text not null default 'ok' check (status in ('ok', 'due_soon', 'renewing', 'renewed', 'lapsed')),
  note         text,
  source       text,
  archived_at  timestamptz,
  updated_at   timestamptz not null default now()
);

-- ── Recurring tasks (routines mirror + Martin's own) ──
create table if not exists recurring_tasks (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  cadence       text not null default 'weekly' check (cadence in ('daily', 'weekly', 'biweekly', 'monthly', 'custom')),
  every_days    integer check (every_days is null or every_days between 1 and 366),   -- custom cadence
  cadence_text  text,                          -- human note: 'twice a day, ~8 AM and ~8 PM CT'
  owner         text not null default 'Martin',
  last_done     date,
  next_due      date,
  status        text not null default 'active' check (status in ('active', 'paused', 'ended')),
  note          text,
  source        text,
  sort_order    integer not null default 0,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ── Yearly goals, per existing life area (domains) ──
create table if not exists yearly_goals (
  id             uuid primary key default gen_random_uuid(),
  domain_id      text not null references domains(id) on delete cascade,
  title          text not null,
  target_value   numeric,
  start_value    numeric,                       -- baseline for "lower is better" and rising goals
  current_value  numeric,
  unit           text,                          -- 'mm:ss' means values are seconds
  direction      text not null default 'up' check (direction in ('up', 'down')),
  due_date       date,
  status         text not null default 'draft' check (status in ('draft', 'confirmed', 'done', 'dropped')),
  placeholder    boolean not null default false, -- "to set with Martin"
  note           text,
  source         text,
  sort_order     integer not null default 0,
  archived_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists yearly_goals_domain_idx on yearly_goals (domain_id, sort_order);

do $$
begin
  if exists (select 1 from pg_proc where proname = 'touch_updated_at') then
    drop trigger if exists renewables_touch on renewables;
    create trigger renewables_touch before update on renewables for each row execute function touch_updated_at();
    drop trigger if exists recurring_tasks_touch on recurring_tasks;
    create trigger recurring_tasks_touch before update on recurring_tasks for each row execute function touch_updated_at();
    drop trigger if exists yearly_goals_touch on yearly_goals;
    create trigger yearly_goals_touch before update on yearly_goals for each row execute function touch_updated_at();
    drop trigger if exists calendar_item_meta_touch on calendar_item_meta;
    create trigger calendar_item_meta_touch before update on calendar_item_meta for each row execute function touch_updated_at();
  end if;
end $$;

-- ── RLS: family members read; anon closed; writes only via plan_write ──
do $$
declare t text;
begin
  foreach t in array array['calendar_item_meta', 'renewables', 'recurring_tasks', 'yearly_goals'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists family_members on %I', t);
    execute format(
      'create policy family_members on %I for select to authenticated '
      'using ((select public.is_family_member()))', t);
    execute format('revoke all on table %I from anon, authenticated, public', t);
    execute format('grant select on table %I to authenticated', t);
  end loop;
end $$;

-- ── Read everything the five tabs need (server key required) ──
create or replace function public.plan_read(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'goals', coalesce((select jsonb_agg(to_jsonb(g) order by g.domain_id, g.sort_order, g.created_at)
                         from yearly_goals g where g.archived_at is null), '[]'::jsonb),
    'schedules', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title, 'who', c.who, 'category', c.category, 'recur', c.recur,
        'start_date', c.start_date, 'start_time', to_char(c.start_time, 'HH24:MI'),
        'end_time', to_char(c.end_time, 'HH24:MI'), 'note', c.note, 'source', c.source,
        'status', coalesce(m.status, 'active'), 'location', m.location, 'cadence_text', m.cadence_text)
        order by c.start_time nulls last, c.title)
      from calendar_items c left join calendar_item_meta m on m.item_id = c.id
      where c.archived_at is null and (c.recur is not null or m.cadence_text is not null)), '[]'::jsonb),
    'recurring', coalesce((select jsonb_agg(to_jsonb(r) order by r.sort_order, r.title)
                             from recurring_tasks r where r.archived_at is null), '[]'::jsonb),
    'renewables', coalesce((
      select jsonb_agg(u.x order by u.x->>'renew_on', u.x->>'item') from (
        select jsonb_build_object(
          'origin', 'calendar', 'id', c.id, 'item', c.title,
          'category', case c.category when 'vehicle' then 'registration' else c.category end,
          'who', c.who, 'renew_on', c.start_date, 'approx', c.approx, 'cost_usd', m.cost_usd,
          'status', coalesce(m.renewal_status, 'ok'), 'note', c.note, 'source', c.source) x
          from calendar_items c left join calendar_item_meta m on m.item_id = c.id
         where c.archived_at is null and c.kind = 'expiry'
        union all
        select jsonb_build_object(
          'origin', 'renewables', 'id', r.id, 'item', r.item, 'category', r.category, 'who', r.who,
          'renew_on', r.renew_on, 'approx', r.approx, 'cost_usd', r.cost_usd,
          'status', r.status, 'note', r.note, 'source', r.source)
          from renewables r where r.archived_at is null) u), '[]'::jsonb),
    'gaps', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'group_name', g.group_name, 'who', g.who,
                                          'field', g.field, 'status', g.status) order by g.sort_order, g.field)
      from calendar_gaps g
      where g.archived_at is null and g.status = 'unknown'
        and g.field ~* '(expiry|expires|renewal|licen[cs]e|registration|insurance|green card)'), '[]'::jsonb)
  );
end
$$;
revoke all on function public.plan_read(text) from public;
grant execute on function public.plan_read(text) to anon;

-- ── Fixed write operations (server key required) ──
-- Every operation is spelled out; there is no generic table writer here.
create or replace function public.plan_write(p_key text, p_op text, p_data jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  today date := (now() at time zone 'America/Chicago')::date;
  v_id text;
  v_uuid uuid;
  v_base date;
  v_next date;
  t recurring_tasks;
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  p_data := coalesce(p_data, '{}'::jsonb);

  -- ── Goals ──
  if p_op = 'goal_save' then
    if coalesce(p_data->>'id', '') = '' then
      if btrim(coalesce(p_data->>'title', '')) = '' then raise exception 'goal needs a title' using errcode = '22023'; end if;
      insert into yearly_goals (domain_id, title, target_value, start_value, current_value, unit, direction,
                                due_date, status, placeholder, note, source, sort_order)
      values (p_data->>'domain_id', btrim(p_data->>'title'),
              nullif(p_data->>'target_value', '')::numeric, nullif(p_data->>'start_value', '')::numeric,
              nullif(p_data->>'current_value', '')::numeric, nullif(btrim(coalesce(p_data->>'unit', '')), ''),
              coalesce(nullif(p_data->>'direction', ''), 'up'), nullif(p_data->>'due_date', '')::date,
              coalesce(nullif(p_data->>'status', ''), 'draft'), false, nullif(p_data->>'note', ''),
              'Added in the dashboard',
              coalesce((select max(sort_order) + 1 from yearly_goals where domain_id = p_data->>'domain_id'), 0))
      returning id into v_uuid;
    else
      v_uuid := (p_data->>'id')::uuid;
      update yearly_goals set
        title         = case when p_data ? 'title' then btrim(p_data->>'title') else title end,
        target_value  = case when p_data ? 'target_value' then nullif(p_data->>'target_value', '')::numeric else target_value end,
        start_value   = case when p_data ? 'start_value' then nullif(p_data->>'start_value', '')::numeric else start_value end,
        current_value = case when p_data ? 'current_value' then nullif(p_data->>'current_value', '')::numeric else current_value end,
        unit          = case when p_data ? 'unit' then nullif(btrim(coalesce(p_data->>'unit', '')), '') else unit end,
        direction     = case when p_data ? 'direction' then p_data->>'direction' else direction end,
        due_date      = case when p_data ? 'due_date' then nullif(p_data->>'due_date', '')::date else due_date end,
        status        = case when p_data ? 'status' then p_data->>'status' else status end,
        placeholder   = case when p_data ? 'placeholder' then (p_data->>'placeholder')::boolean else placeholder end,
        note          = case when p_data ? 'note' then nullif(p_data->>'note', '') else note end
       where id = v_uuid and archived_at is null;
      if not found then raise exception 'unknown goal' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_uuid);

  elsif p_op = 'goal_progress' then
    update yearly_goals set current_value = nullif(p_data->>'current_value', '')::numeric
     where id = (p_data->>'id')::uuid and archived_at is null;
    if not found then raise exception 'unknown goal' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);

  elsif p_op = 'goal_delete' then
    update yearly_goals set archived_at = now() where id = (p_data->>'id')::uuid;
    return jsonb_build_object('ok', true);

  -- ── Schedules (rows of calendar_items + calendar_item_meta) ──
  elsif p_op = 'schedule_save' then
    v_id := nullif(p_data->>'id', '');
    if v_id is null then
      if btrim(coalesce(p_data->>'title', '')) = '' then raise exception 'schedule needs a title' using errcode = '22023'; end if;
      v_id := 'sched-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
      insert into calendar_items (id, title, who, category, kind, start_date, start_time, end_time, recur, note, source)
      values (v_id, btrim(p_data->>'title'), nullif(p_data->>'who', ''),
              coalesce(nullif(p_data->>'category', ''), 'family'), 'event',
              coalesce(nullif(p_data->>'start_date', '')::date, today),
              nullif(p_data->>'start_time', '')::time, nullif(p_data->>'end_time', '')::time,
              nullif(p_data->>'recur', ''), nullif(p_data->>'note', ''), 'Schedules tab');
    else
      update calendar_items set
        title      = case when p_data ? 'title' then btrim(p_data->>'title') else title end,
        who        = case when p_data ? 'who' then nullif(p_data->>'who', '') else who end,
        start_date = case when p_data ? 'start_date' and coalesce(p_data->>'start_date', '') <> '' then (p_data->>'start_date')::date else start_date end,
        start_time = case when p_data ? 'start_time' then nullif(p_data->>'start_time', '')::time else start_time end,
        end_time   = case when p_data ? 'end_time' then nullif(p_data->>'end_time', '')::time else end_time end,
        recur      = case when p_data ? 'recur' then nullif(p_data->>'recur', '') else recur end,
        note       = case when p_data ? 'note' then nullif(p_data->>'note', '') else note end
       where id = v_id and archived_at is null;
      if not found then raise exception 'unknown schedule' using errcode = '22023'; end if;
    end if;
    insert into calendar_item_meta (item_id) values (v_id) on conflict (item_id) do nothing;
    update calendar_item_meta set
      status       = case when p_data ? 'status' then p_data->>'status' else status end,
      location     = case when p_data ? 'location' then nullif(p_data->>'location', '') else location end,
      cadence_text = case when p_data ? 'cadence_text' then nullif(p_data->>'cadence_text', '') else cadence_text end
     where item_id = v_id;
    return jsonb_build_object('ok', true, 'id', v_id);

  elsif p_op = 'schedule_status' then
    v_id := p_data->>'id';
    if not exists (select 1 from calendar_items where id = v_id and archived_at is null) then
      raise exception 'unknown schedule' using errcode = '22023';
    end if;
    insert into calendar_item_meta (item_id) values (v_id) on conflict (item_id) do nothing;
    update calendar_item_meta set status = p_data->>'status' where item_id = v_id;
    return jsonb_build_object('ok', true);

  -- ── Recurring tasks ──
  elsif p_op = 'recurring_save' then
    if coalesce(p_data->>'id', '') = '' then
      if btrim(coalesce(p_data->>'title', '')) = '' then raise exception 'task needs a title' using errcode = '22023'; end if;
      insert into recurring_tasks (title, cadence, every_days, cadence_text, owner, last_done, next_due, status, note, source, sort_order)
      values (btrim(p_data->>'title'), coalesce(nullif(p_data->>'cadence', ''), 'weekly'),
              nullif(p_data->>'every_days', '')::integer, nullif(p_data->>'cadence_text', ''),
              coalesce(nullif(btrim(p_data->>'owner'), ''), 'Martin'), nullif(p_data->>'last_done', '')::date,
              nullif(p_data->>'next_due', '')::date, coalesce(nullif(p_data->>'status', ''), 'active'),
              nullif(p_data->>'note', ''), 'Added in the dashboard',
              coalesce((select max(sort_order) + 1 from recurring_tasks), 0))
      returning id into v_uuid;
    else
      v_uuid := (p_data->>'id')::uuid;
      update recurring_tasks set
        title        = case when p_data ? 'title' then btrim(p_data->>'title') else title end,
        cadence      = case when p_data ? 'cadence' then p_data->>'cadence' else cadence end,
        every_days   = case when p_data ? 'every_days' then nullif(p_data->>'every_days', '')::integer else every_days end,
        cadence_text = case when p_data ? 'cadence_text' then nullif(p_data->>'cadence_text', '') else cadence_text end,
        owner        = case when p_data ? 'owner' then coalesce(nullif(btrim(p_data->>'owner'), ''), 'Martin') else owner end,
        last_done    = case when p_data ? 'last_done' then nullif(p_data->>'last_done', '')::date else last_done end,
        next_due     = case when p_data ? 'next_due' then nullif(p_data->>'next_due', '')::date else next_due end,
        status       = case when p_data ? 'status' then p_data->>'status' else status end,
        note         = case when p_data ? 'note' then nullif(p_data->>'note', '') else note end
       where id = v_uuid and archived_at is null;
      if not found then raise exception 'unknown task' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_uuid);

  elsif p_op = 'recurring_done' then
    select * into t from recurring_tasks where id = (p_data->>'id')::uuid and archived_at is null for update;
    if not found then raise exception 'unknown task' using errcode = '22023'; end if;
    -- Done early rolls from the due date; done late (or no date) rolls from today.
    v_base := case when t.next_due is null or t.next_due <= today then today else t.next_due end;
    v_next := case t.cadence
                when 'daily'    then v_base + 1
                when 'weekly'   then v_base + 7
                when 'biweekly' then v_base + 14
                when 'monthly'  then (v_base + interval '1 month')::date
                else case when t.every_days is null then null else v_base + t.every_days end
              end;
    update recurring_tasks set last_done = today, next_due = v_next where id = t.id;
    return jsonb_build_object('ok', true, 'last_done', today, 'next_due', v_next);

  elsif p_op = 'recurring_status' then
    update recurring_tasks set status = p_data->>'status' where id = (p_data->>'id')::uuid and archived_at is null;
    if not found then raise exception 'unknown task' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true);

  elsif p_op = 'recurring_delete' then
    update recurring_tasks set archived_at = now() where id = (p_data->>'id')::uuid;
    return jsonb_build_object('ok', true);

  -- ── Renewables ──
  elsif p_op = 'renewable_save' then
    if coalesce(p_data->>'origin', 'renewables') = 'calendar' then
      v_id := p_data->>'id';
      update calendar_items set
        start_date = case when p_data ? 'renew_on' and coalesce(p_data->>'renew_on', '') <> '' then (p_data->>'renew_on')::date else start_date end,
        approx     = case when p_data ? 'approx' then (p_data->>'approx')::boolean else approx end,
        note       = case when p_data ? 'note' then nullif(p_data->>'note', '') else note end
       where id = v_id and kind = 'expiry' and archived_at is null;
      if not found then raise exception 'unknown renewable' using errcode = '22023'; end if;
      insert into calendar_item_meta (item_id) values (v_id) on conflict (item_id) do nothing;
      update calendar_item_meta set
        renewal_status = case when p_data ? 'status' then p_data->>'status' else renewal_status end,
        cost_usd       = case when p_data ? 'cost_usd' then nullif(p_data->>'cost_usd', '')::numeric else cost_usd end
       where item_id = v_id;
    else
      v_id := nullif(p_data->>'id', '');
      if v_id is null then
        if btrim(coalesce(p_data->>'item', '')) = '' then raise exception 'renewable needs a name' using errcode = '22023'; end if;
        if coalesce(p_data->>'renew_on', '') = '' then raise exception 'renewable needs a renewal date' using errcode = '22023'; end if;
        v_id := 'ren-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
        insert into renewables (id, item, category, who, renew_on, approx, cost_usd, status, note, source)
        values (v_id, btrim(p_data->>'item'), coalesce(nullif(p_data->>'category', ''), 'other'),
                nullif(p_data->>'who', ''), (p_data->>'renew_on')::date,
                coalesce((p_data->>'approx')::boolean, false), nullif(p_data->>'cost_usd', '')::numeric,
                coalesce(nullif(p_data->>'status', ''), 'ok'), nullif(p_data->>'note', ''), 'Added in the dashboard');
      else
        update renewables set
          item     = case when p_data ? 'item' then btrim(p_data->>'item') else item end,
          category = case when p_data ? 'category' then p_data->>'category' else category end,
          who      = case when p_data ? 'who' then nullif(p_data->>'who', '') else who end,
          renew_on = case when p_data ? 'renew_on' and coalesce(p_data->>'renew_on', '') <> '' then (p_data->>'renew_on')::date else renew_on end,
          approx   = case when p_data ? 'approx' then (p_data->>'approx')::boolean else approx end,
          cost_usd = case when p_data ? 'cost_usd' then nullif(p_data->>'cost_usd', '')::numeric else cost_usd end,
          status   = case when p_data ? 'status' then p_data->>'status' else status end,
          note     = case when p_data ? 'note' then nullif(p_data->>'note', '') else note end
         where id = v_id and archived_at is null;
        if not found then raise exception 'unknown renewable' using errcode = '22023'; end if;
      end if;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);

  elsif p_op = 'renewable_status' then
    v_id := p_data->>'id';
    if coalesce(p_data->>'origin', 'renewables') = 'calendar' then
      if not exists (select 1 from calendar_items where id = v_id and kind = 'expiry' and archived_at is null) then
        raise exception 'unknown renewable' using errcode = '22023';
      end if;
      insert into calendar_item_meta (item_id) values (v_id) on conflict (item_id) do nothing;
      update calendar_item_meta set renewal_status = p_data->>'status' where item_id = v_id;
    else
      update renewables set status = p_data->>'status' where id = v_id and archived_at is null;
      if not found then raise exception 'unknown renewable' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'unknown operation' using errcode = '22023';
end
$$;
revoke all on function public.plan_write(text, text, jsonb) from public;
grant execute on function public.plan_write(text, text, jsonb) to anon;
