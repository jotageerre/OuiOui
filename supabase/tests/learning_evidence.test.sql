-- =====================================================================
-- OuiOui · Test: evidencias, Carnet d'erreurs, competencias, repaso, informe semanal, objetivo, RLS
-- Dos usuarios temporales (A y B). Transacción con ROLLBACK: no deja nada guardado.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-00000000e7a1', 'authenticated', 'authenticated', 'evidence-a@ouioui.invalid', '{"username":"Eva"}', now(), now()),
  ('00000000-0000-4000-8000-00000000e7b2', 'authenticated', 'authenticated', 'evidence-b@ouioui.invalid', '{"username":"Bob"}', now(), now());

create temp table t_ex on commit drop as select e.id, e.type, e.answer, e.options, e.content, public._exercise_concept(e) as concept, e.skill from public.exercises e;
grant select on t_ex to authenticated;
create function pg_temp.answer_for(p_id bigint, p_right boolean) returns jsonb language sql as $$
  select case
    when not p_right then case when e.answer ? 'index' then jsonb_build_object('index', ((e.answer->>'index')::int + 1) % greatest(jsonb_array_length(e.options), 2))
                               when e.answer ? 'pairs' then jsonb_build_object('pairs', '[["x","y"]]'::jsonb)
                               else jsonb_build_object('text', 'zzz') end
    when e.answer ? 'index' then jsonb_build_object('index', (e.answer->>'index')::int)
    when e.answer ? 'pairs' then jsonb_build_object('pairs', e.answer->'pairs')
    when e.answer ? 'groups' then jsonb_build_object('text', e.content->>'model_answer')
    else jsonb_build_object('text', e.answer->>'text') end
  from t_ex e where e.id = p_id;
$$;
grant execute on function pg_temp.answer_for(bigint, boolean) to authenticated;
create temp table t_state (concept text, priority numeric, answered int) on commit drop;
grant select, insert on t_state to authenticated;

-- ------------------------------------------------------------------ funciones puras (superusuario)
do $$
begin
  assert public._mistake_status(1, 0, 1, 1) = 'new', 'pocos errores y recientes → nuevo';
  assert public._mistake_status(6, 0, 1, 20) = 'in_progress', 'muchos errores → en progreso';
  assert public._mistake_status(6, 2, 1, 20) = 'improving', '2 aciertos después → mejorando';
  assert public._mistake_status(6, 5, 9, 20) = 'mastered', '5 aciertos y error antiguo → dominado';
  assert public._mistake_status(6, 5, 2, 20) = 'improving', 'error muy reciente: aún no dominado';
  assert public._mistake_priority(5, 3, 0, 1) > public._mistake_priority(5, 0, 0, 1), 'los errores recientes suben la prioridad';
  assert public._mistake_priority(5, 3, 0, 1) > public._mistake_priority(5, 3, 0, 30), 'la recencia importa';
  assert public._mistake_priority(5, 3, 4, 1) < public._mistake_priority(5, 3, 0, 1), 'los aciertos posteriores la bajan';
  assert public._mistake_priority(5, 3, 4, 1) > 0, 'nunca se borra del todo';
end $$;

set local role authenticated;

-- ------------------------------------------------------------------ A: actividad real → evidencias, errores, plan
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000e7a1","role":"authenticated"}';
do $$
declare
  v_s json; v_id bigint; v_n1 bigint; v_i int := 0; v_m json; v_plan json; v_skills json; v_week json; v_deck bigint;
  v_concept text; v_before numeric; v_after numeric;
