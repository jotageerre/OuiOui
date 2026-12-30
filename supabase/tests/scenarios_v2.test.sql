-- =====================================================================
-- OuiOui · Test Iteración 11 · Scénarios V2
--   SV1  variante del intento (rotación al reintentar) y pasos de otras variantes «no aplica»
--   SV2  ramas por decisión: se abre la rama elegida, las demás no aplican y no se pueden empezar
--   SV3  consecuencia visible de la opción elegida
--   SV4  recuperación: aparece solo si el paso anterior salió por debajo del umbral
--   SV5  terminar sin los pasos que no aplican; el progreso de la lista cuenta solo lo que se juega
--   SV6  la conversación recibe la variante; decisión repetida; misiones sin variantes iguales que antes; RLS
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1301', 'authenticated', 'authenticated', 'c13-a@ouioui.invalid', '{"username":"Amandine"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1302', 'authenticated', 'authenticated', 'c13-b@ouioui.invalid', '{"username":"Bastien"}', now(), now());
create temp table t_out (k text primary key, v jsonb) on commit drop;
grant select, insert, update on t_out to authenticated;
create temp table t_ex on commit drop as select id, answer, options from public.exercises;
grant select on t_ex to authenticated;
create function pg_temp.ans(p_answer jsonb, p_opts jsonb, p_ok boolean) returns jsonb language sql immutable as $$
  select case when p_answer ? 'index' then jsonb_build_object('index', case when p_ok then (p_answer->>'index')::int
                                                                        else ((p_answer->>'index')::int + 1) % greatest(jsonb_array_length(p_opts), 2) end)
              else jsonb_build_object('text', case when p_ok then p_answer->>'text' else 'zzz' end) end $$;
grant execute on function pg_temp.ans(jsonb, jsonb, boolean) to authenticated;
/** Hace un paso de ejercicios: n_ok bien, el resto mal. */
create function pg_temp.play(p_mission bigint, p_step int, n_ok int) returns void language plpgsql as $$
declare s json; e record; k int := 0;
begin
  s := public.start_mission_step(p_mission, p_step);
  for e in select t.* from json_array_elements(s->'exercises') j join t_ex t on t.id = (j->>'id')::bigint loop
    k := k + 1;
    perform public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, k <= n_ok));
  end loop;
  perform public.finish_session((s->>'session_id')::uuid);
end $$;
grant execute on function pg_temp.play(bigint, int, int) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1301","role":"authenticated"}';
do $$
declare m json; v_id bigint := (select id from public.missions where slug = 'scenario-appartement'); st json; g json;
begin
  m := public.open_mission(v_id);
  -- SV1: primer intento = variante «studio»; las lecturas de las otras variantes no aplican
  assert m->'variant'->>'key' = 'studio' and (m->'variant'->>'count')::int = 3, 'SV1: variante del intento: ' || (m->'variant')::text;
  assert m->>'context' like '%estudio para ti solo%', 'SV1: el contexto es el de la variante';
  assert m->'steps'->0->>'status' = 'pending' and (m->'steps'->0->>'applies')::boolean, 'SV1: lectura del estudio';
  assert m->'steps'->1->>'status' = 'not_applicable' and m->'steps'->2->>'status' = 'not_applicable', 'SV1: lecturas de otras variantes';
  -- Las ramas de la decisión aún no se saben; la recuperación tampoco
  assert json_typeof(m->'steps'->6->'applies') = 'null' and json_typeof(m->'steps'->10->'applies') = 'null', 'SV2: ramas pendientes';
  assert (m->'steps'->10->>'recovery')::boolean and (m->'steps'->6->>'branch')::boolean, 'SV4: marcas de rama y recuperación';
  select x into g from json_array_elements(public.get_missions()) x where (x->>'id')::bigint = v_id;
  assert (g->>'steps')::int = 11 and (g->>'variants')::int = 3, 'SV5: la lista cuenta 11 pasos (no las otras variantes): ' || g::text;
  begin
    perform public.start_mission_step(v_id, 1);
    assert false, 'SV1: empezar la lectura de otra variante';
  exception when raise_exception then assert sqlerrm = 'STEP_NOT_APPLICABLE', sqlerrm;
  end;
  begin
    perform public.start_mission_step(v_id, 6);
    assert false, 'SV2: empezar una rama antes de decidir';
  exception when raise_exception then assert sqlerrm = 'STEP_NOT_APPLICABLE', sqlerrm;
  end;
  -- SV2 / SV3: decisión → rama elegida, las otras no aplican, consecuencia visible
  m := public.scenario_decide(v_id, 5, 'demander');
  assert m->'steps'->5->'decision'->>'consequence' like '%explica%', 'SV3: consecuencia: ' || (m->'steps'->5->'decision')::text;
  assert m->'steps'->6->>'status' = 'not_applicable', 'SV2: rama «negocier» no aplica';
  assert (m->'steps'->7->>'applies')::boolean and m->'steps'->7->>'status' = 'pending', 'SV2: rama «demander» abierta';
  begin
    perform public.scenario_decide(v_id, 5, 'accepter');
    assert false, 'SV6: decidir dos veces';
  exception when raise_exception then assert sqlerrm = 'DECISION_TAKEN', sqlerrm;
  end;
  -- SV4: cortesía mal (1 de 3 → 33 %) → aparece la recuperación
  perform pg_temp.play(v_id, 9, 1);
  m := public.open_mission(v_id);
  assert m->'steps'->9->>'status' = 'done' and (m->'steps'->9->>'score')::int < 67, 'SV4: cortesía flojita';
  assert (m->'steps'->10->>'applies')::boolean and m->'steps'->10->>'status' = 'pending', 'SV4: recuperación activada';
  insert into t_out values ('m', to_jsonb(v_id));
