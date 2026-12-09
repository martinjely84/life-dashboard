-- ============================================================
-- Bot dashboards — migration 07 (additive)
--
-- Storage for the per-bot deep-dive dashboards (/bots/<slug>):
--   * health_metrics      daily readings (resting HR, sleep, calories, …)
--                         that an Apple Health or Garmin feed can fill later
--   * training_sessions   workouts (bike times, weights, boxing, …)
--   * career_entries      career timeline, development areas, target state
--   * career_checkins     scheduled career-development questions
--   * career_checkin_answers  Martin's logged answers
--
-- Access follows the password gate (migration 05): tables stay closed to
-- anon. The browser reaches them only through the Vercel function
-- /api/dash, which needs the signed password cookie and then calls the two
-- functions below with the server key (checked by gate_key_ok()).
-- Signed-in family members (authenticated + is_family_member()) can also
-- read, matching migrations 03 and 04.
--
-- Run after migrations 01 and 05. Safe to re-run. Nothing is dropped.
-- Store summaries only: no account numbers, passwords or full documents.
-- ============================================================

create table if not exists health_metrics (
  id           uuid primary key default gen_random_uuid(),
  person       text not null default 'martin',
  metric       text not null check (metric in (
                 'resting_hr', 'avg_hr', 'peak_hr', 'hrv_ms',
                 'sleep_minutes', 'sleep_score',
                 'active_kcal', 'total_kcal', 'steps', 'body_battery',
                 'weight_lb', 'vo2max')),
  value        numeric not null,
  unit         text,
  measured_on  date not null,               -- Central calendar date (sleep: the morning you woke)
  measured_at  timestamptz,
  source       text not null check (source in ('apple_health', 'garmin', 'manual', 'bot_transcript')),
  source_ref   text,                        -- where it came from (feed sample id, check-in date, …)
  note         text,
  created_at   timestamptz not null default now(),
  unique (person, metric, measured_on, source)   -- one daily value per source, so feeds can upsert
);
create index if not exists health_metrics_idx on health_metrics (person, metric, measured_on desc);

create table if not exists training_sessions (
  id           uuid primary key default gen_random_uuid(),
  person       text not null default 'martin',
  session_on   date not null,
  started_at   timestamptz,
  kind         text not null check (kind in ('bike', 'weights', 'boxing', 'walk', 'cardio', 'other')),
  title        text,
  location     text,
  distance_mi  numeric,
  duration_s   integer,
  avg_hr       integer,
  peak_hr      integer,
  kcal         integer,
  room_temp_f  integer,
  source       text not null check (source in ('apple_health', 'garmin', 'manual', 'bot_transcript')),
  source_ref   text unique,                 -- feed workout id; lets a feed upsert without duplicates
  note         text,
  created_at   timestamptz not null default now()
);
create index if not exists training_sessions_idx on training_sessions (person, session_on desc);

create table if not exists career_entries (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  kind         text not null check (kind in ('role', 'timeline', 'development', 'target')),
  title        text not null,
  detail       text,
  happened_on  date,                        -- timeline date when known
  date_label   text,                        -- '2027', 'Early Oct 2026', …
  status       text,                        -- 'done', 'in progress', 'planned', 'to fill in', …
  progress     integer check (progress between 0 and 100),
  source       text,
  sort_order   integer not null default 0,
  updated_at   timestamptz not null default now()
);

create table if not exists career_checkins (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  question     text not null,
  why          text,
  cadence      text not null default 'once' check (cadence in ('once', 'weekly', 'monthly')),
  next_due     date,
  active       boolean not null default true,
  sort_order   integer not null default 0,
  updated_at   timestamptz not null default now()
);

create table if not exists career_checkin_answers (
  id           uuid primary key default gen_random_uuid(),
  checkin_id   text not null references career_checkins(id) on delete cascade,
  answer       text not null check (length(answer) between 1 and 4000),
  answered_at  timestamptz not null default now()
);
create index if not exists career_checkin_answers_idx on career_checkin_answers (checkin_id, answered_at desc);

-- ── RLS: family members read; anon closed; writes only via dash_* ──
do $$
declare t text;
begin
  foreach t in array array['health_metrics', 'training_sessions', 'career_entries', 'career_checkins', 'career_checkin_answers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists family_members on %I', t);
    execute format(
      'create policy family_members on %I for select to authenticated '
      'using ((select public.is_family_member()))', t);
    execute format('revoke all on table %I from anon, authenticated, public', t);
    execute format('grant select on table %I to authenticated', t);
  end loop;
end $$;

-- ── Read one bot dashboard (server key required) ──
create or replace function public.dash_read(p_key text, p_board text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  if p_board = 'personal-trainer' then
    return jsonb_build_object(
      'metrics', coalesce((select jsonb_agg(to_jsonb(m) order by m.measured_on, m.metric)
                             from health_metrics m where m.person = 'martin'), '[]'::jsonb),
      'sessions', coalesce((select jsonb_agg(to_jsonb(s) order by s.session_on, s.started_at nulls last)
                              from training_sessions s where s.person = 'martin'), '[]'::jsonb));
  elsif p_board = 'career' then
    return jsonb_build_object(
      'entries', coalesce((select jsonb_agg(to_jsonb(e) order by e.kind, e.sort_order, e.happened_on nulls last)
                             from career_entries e), '[]'::jsonb),
      'checkins', coalesce((select jsonb_agg(to_jsonb(c) order by c.next_due nulls last, c.sort_order)
                              from career_checkins c), '[]'::jsonb),
      'answers', coalesce((select jsonb_agg(to_jsonb(a) order by a.answered_at desc)
                             from (select * from career_checkin_answers order by answered_at desc limit 200) a), '[]'::jsonb));
  end if;
  raise exception 'unknown board' using errcode = '22023';
end
$$;
revoke all on function public.dash_read(text, text) from public;
grant execute on function public.dash_read(text, text) to anon;

-- ── Log an answer to a career check-in; roll the next due date ──
create or replace function public.dash_checkin_answer(p_key text, p_checkin text, p_answer text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  c career_checkins;
  a career_checkin_answers;
  today date := (now() at time zone 'America/Chicago')::date;
begin
  if not public.gate_key_ok(p_key) then
    raise exception 'not allowed' using errcode = '28000';
  end if;
  p_answer := btrim(coalesce(p_answer, ''));
  if length(p_answer) = 0 or length(p_answer) > 4000 then
    raise exception 'answer must be 1–4000 characters' using errcode = '22023';
  end if;
  select * into c from career_checkins where id = p_checkin for update;
  if not found then raise exception 'unknown check-in' using errcode = '22023'; end if;

  insert into career_checkin_answers (checkin_id, answer) values (p_checkin, p_answer) returning * into a;

  update career_checkins set
    active   = case when cadence = 'once' then false else active end,
    next_due = case cadence
                 when 'weekly'  then greatest(coalesce(next_due, today), today) + 7
                 when 'monthly' then (greatest(coalesce(next_due, today), today) + interval '1 month')::date
                 else next_due end,
    updated_at = now()
   where id = p_checkin
   returning * into c;

  return jsonb_build_object('answer', to_jsonb(a), 'checkin', to_jsonb(c));
end
$$;
revoke all on function public.dash_checkin_answer(text, text, text) from public;
grant execute on function public.dash_checkin_answer(text, text, text) to anon;