begin
  -- Sin actividad: todas las competencias con «datos insuficientes» (nunca un porcentaje inventado)
  v_skills := public.get_skill_map();
  assert json_array_length(v_skills) = 7, '7 competencias';
  assert (select bool_and(x->>'score' is null and not (x->>'sufficient')::boolean) from json_array_elements(v_skills) x),
    'sin datos: sin porcentaje';
  assert json_array_length(public.get_review_plan()->'sections') >= 1, 'el plan siempre propone algo útil (p. ej. pronunciación)';

  -- Nodo 1: la mitad mal
  select id into v_n1 from public.lesson_nodes where slug = 'a2-u1-n1';
  v_s := public.start_session(v_n1, null);
  foreach v_id in array (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x) loop
    v_i := v_i + 1;
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, v_i % 2 = 0));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);
  assert (select count(*) from public.learning_evidence where user_id = auth.uid() and ref_table = 'exercise_attempts') = v_i,
    'una evidencia por respuesta';
  assert (select count(distinct skill) from public.learning_evidence where user_id = auth.uid()) >= 2, 'varias competencias';

  -- Carnet d'erreurs: agrupado por concepto con estado y prioridad
  v_m := public.get_mistakes();
  assert json_array_length(v_m) >= 1, 'hay conceptos con errores';
  assert (select count(*) = count(distinct x->>'concept') from json_array_elements(v_m) x), 'un elemento por concepto (no por fallo)';
  -- El concepto prioritario que se puede practicar (práctica estricta: ≥ 3 ejercicios de ese concepto)
  v_concept := (select x->>'concept' from json_array_elements(v_m) x where (x->>'can_practice')::boolean order by (x->>'priority')::numeric desc limit 1);
  assert (select x->>'status' from json_array_elements(v_m) x where x->>'concept' = v_concept) in ('new', 'in_progress'), 'estado inicial';
  assert (select json_array_length(x->'weekly') from json_array_elements(v_m) x where x->>'concept' = v_concept) = 4, 'evolución de 4 semanas';
  v_before := (select (x->>'priority')::numeric from json_array_elements(v_m) x where x->>'concept' = v_concept);
  insert into t_state values (v_concept, v_before, v_i);
end $$;

-- En una transacción now() no avanza: la primera sesión se mueve 1 minuto atrás (los aciertos llegan después)
reset role;
update public.user_errors set last_seen_at = last_seen_at - interval '1 minute', first_seen_at = first_seen_at - interval '1 minute'
where user_id = '00000000-0000-4000-8000-00000000e7a1';
update public.learning_evidence set occurred_at = occurred_at - interval '1 minute' where user_id = '00000000-0000-4000-8000-00000000e7a1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000e7a1","role":"authenticated"}';
do $$
declare
  v_s json; v_id bigint; v_i int; v_m json; v_plan json; v_week json; v_deck bigint;
  v_concept text; v_before numeric; v_after numeric;
begin
  select concept, priority, answered into v_concept, v_before, v_i from t_state;

  -- Practicar ese concepto (3–5 ejercicios centrados en él) y acertar → mejora
  v_s := public.start_review_session('concept', v_concept);
  assert json_array_length(v_s->'exercises') between 3 and 5, 'práctica de 3–5 ejercicios';
  assert (select bool_and(e.concept = v_concept) from json_array_elements(v_s->'exercises') x
          join t_ex e on e.id = (x->>'id')::bigint), 'todos del concepto';
  foreach v_id in array (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x) loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, true));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);
  v_m := public.get_mistakes();
  assert (select x->>'status' from json_array_elements(v_m) x where x->>'concept' = v_concept) = 'improving', 'tras acertar: mejorando';
  v_after := (select (x->>'priority')::numeric from json_array_elements(v_m) x where x->>'concept' = v_concept);
  assert v_after < v_before, 'la prioridad baja';
  assert (select (x->>'errors')::int from json_array_elements(v_m) x where x->>'concept' = v_concept) >= 1, 'el historial no se borra';

  -- Review Engine: FSRS vencidas primero
  v_deck := public.add_catalog_deck((select id from public.vocabulary_decks where slug = 'deck-a2-verbes-etre'));
  v_plan := public.get_review_plan();
  assert v_plan->'sections'->0->>'kind' = 'vocabulary', 'las tarjetas FSRS van primero';
  assert (v_plan->>'estimated_minutes')::int >= 1 and (v_plan->>'total_items')::int >= 1, 'minutos y elementos';
  assert (select count(*) from json_array_elements(v_plan->'sections') s where s->>'kind' = 'mistake') <= 3, 'como mucho 3 errores';

  -- Informe semanal con datos reales
  v_week := public.get_weekly_report(0);
  assert (v_week->>'days_studied')::int = 1 and (v_week->>'exercises')::int >= v_i, 'días y ejercicios de la semana';
  assert (v_week->>'xp')::int >= 0, 'XP de la semana';

  -- Objetivo personal
  perform public.set_learning_goal('studies');
  assert (select learning_goal from public.profiles where id = auth.uid()) = 'studies', 'objetivo guardado';
  begin perform public.set_learning_goal('hack'); assert false, 'objetivo inválido aceptado'; exception when raise_exception then null; end;
