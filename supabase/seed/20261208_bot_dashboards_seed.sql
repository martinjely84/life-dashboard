-- Seed for migration 07: only real records found on the box and in the
-- Personal Trainer / Career bot notes (Dec 8, 2026). Nothing is estimated.
-- Unknown career facts are rows with status 'to fill in'. Safe to re-run.

-- ── Personal Trainer: Garmin readings the trainer read from Garmin Connect
--    during its Oct 2026 evening check-ins (sleep is dated to the morning
--    he woke up). Calories were never read, so there are none.
insert into health_metrics (metric, value, unit, measured_on, source, source_ref, note) values
  ('sleep_minutes', 503, 'min', '2026-10-12', 'garmin', 'PT check-in 2026-10-12', '8h 23m'),
  ('sleep_score',    82, 'score', '2026-10-12', 'garmin', 'PT check-in 2026-10-12', null),
  ('resting_hr',     56, 'bpm', '2026-10-12', 'garmin', 'PT check-in 2026-10-12', null),
  ('body_battery',   69, 'score', '2026-10-12', 'garmin', 'PT check-in 2026-10-12', 'morning read'),
  ('sleep_minutes', 447, 'min', '2026-10-13', 'garmin', 'PT check-in 2026-10-13', '7h 27m'),
  ('sleep_score',    87, 'score', '2026-10-13', 'garmin', 'PT check-in 2026-10-13', null),
  ('resting_hr',     55, 'bpm', '2026-10-13', 'garmin', 'PT check-in 2026-10-13', null),
  ('sleep_score',    90, 'score', '2026-10-16', 'garmin', 'PT check-in 2026-10-16', 'best that week'),
  ('resting_hr',     56, 'bpm', '2026-10-16', 'garmin', 'PT check-in 2026-10-16', null),
  ('sleep_score',    79, 'score', '2026-10-17', 'garmin', 'PT check-in 2026-10-17', 'after an 11:43 PM bedtime'),
  ('sleep_minutes', 255, 'min', '2026-10-18', 'garmin', 'PT check-in 2026-10-18', 'about 4h, 3:17–7:32 AM'),
  ('resting_hr',     60, 'bpm', '2026-10-18', 'garmin', 'PT check-in 2026-10-18', 'up from his usual 57'),
  ('body_battery',   13, 'score', '2026-10-18', 'garmin', 'PT check-in 2026-10-18', null),
  ('peak_hr',       164, 'bpm', '2026-10-19', 'garmin', 'PT check-in 2026-10-19', 'day peak; no separate ride logged'),
  ('sleep_minutes', 457, 'min', '2026-10-21', 'garmin', 'PT check-in 2026-10-21', '7h 37m'),
  ('resting_hr',     59, 'bpm', '2026-10-21', 'garmin', 'PT check-in 2026-10-21', null),
  ('sleep_minutes', 441, 'min', '2026-10-22', 'garmin', 'PT check-in 2026-10-22', '7h 21m'),
  ('resting_hr',     58, 'bpm', '2026-10-22', 'garmin', 'PT check-in 2026-10-22', null),
  ('weight_lb',     215, 'lb', '2026-12-07', 'manual', 'Martin to PT 2026-12-07', '"about 215 lb", self-reported')
on conflict (person, metric, measured_on, source) do nothing;

-- ── Training records ──
insert into training_sessions (session_on, started_at, kind, title, location, distance_mi, duration_s, avg_hr, peak_hr, room_temp_f, source, source_ref, note) values
  ('2026-06-01', '2026-06-01 12:09:00-05', 'bike', '10 mi, Keiser M3', 'HOTWORX', 10.0, 1587, null, null, null, 'manual', 'bike-photo-9725', 'Console photo #9725 (iCloud); room temp not shown'),
  ('2026-10-06', null, 'bike', '10 mi baseline', 'HOTWORX', 10.0, 1820, null, null, 128, 'manual', 'bike-2026-10-06', 'Martin to PT'),
  ('2026-10-12', '2026-10-12 12:21:00-05', 'cardio', 'Garmin cardio, 38 min', null, null, 2280, 146, 170, null, 'garmin', 'pt-garmin-2026-10-12', 'Read by PT from Garmin Connect'),
  ('2026-10-13', null, 'bike', '10 mi, Keiser M3 (PB under 30:00)', 'HOTWORX', 10.0, 1782, null, null, 128, 'manual', 'bike-2026-10-13', 'Beat 30:20 by 38 s'),
  ('2026-10-13', null, 'cardio', 'Garmin cardio (ran 7h+, probably left running)', null, null, null, null, 184, null, 'garmin', 'pt-garmin-2026-10-13', 'Peak 184 bpm flagged by PT and Health Bot'),
  ('2026-10-20', null, 'other', 'Garmin session, 1h 33m (probably full body)', null, null, 5580, null, 161, null, 'garmin', 'pt-garmin-2026-10-20', 'Read by PT from Garmin Connect')
