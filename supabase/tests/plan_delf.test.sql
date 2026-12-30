-- =====================================================================
-- OuiOui · Test Iteración 11 · DELF → plan semanal
--   PD1  prueba más floja (< 12,5/25) → más tiempo en su actividad, con su porqué (delf_weakest)
--   PD2  lo que mejora (tendencia up) pierde prioridad (delf_improving) y cede tiempo a la más floja
--   PD3  examen a ≤ 4 semanas → examen blanco en el plan desde 90 min/semana
--   PD4  el porqué llega a get_weekly_plan; sin objetivo DELF o sin historial nada cambia
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1401', 'authenticated', 'authenticated', 'c14-a@ouioui.invalid', '{"username":"Adèle"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1402', 'authenticated', 'authenticated', 'c14-b@ouioui.invalid', '{"username":"Boris"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1403', 'authenticated', 'authenticated', 'c14-c@ouioui.invalid', '{"username":"Céline"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1404', 'authenticated', 'authenticated', 'c14-d@ouioui.invalid', '{"username":"Denis"}', now(), now());
update public.profiles set learning_goal = 'delf', goal_level = 'B1', goal_target_date = current_date + 60, study_minutes_week = 240
where id in ('00000000-0000-4000-8000-0000000c1401', '00000000-0000-4000-8000-0000000c1402');
update public.profiles set learning_goal = 'delf', goal_level = 'B1', goal_target_date = current_date + 20, study_minutes_week = 100
where id = '00000000-0000-4000-8000-0000000c1403';
update public.profiles set learning_goal = 'travel', goal_level = 'B1', study_minutes_week = 240 where id = '00000000-0000-4000-8000-0000000c1404';
create temp table t_out (k text primary key, v jsonb) on commit drop;

create function pg_temp.item(p_items jsonb, p_kind text) returns jsonb language sql immutable as $$
  select x from jsonb_array_elements(p_items) x where x->>'kind' = p_kind limit 1 $$;
create function pg_temp.mock(p_user uuid, p_days int, sc jsonb) returns void language sql as $$
  insert into public.delf_attempts (user_id, exam_id, mode, status, started_at, finished_at, result)
  values (p_user, (select id from public.delf_exams where slug = 'delf-b1-1'), 'mock', 'finished', now() - make_interval(days => p_days),
          now() - make_interval(days => p_days), jsonb_build_object('scores', sc, 'total', null)) $$;

do $$
declare a uuid := '00000000-0000-4000-8000-0000000c1401'; b uuid := '00000000-0000-4000-8000-0000000c1402';
  c uuid := '00000000-0000-4000-8000-0000000c1403'; d uuid := '00000000-0000-4000-8000-0000000c1404';
  wk timestamptz := now() + interval '7 days'; base jsonb; it jsonb; x jsonb;
begin
  -- PD4: sin historial DELF, nada cambia (y nadie lleva porqué)
  base := public._budget_items(a, wk, 240);
  assert not exists (select 1 from jsonb_array_elements(base) y where y ? 'reason'), 'PD4: sin historial no hay porqué DELF';
  insert into t_out values ('base_a', base);
  -- PD1: Production écrite 8/25 (la más floja) → más Écrire, con su porqué
  perform pg_temp.mock(a, 3, '{"listening": 18, "reading": 17, "writing": 8, "speaking": 15}');
  x := public._budget_items(a, wk, 240);
  it := pg_temp.item(x, 'writing');
  assert it->>'reason' = 'delf_weakest' and it->>'delf_part' = 'writing' and (it->>'delf_score')::numeric = 8, 'PD1: porqué: ' || x::text;
  assert (it->>'target')::int > (pg_temp.item(base, 'writing')->>'target')::int, 'PD1: más Écrire que sin DELF: ' || base::text || ' → ' || x::text;
  -- PD1: Compréhension écrite floja → misiones / escenarios (lectura en contexto)
  perform pg_temp.mock(d, 1, '{"listening": 18, "reading": 6, "writing": 17, "speaking": 15}');
  update public.profiles set learning_goal = 'delf' where id = d;
  x := public._budget_items(d, wk, 240);
  assert pg_temp.item(x, 'mission')->>'reason' = 'delf_weakest', 'PD1: lectura floja → misión: ' || x::text;
  update public.profiles set learning_goal = 'travel' where id = d;
  -- PD2: Écrire mejora (8 → 12 → 16) y Parler es la más floja (9) → Écrire cede tiempo
  base := public._budget_items(b, wk, 240);
  perform pg_temp.mock(b, 20, '{"listening": 18, "reading": 18, "writing": 8, "speaking": 14}');
  perform pg_temp.mock(b, 10, '{"listening": 18, "reading": 18, "writing": 12, "speaking": 12}');
  perform pg_temp.mock(b, 1, '{"listening": 18, "reading": 18, "writing": 16, "speaking": 9}');
  x := public._budget_items(b, wk, 240);
  assert public._delf_plan_signal(b)->'trends'->>'writing' = 'up', 'PD2: tendencia de Écrire';
  assert pg_temp.item(x, 'speaking')->>'reason' = 'delf_weakest', 'PD2: Parler la más floja: ' || x::text;
  assert pg_temp.item(x, 'writing')->>'reason' = 'delf_improving', 'PD2: Écrire mejora: ' || x::text;
  assert (pg_temp.item(x, 'writing')->>'target')::int <= (pg_temp.item(base, 'writing')->>'target')::int, 'PD2: menos (o igual) Écrire';
  assert (pg_temp.item(x, 'speaking')->>'target')::int > (pg_temp.item(base, 'speaking')->>'target')::int, 'PD2: más Parler';
  -- PD3: examen a 20 días con 100 min/semana → examen blanco en el plan
  x := public._budget_items(c, wk, 100);
  assert pg_temp.item(x, 'delf') is not null and pg_temp.item(x, 'delf')->>'level' = 'B1', 'PD3: examen blanco: ' || x::text;
  -- PD4: objetivo distinto del DELF → sin porqué aunque haya historial
  x := public._budget_items(d, wk, 240);
  assert not exists (select 1 from jsonb_array_elements(x) y where y ? 'reason'), 'PD4: sin objetivo DELF no hay porqué';
end $$;

-- PD4: el porqué llega a la app por el plan de siempre
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1401","role":"authenticated"}';
do $$
declare pl json;
begin
  pl := public.get_weekly_plan(0);
  assert exists (select 1 from json_array_elements(pl->'items') x where x->>'kind' = 'writing' and x->>'reason' = 'delf_weakest'),
    'PD4: get_weekly_plan con porqué: ' || pl::text;
  assert not has_function_privilege('authenticated', 'public._delf_plan_signal(uuid)', 'execute'), 'PD4: interna';
end $$;
reset role;

select 'PLAN DELF TESTS PASSED' as result;
rollback;
