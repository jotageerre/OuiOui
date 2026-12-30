-- =====================================================================
-- OuiOui · Test Iteración 8 (regresiones de los fallos vistos en el móvil):
--   A–C  práctica estricta: un tema / concepto solo recibe ejercicios suyos (aunque el alumno tenga otros errores)
--   D–F  modelo de dominio: histórico ≠ errores activos; los aciertos bajan la prioridad, un fallo nuevo la sube
--   G–I  retos del día y repaso: se marcan hechos con un resultado válido guardado y el Inicio lo refleja
--   J–K  analíticas semana / mes / todo coherentes; aciertos + fallos + parciales = intentos
--   RLS  un alumno no ve las analíticas, errores ni historial de otro
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-00000000c801', 'authenticated', 'authenticated', 'c8-a@ouioui.invalid', '{"username":"Aurora"}', now() - interval '60 days', now()),
  ('00000000-0000-4000-8000-00000000c802', 'authenticated', 'authenticated', 'c8-b@ouioui.invalid', '{"username":"Bastien","interface_language":"en"}', now(), now());
update public.profiles set current_level = 'B1' where id = '00000000-0000-4000-8000-00000000c801';

-- El alumno A tiene errores recientes de subjuntivo y de passé composé (lo que provocaba la mezcla)
insert into public.user_errors (user_id, concept, error_type, count, last_source, first_seen_at, last_seen_at) values
  ('00000000-0000-4000-8000-00000000c801', 'subjonctif', 'conjugation', 15, 'practice', now() - interval '3 days', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-00000000c801', 'pc_usages', 'tense_choice', 6, 'practice', now() - interval '3 days', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-00000000c801', 'pc_auxiliaire', 'auxiliary', 19, 'practice', now() - interval '3 days', now() - interval '1 hour');

create temp table t_topics on commit drop as
  select id, slug, (select coalesce(array_agg(c.key), '{}') from public.learning_concepts c where c.topic_slug = t.slug) as concepts
  from public.grammar_topics t where slug in ('b2-subjonctif', 'a2-pc-vs-imparfait', 'b1-imparfait-passe-compose', 'a2-pc-etre-avoir');
create temp table t_ex on commit drop as select id, slug, type, concept, grammar_topic_id, answer, options from public.exercises;
grant select on t_topics, t_ex to authenticated;
grant insert on t_ex to authenticated;

-- ------------------------------------------------------------------ A–C · práctica estricta
do $$
declare t record; r int; v_bad text;
begin
  for t in select * from t_topics loop
    for r in 1 .. 8 loop
      select string_agg(e.slug || ' (' || coalesce(e.concept, '-') || ')', ', ') into v_bad
      from unnest(public._select_exercises('00000000-0000-4000-8000-00000000c801', null, t.id, 8, '{}')) x(id)
      join t_ex e on e.id = x.id
      where e.grammar_topic_id is distinct from t.id and not (e.concept = any (t.concepts));
      assert v_bad is null, format('práctica de %s con ejercicios de otro tema: %s', t.slug, v_bad);
    end loop;
  end loop;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c801","role":"authenticated"}';
do $$
declare s json; v_concepts text[];
begin
  -- TEST A: «Práctica · Subjuntivo» no trae passé composé
  s := public.start_session(null, (select id from t_topics where slug = 'b2-subjonctif'));
  select array_agg(distinct e.concept) into v_concepts from json_array_elements(s->'exercises') x join t_ex e on e.id = (x->>'id')::bigint;
  assert not (v_concepts && array['pc_usages', 'pc_auxiliaire', 'pc_vs_imparfait']), 'A: subjuntivo sin passé composé: ' || array_to_string(v_concepts, ',');
  assert v_concepts <@ array['subjonctif'], 'A: solo subjuntivo: ' || array_to_string(v_concepts, ',');
  -- TEST B: «Práctica · passé composé o imparfait» no trae subjuntivo
  s := public.start_session(null, (select id from t_topics where slug = 'b1-imparfait-passe-compose'));
  select array_agg(distinct e.concept) into v_concepts from json_array_elements(s->'exercises') x join t_ex e on e.id = (x->>'id')::bigint;
  assert not ('subjonctif' = any (v_concepts)), 'B: passé composé / imparfait sin subjuntivo';
  assert v_concepts <@ array['pc_vs_imparfait'], 'B: solo pc_vs_imparfait: ' || array_to_string(v_concepts, ',');
end $$;
reset role;