end $$;

-- ------------------------------------------------------------------ competencias: recencia y suficiencia (superusuario)
reset role;
do $$
declare v_score int; v_suff boolean;
begin
  -- 10 fallos antiguos (hace 120 días) y 10 aciertos recientes en 3 días: domina lo reciente, sin ignorar lo antiguo
  insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, ref_table, ref_id)
  select '00000000-0000-4000-8000-00000000e7a1', now() - interval '120 days' - make_interval(hours => g), 'practice', 'reading', 0, 'test', 'old' || g
  from generate_series(1, 10) g;
  insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, ref_table, ref_id)
  select '00000000-0000-4000-8000-00000000e7a1', now() - make_interval(days => g % 3), 'practice', 'reading', 1, 'test', 'new' || g
  from generate_series(1, 10) g;
  select score, sufficient into v_score, v_suff from public._skill_scores('00000000-0000-4000-8000-00000000e7a1') where skill = 'reading';
  assert v_suff, 'datos suficientes';
  assert v_score between 70 and 99, format('lo reciente pesa más, lo antiguo cuenta algo (%s)', v_score);
  -- 2 evidencias de pronunciación en un solo día: insuficiente
  insert into public.learning_evidence (user_id, source, skill, outcome, ref_table, ref_id)
  values ('00000000-0000-4000-8000-00000000e7a1', 'pronunciation', 'pronunciation', 0.9, 'test', 'p1'),
         ('00000000-0000-4000-8000-00000000e7a1', 'pronunciation', 'pronunciation', 0.8, 'test', 'p2');
  assert not (select sufficient from public._skill_scores('00000000-0000-4000-8000-00000000e7a1') where skill = 'pronunciation'), 'pocos datos: insuficiente';
  assert (select public._learner_context('00000000-0000-4000-8000-00000000e7a1')->>'goal') = 'studies', 'el contexto incluye el objetivo';
  assert jsonb_array_length(public._learner_context('00000000-0000-4000-8000-00000000e7a1')->'weak') <= 3, 'contexto acotado (≤ 3 conceptos)';
end $$;

-- ------------------------------------------------------------------ B: aislamiento (RLS)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000e7b2","role":"authenticated"}';
do $$
begin
  assert (select count(*) from public.learning_evidence) = 0, 'B no ve evidencias de A';
  assert json_array_length(public.get_mistakes()) = 0, 'B no ve los errores de A';
  assert (select count(*) from public.user_errors) = 0 and (select count(*) from public.user_exercise_stats) = 0, 'ni su historial';
  assert (public.get_weekly_report(0)->>'exercises')::int = 0, 'informe propio';
  assert (select learning_goal from public.profiles where id = '00000000-0000-4000-8000-00000000e7a1') is null, 'no lee el objetivo de A';
  begin
    insert into public.learning_evidence (user_id, source, skill, outcome, ref_table, ref_id)
    values (auth.uid(), 'practice', 'grammar', 1, 'x', 'y');
    assert false, 'el cliente no puede escribir evidencias';
  exception when insufficient_privilege then null;
  end;
end $$;

select 'EVIDENCE TESTS PASSED' as result;
rollback;