end $$;
reset role;
-- SV6: la conversación recibe la variante
do $$
declare v_note text;
begin
  v_note := public._scenario_context_note('00000000-0000-4000-8000-0000000c1301', (select id from public.missions where slug = 'scenario-appartement'));
  assert v_note like '%Situation : le logement est un studio meublé%' and v_note like '%comprennent les charges%', 'SV6: nota con variante y decisión: ' || v_note;
  assert char_length(v_note) <= 700, 'SV6: compacta';
end $$;
-- SV5: el resto de pasos con actividad real → terminado sin los que no aplican
do $$
declare v_user uuid := '00000000-0000-4000-8000-0000000c1301'; v_m bigint := (select id from public.missions where slug = 'scenario-appartement'); v_sub uuid := gen_random_uuid();
begin
  insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, status)
  values (v_user, (select id from public.speaking_prompts where slug = 'scen-appart-appel'), 'Bonjour, je cherche un studio près de l''université.', 10, 'transcribed');
  insert into public.conversations (user_id, scenario_id, level, mode, support_language, variant, status, user_turns, summary, finished_at, mission_id)
  values (v_user, (select id from public.conversation_scenarios where slug = 'logement'), 'A2', 'text', 'es', 'charges', 'finished', 4,
          '{"did_well": ["Bien"], "to_improve": [], "overall_es": "Has preguntado por los gastos."}', now(), v_m);
  insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
  values (v_sub, v_user, (select id from public.writing_prompts where slug = 'scen-appart-confirmation'), 'A2',
          'Bonjour Monsieur Durand, je vous confirme la visite samedi à dix heures. Cordialement.', 13, 'evaluated');
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1301","role":"authenticated"}';
do $$
declare m json; v_id bigint := (select (v #>> '{}')::bigint from t_out where k = 'm'); g json;
begin
  perform pg_temp.play(v_id, 0, 3);
  perform pg_temp.play(v_id, 3, 2);
  perform pg_temp.play(v_id, 7, 2);
  m := public.open_mission(v_id);
  assert m->>'status' = 'in_progress', 'SV5: sin la recuperación todavía no termina';
  perform pg_temp.play(v_id, 10, 2);
  perform public.scenario_decide(v_id, 11, 'samedi');
  m := public.open_mission(v_id);
  assert m->>'status' = 'completed', 'SV5: terminado sin los pasos que no aplican: ' || (select string_agg(st->>'status', ',') from json_array_elements(m->'steps') st);
  assert m->'steps'->11->'decision'->>'consequence' like '%sábado%', 'SV3: consecuencia de la segunda decisión';
  select x into g from json_array_elements(public.get_missions()) x where (x->>'id')::bigint = v_id;
  assert (g->>'steps')::int = (g->>'done_steps')::int, 'SV5: progreso completo en la lista: ' || g::text;
end $$;
reset role;
-- En la vida real el intento anterior es de otro momento (dentro de esta transacción now() no avanza)
update public.practice_sessions set started_at = now() - interval '1 hour', finished_at = now() - interval '50 minutes'
where user_id = '00000000-0000-4000-8000-0000000c1301' and focus like 'mission:%';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1301","role":"authenticated"}';
do $$
declare m json; v_id bigint := (select (v #>> '{}')::bigint from t_out where k = 'm');
begin
  -- SV1: reintentar = otra variante, y el progreso vuelve a empezar
  m := public.restart_mission(v_id);
  assert m->'variant'->>'key' = 'coloc' and m->>'context' like '%piso compartido%', 'SV1: reintento con otra variante: ' || (m->'variant')::text;
  assert m->'steps'->0->>'status' = 'not_applicable' and m->'steps'->1->>'status' = 'pending', 'SV1: ahora se juega la lectura de la colocation';
  assert (m->'scenario'->'decisions')::text = '{}', 'SV1: decisiones del intento nuevo vacías';
  -- SV4: con la cortesía bien (100 %) la recuperación no aparece
  perform pg_temp.play(v_id, 9, 3);
  m := public.open_mission(v_id);
  assert m->'steps'->10->>'status' = 'not_applicable', 'SV4: sin recuperación si salió bien';
  -- SV6: una misión sin variantes ni ramas se comporta como antes
  m := public.open_mission((select id from public.missions where slug = 'aide-ton-ami'));
  assert json_typeof(m->'variant') = 'null' and not exists (select 1 from json_array_elements(m->'steps') st where st->>'applies' is distinct from 'true'),
    'SV6: misión clásica sin cambios';
end $$;
reset role;
-- SV6: RLS: B no ve ni toca el progreso de A
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1302","role":"authenticated"}';
do $$
declare m json;
begin
  assert (select count(*) from public.mission_progress where user_id = '00000000-0000-4000-8000-0000000c1301') = 0, 'SV6: RLS';
  m := public.open_mission((select (v #>> '{}')::bigint from t_out where k = 'm'));
  assert m->'variant'->>'key' = 'studio' and (m->'scenario'->'decisions')::text = '{}', 'SV6: B empieza su propio intento';
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('authenticated', 'public._scenario_step_applies(jsonb, int, jsonb, jsonb)', 'execute'), 'SV6: interna';
end $$;

select 'SCENARIOS V2 TESTS PASSED' as result;
rollback;