on conflict (source_ref) do nothing;

-- ── Career: current role ──
insert into career_entries (id, kind, title, detail, happened_on, date_label, status, progress, source, sort_order) values
  ('role-title', 'role', 'Aerospace quality manager, BAE Systems', 'Older note says "aerospace quality engineer, seconded from the UK". WFH Mon–Tue, office Wed–Thu, Fri off.', null, null, 'current', null, 'Career profile.md (shared memory, Nov 24 2026)', 1),
  ('role-grade', 'role', 'Exact BAE title, grade and level', null, null, null, 'to fill in', null, 'Career open item', 2),
  ('role-start', 'role', 'BAE start date and time in role', null, null, null, 'to fill in', null, 'Career open item', 3),
  ('role-manager', 'role', 'Manager / reporting line', null, null, null, 'to fill in', null, 'Career profile.md', 4),
  ('role-mobility', 'role', 'International assignment (BAE Global Mobility, EY)', 'EY consent forms still open (A17). What the assignment is and when it ends: to fill in.', null, null, 'open', null, 'admin-list.md A17', 5),

-- ── Career: timeline ──
  ('tl-2019-move', 'timeline', 'Moved from the UK to the US with the family', null, null, '2019', 'done', null, 'Shared memory (Dec 8 2026)', 1),
  ('tl-2026-05-raise', 'timeline', 'BAE salary review (pay rise)', null, '2026-05-01', 'May 2026', 'done', null, 'Family Finance (Oct 6 2026)', 2),
  ('tl-2026-09-license', 'timeline', 'Texas life, accident & health agent licence (side business)', 'Kept off the BAE / LinkedIn brand.', '2026-09-29', null, 'done', null, 'jely/tax_deductions_2026.md', 3),
  ('tl-2026-10-raise', 'timeline', 'BAE pay rise', 'Amount and effective date: to fill in.', null, 'Early Oct 2026', 'done', null, 'Shared memory (Dec 1 2026)', 4),
  ('tl-2026-10-cssbb', 'timeline', 'Started ASQ Six Sigma Black Belt course notes', null, '2026-10-15', null, 'done', null, 'six-sigma-bb/notes.md', 5),
  ('tl-2026-10-recruiter', 'timeline', 'Recruiter approach: Quality Engineer, aerospace manufacturer, Olney TX', 'Probably Air Tractor. Outcome: to fill in.', '2026-10-22', null, 'to fill in', null, 'roundup_1022.txt', 6),
  ('tl-2026-11-ai1', 'timeline', 'Coursera: AI Foundations, How AI Works (98%)', null, '2026-11-01', null, 'done', null, 'coursera-ai/progress-log.md', 7),
  ('tl-2026-11-ai-spec', 'timeline', 'Coursera AI Foundations for Everyone: specialization certificate', 'All 4 courses complete.', '2026-11-18', 'By Nov 18 2026', 'done', null, 'coursera-ai/progress-log.md', 8),
  ('tl-2026-11-britex', 'timeline', 'Britex Insurance Agency LLC formed (side business)', null, '2026-11-20', null, 'done', null, 'Texas SOS certificate', 9),
  ('tl-2027-cssbb-exam', 'timeline', 'Sit the ASQ CSSBB exam', 'Exam window not chosen yet.', null, '2027', 'planned', null, 'Shared memory (Nov 20 2026)', 10),
  ('tl-2027-asq-access', 'timeline', 'ASQ CSSBB prep course access ends', 'Written as 09/8/2027 in the ASQ course page.', '2027-09-08', 'Sep 8 2027 (as written)', 'planned', null, 'six-sigma-bb/toc.md', 11),