-- Para C, A ha fallado este concepto (vale el banco de cualquier nivel del concepto)
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c801', now() - interval '3 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_auxiliaire', 0, 'test', 'c8-aux-' || i
from generate_series(1, 5) i;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c801","role":"authenticated"}';
do $$
declare s json; r int; v_bad text;
begin
  -- TEST C: «Practicar» pc_auxiliaire solo da ejercicios de pc_auxiliaire, con formatos variados
  for r in 1 .. 4 loop
    s := public.start_review_session('concept', 'pc_auxiliaire');
    select string_agg(e.slug || ' (' || coalesce(e.concept, '-') || ')', ', ') into v_bad
    from json_array_elements(s->'exercises') x join t_ex e on e.id = (x->>'id')::bigint where e.concept is distinct from 'pc_auxiliaire';
    assert v_bad is null, 'C: ejercicios ajenos a pc_auxiliaire: ' || v_bad;
    assert json_array_length(s->'exercises') between 3 and 8, 'C: 3–8 ejercicios';
  end loop;
  assert (select count(distinct x->>'type') from json_array_elements(s->'exercises') x) >= 2, 'C: formatos variados';
end $$;
reset role;

-- ------------------------------------------------------------------ D–F · histórico frente a errores activos
-- Concepto de prueba con historia limpia para A: pc_participe
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c801', now() - interval '6 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_participe', 0, 'test', 'c8-pp-ko-' || i
from generate_series(1, 5) i;
create temp table t_state (k text primary key, active int, priority numeric, status text, hist int) on commit drop;
insert into t_state select 'after_errors', s.active_errors, s.priority, s.status, s.total_incorrect
from public._concept_state('00000000-0000-4000-8000-00000000c801', 'pc_participe') s;

-- 5 aciertos repartidos en dos días distintos
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c801'::uuid, now() - interval '4 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_participe', 1, 'test', 'c8-pp-ok-a-' || i
from generate_series(1, 3) i
union all
select '00000000-0000-4000-8000-00000000c801'::uuid, now() - interval '2 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_participe', 1, 'test', 'c8-pp-ok-b-' || i
from generate_series(1, 2) i;
insert into t_state select 'after_corrects', s.active_errors, s.priority, s.status, s.total_incorrect
from public._concept_state('00000000-0000-4000-8000-00000000c801', 'pc_participe') s;

do $$
declare a record; b record;
begin
  select * into a from t_state where k = 'after_errors';
  select * into b from t_state where k = 'after_corrects';
  -- TEST D
  assert a.hist = 5 and b.hist = 5, 'D: el histórico sigue en 5 fallos';
  assert a.active = 5, 'D: 5 errores activos tras los fallos (' || a.active || ')';
  assert b.active < a.active and b.priority < a.priority, format('D: los aciertos bajan errores activos (%s→%s) y prioridad (%s→%s)', a.active, b.active, a.priority, b.priority);
  assert b.status in ('improving', 'mastered'), 'D: estado mejorando o dominado: ' || b.status;
end $$;

-- Más aciertos en otro día → dominado
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c801', now() - interval '1 day' + make_interval(mins => i), 'practice', 'grammar', 'pc_participe', 1, 'test', 'c8-pp-ok-c-' || i
from generate_series(1, 3) i;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c801","role":"authenticated"}';
do $$
declare s record; p json;
begin
  select * into s from public._concept_state('00000000-0000-4000-8000-00000000c801', 'pc_participe');
  assert false, 'un alumno no puede llamar a _concept_state';
exception when insufficient_privilege then null;
end $$;
do $$
declare p json;
begin
  -- TEST E: dominado → fuera de la lista de prioridades del repaso
  p := public.get_review_plan();
  assert not exists (select 1 from json_array_elements(p->'sections') x where x->>'concept' = 'pc_participe' and not (x->>'done')::boolean),
    'E: un concepto dominado no aparece como prioridad';
  assert exists (select 1 from json_array_elements(public.get_mistake_dashboard('all')->'concepts') x
                 where x->>'concept' = 'pc_participe' and x->>'status' = 'mastered' and (x->>'historical_errors')::int = 5 and (x->>'active_errors')::int = 0),
    'E: dominado, 0 activos y el histórico intacto (5)';
end $$;
reset role;

do $$
declare m record; f record;
begin
  select * into m from public._concept_state('00000000-0000-4000-8000-00000000c801', 'pc_participe');
  assert m.status = 'mastered', 'E: estado dominado';
  -- TEST F: un fallo nuevo vuelve a subir la prioridad
  insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
  values ('00000000-0000-4000-8000-00000000c801', now(), 'practice', 'grammar', 'pc_participe', 0, 'test', 'c8-pp-ko-new');
  select * into f from public._concept_state('00000000-0000-4000-8000-00000000c801', 'pc_participe');
  assert f.priority > m.priority and f.active_errors >= 1 and f.status <> 'mastered' and f.total_incorrect = 6,
    format('F: fallo nuevo → prioridad %s→%s, activos %s, estado %s', m.priority, f.priority, f.active_errors, f.status);
end $$;

-- ------------------------------------------------------------------ G–I · retos del día y repaso marcados como hechos
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c801","role":"authenticated"}';
do $$
declare h json;
begin
  h := public.get_home();
  assert h->'writing'->>'id' is not null and not (h->'writing'->>'done')::boolean, 'G: reto Écrire pendiente';
  assert h->'speaking'->>'id' is not null and not (h->'speaking'->>'done')::boolean, 'H: reto Parler pendiente';
  assert h->'speaking'->'word_target'->>'min' is not null, 'objetivo de palabras del reto Parler';
  insert into t_ex (id, slug) values ((h->'writing'->>'id')::bigint, 'home-writing'), ((h->'speaking'->>'id')::bigint, 'home-speaking');
end $$;
reset role;

-- Écrire: texto enviado, aún sin corrección → no cuenta; con corrección guardada → hecho
insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
values ('00000000-0000-4000-8000-0000000c8b01', '00000000-0000-4000-8000-00000000c801', (select id from t_ex where slug = 'home-writing'),
        'B1', 'Texte de test pour le défi.', 6, 'submitted');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c801","role":"authenticated"}';
do $$ begin
  assert not (public.get_home()->'writing'->>'done')::boolean, 'G: sin corrección válida no está hecho';
end $$;
reset role;
insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
values ('00000000-0000-4000-8000-0000000c8b01', '00000000-0000-4000-8000-00000000c801', 70, 70, 70, 70, 70, 70, '{"errors": []}', 'test');
-- Parler: grabación transcrita
insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, status)
values ('00000000-0000-4000-8000-00000000c801', (select id from t_ex where slug = 'home-speaking'), 'Quand j''étais petit, je passais mes vacances chez ma grand-mère.', 12, 'transcribed');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c801","role":"authenticated"}';
do $$
declare h json; p0 json; p1 json; s json; x record;
begin
  h := public.get_home();
  -- TEST G / H: el mismo reto, ahora hecho
  assert (h->'writing'->>'id')::bigint = (select id from t_ex where slug = 'home-writing') and (h->'writing'->>'done')::boolean, 'G: Écrire hecho (misma consigna)';
  assert (h->'speaking'->>'id')::bigint = (select id from t_ex where slug = 'home-speaking') and (h->'speaking'->>'done')::boolean, 'H: Parler hecho (misma consigna)';

  -- TEST I: el repaso de un concepto terminado hoy queda hecho y deja de sumar minutos
  p0 := public.get_review_plan();
  assert exists (select 1 from json_array_elements(p0->'sections') z where z->>'concept' = 'pc_auxiliaire' and not (z->>'done')::boolean), 'I: pc_auxiliaire pendiente';
  s := public.start_review_session('concept', 'pc_auxiliaire');
  for x in select e.* from json_array_elements(s->'exercises') j join t_ex e on e.id = (j->>'id')::bigint loop
    perform public.submit_answer((s->>'session_id')::uuid, x.id,
      case when x.answer ? 'index' then jsonb_build_object('index', (x.answer->>'index')::int)
           when x.answer ? 'pairs' then jsonb_build_object('pairs', x.answer->'pairs')
           else jsonb_build_object('text', x.answer->>'text') end);
  end loop;
  perform public.finish_session((s->>'session_id')::uuid);
  p1 := public.get_review_plan();
  assert exists (select 1 from json_array_elements(p1->'sections') z where z->>'concept' = 'pc_auxiliaire' and (z->>'done')::boolean), 'I: repaso hecho hoy';
  assert (p1->>'estimated_minutes')::int < (p0->>'estimated_minutes')::int, 'I: los minutos pendientes bajan';
  assert (public.get_home()->'review_plan'->>'done')::int >= 1, 'I: el Inicio cuenta lo hecho';
end $$;