-- ── Career: development areas ──
  ('dev-cssbb', 'development', 'ASQ Certified Six Sigma Black Belt (CSSBB)', 'ASQ prep e-learning: 9 sections, 111 lessons, ~45 h. Section 1 cheat sheet built. Section 2 waits for an ASQ sign-in. Question bank enrolled, not started. Exam: 165 questions, open book, 2022 BoK.', null, 'Target 2027', 'in progress', null, 'six-sigma-bb/ (notes, toc, bok-outline)', 1),
  ('dev-cssbb-plan', 'development', 'CSSBB plan: exam window, weekly study hours, BAE sponsorship', null, null, null, 'to fill in', null, 'Career open item', 2),
  ('dev-ai-foundations', 'development', 'Coursera AI Foundations for Everyone', '4 of 4 courses, certificate earned.', null, 'Nov 2026', 'done', 100, 'coursera-ai/progress-log.md', 3),
  ('dev-ibm-genai', 'development', 'Coursera IBM: Generative AI Essentials', 'Last seen at 7% (Nov 4 2026 check).', null, null, 'in progress', 7, 'coursera-ai/progress-log.md', 4),
  ('dev-ibm-web', 'development', 'Coursera IBM: HTML, CSS & JavaScript', '0% as of Dec 2 2026.', null, null, 'not started', 0, 'coursera-ai/progress-log.md', 5),
  ('dev-ibm-data', 'development', 'Coursera IBM: Data Engineering', 'Not started as of Dec 2 2026.', null, null, 'not started', 0, 'coursera-ai/progress-log.md', 6),
  ('dev-other-certs', 'development', 'Other certifications held (e.g. CQE, Green Belt, auditor)', null, null, null, 'to fill in', null, 'Career open item', 7),

-- ── Career: target future state ──
  ('target-goal', 'target', 'Next career goal: promotion at BAE, a raise, or a new role', null, null, null, 'to fill in', null, 'Career open item', 1),
  ('target-title', 'target', 'Target title and level', null, null, null, 'to fill in', null, 'Career open item', 2),
  ('target-pay', 'target', 'Target pay', null, null, null, 'to fill in', null, 'Career open item', 3),
  ('target-when', 'target', 'Target timeframe', null, null, null, 'to fill in', null, 'Career open item', 4),
  ('target-cssbb', 'target', 'Certified Six Sigma Black Belt', 'Exam in 2027, not rushing.', null, '2027', 'planned', null, 'Shared memory (Nov 20 2026)', 5),
  ('target-linkedin', 'target', 'LinkedIn stays focused on the BAE quality role', 'Standing rule: never rebranded around the insurance side business.', null, null, 'standing rule', null, 'Shared memory (Nov 20 2026)', 6)
on conflict (id) do update set kind = excluded.kind, title = excluded.title, detail = excluded.detail,
  happened_on = excluded.happened_on, date_label = excluded.date_label, status = excluded.status,
  progress = excluded.progress, source = excluded.source, sort_order = excluded.sort_order, updated_at = now();

-- ── Career: scheduled check-in questions (from the Career bot's open items) ──
insert into career_checkins (id, question, why, cadence, next_due, sort_order) values
  ('ck-next-goal', 'What is your next career goal: promotion at BAE, a raise, or a new role? Any target title or pay?', 'Sets the target future state.', 'once', '2026-12-09', 1),
  ('ck-title-grade', 'What is your exact BAE job title, grade or level, and when did you start at BAE and in this role?', 'Fills the current-role card.', 'once', '2026-12-09', 2),
  ('ck-recruiter', 'The Oct 22 Olney Quality Engineer recruiter approach: still exploring, or closed?', 'Closes the timeline item.', 'once', '2026-12-09', 3),
  ('ck-review', 'When was your last BAE performance review (date, rating, key feedback), and when is the next review or pay cycle?', 'Plans the next raise conversation.', 'once', '2026-12-16', 4),
  ('ck-wins', 'List 3–5 BAE achievements from the last 1–2 years: what you did, the metric, the impact.', 'Starts the achievement log.', 'once', '2026-12-16', 5),
  ('ck-cssbb-plan', 'CSSBB: which 2027 exam window, how many study hours a week, and does BAE sponsor the exam?', 'Turns the Black Belt goal into a plan.', 'once', '2026-12-23', 6),
  ('ck-certs', 'Which other certifications do you hold (e.g. ASQ CQE, Green Belt, auditor)?', 'Completes the development picture.', 'once', '2026-12-23', 7),
  ('ck-weekly-win', 'What did you learn, fix or ship at work this week that is worth logging?', 'Builds the achievement log week by week.', 'weekly', '2026-12-11', 8),
  ('ck-monthly-study', 'Is Black Belt study on pace this month? Roughly how many hours did you put in?', 'Keeps the 2027 exam on track.', 'monthly', '2027-01-01', 9)
on conflict (id) do nothing;