-- ------------------------------------------------------------------ J–K · semana / mes / todo coherentes
do $$
declare w json; m json; a json; c record; h json; pr json;
begin
  w := public.get_mistake_dashboard('week');
  m := public.get_mistake_dashboard('month');
  a := public.get_mistake_dashboard('all');
  for c in select x->>'concept' as concept,
                  (x->>'period_correct')::int + (x->>'period_incorrect')::int + (x->>'period_partial')::int as n,
                  (x->>'total_attempts')::int as total, (x->>'total_correct')::int as ok, (x->>'historical_errors')::int as ko
           from json_array_elements(a->'concepts') x loop
    -- TEST K
    assert c.n = c.total, format('K: %s aciertos + fallos + parciales (%s) = intentos (%s)', c.concept, c.n, c.total);
    assert c.ok + c.ko <= c.total, 'K: aciertos + fallos ≤ intentos';
    -- TEST J: semana ≤ mes ≤ todo
    assert coalesce((select (x->>'period_incorrect')::int from json_array_elements(m->'concepts') x where x->>'concept' = c.concept), 0) <= c.ko, 'J: mes ≤ todo';
    assert coalesce((select (x->>'period_incorrect')::int from json_array_elements(w->'concepts') x where x->>'concept' = c.concept), 0)
        <= coalesce((select (x->>'period_incorrect')::int from json_array_elements(m->'concepts') x where x->>'concept' = c.concept), 0), 'J: semana ≤ mes';
  end loop;
  assert (a->'summary'->>'attempts')::int >= (m->'summary'->>'attempts')::int and (m->'summary'->>'attempts')::int >= (w->'summary'->>'attempts')::int, 'J: resumen semana ≤ mes ≤ todo';
  pr := public.get_concept_progress('pc_participe', 'all');
  assert (pr->>'attempts')::int = (pr->>'correct')::int + (pr->>'incorrect')::int + (pr->>'partial')::int and (pr->>'incorrect')::int = 6, 'K: get_concept_progress';
  h := public.get_concept_history('pc_participe');
  assert json_array_length(h->'days') = 7 and json_array_length(h->'weeks') = 8 and json_array_length(h->'months') = 6, 'historial: 7 días, 8 semanas, 6 meses';
  assert (select sum((x->>'correct')::int + (x->>'incorrect')::int) from json_array_elements(h->'weeks') x) = 14, 'historial: las 8 semanas suman los 14 intentos';
  assert (h->'state'->>'historical_errors')::int = 6, 'historial: 6 fallos históricos';
end $$;
reset role;

-- ------------------------------------------------------------------ errores de la IA → evidencias con fecha (semana / mes)
insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
values ('00000000-0000-4000-8000-0000000c8b02', '00000000-0000-4000-8000-00000000c801', (select id from public.writing_prompts where listed limit 1),
        'B1', 'Il faut que tu viens demain.', 6, 'evaluated');
insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
values ('00000000-0000-4000-8000-0000000c8b02', '00000000-0000-4000-8000-00000000c801', 60, 60, 50, 60, 60, 60,
        '{"errors": [{"concept": "subjonctif", "original": "tu viens", "correction": "tu viennes"}, {"concept": "subjonctif", "original": "x", "correction": "y"}]}', 'test');
do $$ begin
  assert (select count(*) from public.learning_evidence where ref_table = 'writing_evaluations' and ref_id = '00000000-0000-4000-8000-0000000c8b02#ai:subjonctif'
          and concept = 'subjonctif' and outcome = 0) = 1, 'error de la IA → una evidencia por concepto';
end $$;

-- ------------------------------------------------------------------ RLS · el alumno B no ve nada de A
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c802","role":"authenticated"}';
do $$
declare h json;
begin
  assert json_array_length(public.get_mistake_dashboard('all')->'concepts') = 0, 'RLS: B no ve los conceptos de A';
  assert (public.get_mistake_dashboard('all')->'summary'->>'attempts')::int = 0, 'RLS: resumen de B vacío';
  h := public.get_concept_history('pc_participe');
  assert json_typeof(h->'state') = 'null' and json_array_length(h->'examples') = 0 and json_array_length(h->'common_errors') = 0, 'RLS: historial de A invisible para B';
  assert (public.get_concept_progress('pc_participe', 'all')->>'attempts')::int = 0, 'RLS: progreso de A invisible para B';
  assert (select count(*) from public.learning_evidence where user_id = '00000000-0000-4000-8000-00000000c801') = 0, 'RLS: evidencias';
  assert (select count(*) from public.user_errors where user_id = '00000000-0000-4000-8000-00000000c801') = 0, 'RLS: errores';
  assert (select count(*) from public.exercise_attempts where user_id = '00000000-0000-4000-8000-00000000c801') = 0, 'RLS: respuestas';
  assert not exists (select 1 from json_array_elements(public.get_review_plan()->'sections') x where x->>'concept' in ('pc_participe', 'pc_auxiliaire')),
    'RLS: el repaso de B no incluye los conceptos de A';
  begin
    perform public._mistakes('00000000-0000-4000-8000-00000000c801');
    assert false, 'B llama a _mistakes de A';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'PRACTICE PROGRESS V8 TESTS PASSED' as result;
rollback;
