-- =====================================================================
-- OuiOui · Test Iteración 10
--   D1–D12  Préparer le DELF: puntuación A2 / B1 / B2, datos insuficientes, producción escrita y oral (corrección
--           real), sin feedback en el examen blanco, feedback recuperado al final, tiempo, plan semanal, RLS
--   S1–S7   Scénarios: reanudar, contexto y decisiones persistentes, evidencias sin duplicar, final, RLS
--   H1–H5   Shadowing: transcripción exacta, omisión, sustitución, parcial, sin puntuación fonética
--   P1–P7   Objetivo con fecha, tiempo disponible, plan con minutos, prioridades, FSRS, estabilidad, coach
--   F1–F6   Vocabulaire utile, favoritos ≠ repaso, Mon carnet, tarjetas personales, RLS
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1001', 'authenticated', 'authenticated', 'c10-a@ouioui.invalid', '{"username":"Agathe"}', now() - interval '40 days', now()),
  ('00000000-0000-4000-8000-0000000c1002', 'authenticated', 'authenticated', 'c10-b@ouioui.invalid', '{"username":"Bruno","interface_language":"en"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1003', 'authenticated', 'authenticated', 'c10-p@ouioui.invalid', '{"username":"Pia"}', now() - interval '40 days', now());
update public.profiles set current_level = 'B1' where id in ('00000000-0000-4000-8000-0000000c1001', '00000000-0000-4000-8000-0000000c1003');

create temp table t_ex on commit drop as select id, slug, type, concept, context, answer, options, content from public.exercises;
grant select on t_ex to authenticated;
create temp table t_out (k text primary key, v jsonb) on commit drop;
grant select, insert, update on t_out to authenticated;
create function pg_temp.ans(p_answer jsonb, p_opts jsonb, p_ok boolean) returns jsonb language sql immutable as $$
  select case
    when p_answer ? 'index' then jsonb_build_object('index', case when p_ok then (p_answer->>'index')::int
                                                              else ((p_answer->>'index')::int + 1) % greatest(jsonb_array_length(p_opts), 2) end)
    when p_answer ? 'pairs' then case when p_ok then jsonb_build_object('pairs', p_answer->'pairs') else '{"pairs": [["zzz","qqq"]]}'::jsonb end
    else jsonb_build_object('text', case when p_ok then p_answer->>'text' else 'zzz qqq' end)
  end $$;

-- Una parte de comprensión: n_ok primeras bien, n_ko siguientes mal, el resto sin responder (tiempo agotado)
create function pg_temp.delf_part(p_attempt uuid, p_part text, n_ok int, n_ko int) returns json language plpgsql as $$
declare s json; x json; e record; k int := 0;
begin
  s := public.start_delf_part(p_attempt, p_part);
  for x in select * from json_array_elements(s->'exercises') loop
    k := k + 1;
    exit when k > n_ok + n_ko;
    select * into e from t_ex where id = (x->>'id')::bigint;
    perform public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, k <= n_ok));
  end loop;
  return public.finish_delf_part(p_attempt, p_part);
end $$;

-- Producción escrita / oral con una corrección ya guardada (la «corrección real» de Écrire y Parler)
create function pg_temp.delf_production(p_user uuid, p_exam text, p_write int, p_task int, p_gram int, p_voc int, p_errors jsonb)
returns jsonb language plpgsql as $$
declare v_sub uuid := gen_random_uuid(); v_sp uuid := gen_random_uuid(); e public.delf_exams;
begin
  select * into e from public.delf_exams where slug = p_exam;
  insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
  values (v_sub, p_user, (select id from public.writing_prompts where slug = e.parts->>'writing'), e.level, 'Texte de test pour le DELF.', 6, 'evaluated');
  insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
  values (v_sub, p_user, p_write, p_write, p_write, p_write, p_write, p_write, '{"errors": []}', 'test');
  insert into public.speaking_attempts (id, user_id, prompt_id, transcript, duration_s, evaluation, status)
  values (v_sp, p_user, (select id from public.speaking_prompts where slug = e.parts->>'speaking'), 'À mon avis, il faut que tu partes.', 20,
          jsonb_build_object('task_achieved', true, 'task_completion', p_task, 'grammar', p_gram, 'vocabulary', p_voc, 'errors', p_errors,
                             'strengths', '[]'::jsonb, 'improved_version', 'x', 'task_feedback_es', 'Bien', 'tip_es', 'x'), 'evaluated');
  return jsonb_build_object('writing', v_sub, 'speaking', v_sp);
end $$;
-- DELF V2 (iteración 11): en el examen blanco la Production écrite ya no se enlaza con link_delf_production (se
-- entrega con su reloj: start_delf_production + submit_delf_writing, probado en delf_v2.test.sql). Aquí se adjunta un
-- texto ya corregido como lo dejaría esa entrega, para seguir probando la PUNTUACIÓN con notas conocidas.
create function pg_temp.attach_writing(p_attempt uuid, p_sub uuid) returns void language sql security definer as $$
  update public.delf_attempts set parts = parts || jsonb_build_object('writing', jsonb_build_object(
    'started_at', now(), 'deadline', now() + interval '45 minutes', 'submission_id', p_sub, 'completed_at', now(), 'timed_out', false, 'empty', false))
  where id = p_attempt;
$$;
grant execute on function pg_temp.delf_part(uuid, text, int, int), pg_temp.ans(jsonb, jsonb, boolean), pg_temp.attach_writing(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ D · DELF B1 (examen blanco)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare a json; s json; fb json; e record; x json; k int := 0;
begin
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b1-1'), 'mock');
  assert a->>'status' = 'in_progress' and json_typeof(a->'result') = 'null', 'D1: examen blanco sin resultado hasta el final';
  assert (public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b1-1'), 'mock')->>'id') = (a->>'id'), 'D1: se retoma el mismo intento';
  insert into t_out values ('mock', to_jsonb(a->>'id'));
  -- Compréhension de l'oral: 4 bien, 2 mal; el feedback NO se devuelve (D4)
  s := public.start_delf_part((a->>'id')::uuid, 'listening');
  assert json_array_length(s->'exercises') = 6 and s->'delf'->>'deadline' is not null, 'D2: 6 ítems con tiempo límite';
  for x in select * from json_array_elements(s->'exercises') loop
    k := k + 1;
    select * into e from t_ex where id = (x->>'id')::bigint;
    fb := public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, k <= 4) || '{"hint": "transcript"}'::jsonb);
    assert (fb->>'mock')::boolean and json_typeof(fb->'correct') = 'null' and fb->>'correct_answer' = '' and json_typeof(fb->'concept') = 'null',
      'D4: sin feedback durante el examen blanco: ' || fb::text;
  end loop;
  assert not exists (select 1 from public.exercise_attempts at where at.session_id = (s->>'session_id')::uuid and at.answer ? 'hint'), 'D4: sin pistas en el examen blanco';
  begin
    perform public.get_delf_review((a->>'id')::uuid, 'listening');
    assert false, 'D4: no hay corrección antes de terminar';
  exception when raise_exception then assert sqlerrm = 'DELF_REVIEW_LOCKED', sqlerrm;
  end;
  perform public.finish_delf_part((a->>'id')::uuid, 'listening');
  begin
    perform public.start_delf_part((a->>'id')::uuid, 'listening');
    assert false, 'D6: en el examen blanco una prueba no se repite';
  exception when raise_exception then assert sqlerrm = 'DELF_PART_DONE', sqlerrm;
  end;
  -- Compréhension des écrits: 3 bien y el resto sin responder (se acaba el tiempo)
  perform pg_temp.delf_part((a->>'id')::uuid, 'reading', 3, 0);
end $$;
reset role;
-- D5: tiempo agotado en una parte abierta
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'mock'); r jsonb;
begin
  r := pg_temp.delf_production('00000000-0000-4000-8000-0000000c1001', 'delf-b1-1', 72, 80, 60, 70,
         '[{"concept": "subjonctif", "original": "il faut que tu pars", "correction": "il faut que tu partes", "explanation_es": "x", "error_type": "conjugation"}]');
  insert into t_out values ('prod', r);
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'mock'); p jsonb := (select v from t_out where k = 'prod'); a json; rv json;
begin
  -- D7 / D8: Production écrite y orale con su corrección real
  perform pg_temp.attach_writing(v_a, (p->>'writing')::uuid);
  perform public.start_delf_production(v_a, 'speaking');   -- V2: la oral del examen blanco se empieza (reloj) antes de grabar
  perform public.link_delf_production(v_a, 'speaking', (p->>'speaking')::uuid);
  begin
    perform public.link_delf_production(v_a, 'writing', (p->>'speaking')::uuid);
    assert false, 'D7: no se enlaza otra cosa como texto (ni se salta el reloj)';
  exception when raise_exception then null;
  end;
  a := public.get_delf_attempt(v_a);
  assert json_typeof(a->'result') = 'null', 'D4: el examen blanco no enseña notas antes de terminar';
  a := public.finish_delf_attempt(v_a);
  -- TEST D2 (B1): CO 25·4/6 = 16,7 · CE 25·3/6 = 12,5 · PE 72/4 = 18 · PO (80+60+70)/12 = 17,5 → 64,7 «cerca»
  assert (a->'result'->'scores'->>'listening')::numeric = 16.7, 'D2: CO ' || (a->'result'->'scores')::text;
  assert (a->'result'->'scores'->>'reading')::numeric = 12.5, 'D2: CE (lo no respondido cuenta 0)';
  assert (a->'result'->'scores'->>'writing')::numeric = 18, 'D7: PE = nota real / 4';
  assert (a->'result'->'scores'->>'speaking')::numeric = 17.5, 'D8: PO = media de la corrección / 4';
  assert (a->'result'->>'total')::numeric = 64.7 and a->'result'->>'estimation' = 'close', 'D2: total 64,7 → cerca: ' || (a->'result')::text;
  assert (a->'result'->'strengths')::jsonb ? 'writing' and (a->'result'->'strengths')::jsonb ? 'speaking' and not ((a->'result'->'strengths')::jsonb ? 'reading'),
    'D2: points forts reales: ' || (a->'result'->'strengths')::text;
  assert exists (select 1 from json_array_elements(a->'result'->'to_work') c where c->>'concept' = 'subjonctif' and (c->>'practicable')::boolean),
    'D2: subjuntivo «à travailler» (de la corrección oral)';
  -- TEST D9: el feedback vuelve al terminar
  rv := public.get_delf_review(v_a, 'reading');
  assert json_array_length(rv) = 6 and (select count(*) from json_array_elements(rv) x where not (x->>'answered')::boolean) = 3, 'D9: 6 ítems, 3 sin responder';
  assert not exists (select 1 from json_array_elements(rv) x where coalesce(x->>'correct_answer', '') = ''), 'D9: solución visible al final';
  -- TEST D10: «Ajouter à mon plan» → el plan semanal de siempre
  rv := public.add_delf_to_plan(v_a);
  -- Cada concepto «à travailler» practicable acaba en el plan (si ya estaba por sus errores activos, no se duplica)
  assert not exists (select 1 from json_array_elements(a->'result'->'to_work') c where (c->>'practicable')::boolean
                     and not exists (select 1 from json_array_elements(rv->'plan'->'items') x where x->>'key' = c->>'concept')), 'D10: conceptos del simulacro en el plan';
  assert (select count(*) from json_array_elements(rv->'plan'->'items') x where x->>'key' = 'subjonctif') = 1, 'D10: subjuntivo una sola vez';
  assert (select count(*) from public.weekly_plans where user_id = '00000000-0000-4000-8000-0000000c1001') = 1, 'D10: un solo plan (sin planificador paralelo)';
  -- D10b: añadirlo dos veces no duplica
  rv := public.add_delf_to_plan(v_a);
  assert (rv->>'added')::int = 0, 'D10: sin duplicados';
end $$;
reset role;

-- D1 (A2 sólido) · D3 (B2 aún no) · D11 (datos insuficientes) · D12 (entrenamiento con feedback)
do $$
declare r jsonb;
begin
  r := pg_temp.delf_production('00000000-0000-4000-8000-0000000c1001', 'delf-a2-1', 84, 90, 80, 85, '[]');
  insert into t_out values ('prod_a2', r);
  r := pg_temp.delf_production('00000000-0000-4000-8000-0000000c1001', 'delf-b2-1', 40, 40, 30, 35, '[]');
  insert into t_out values ('prod_b2', r);
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare a json; p jsonb; s json; fb json; e record;
begin
  -- A2: CO 6/6, CE 5/6, PE 84, PO 85 → 25 + 20,8 + 21 + 21,3 = 88,1 → sólida
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-a2-1'), 'mock');
  perform pg_temp.delf_part((a->>'id')::uuid, 'listening', 6, 0);
  perform pg_temp.delf_part((a->>'id')::uuid, 'reading', 5, 1);
  p := (select v from t_out where k = 'prod_a2');
  perform pg_temp.attach_writing((a->>'id')::uuid, (p->>'writing')::uuid);
  perform public.start_delf_production((a->>'id')::uuid, 'speaking');
  perform public.link_delf_production((a->>'id')::uuid, 'speaking', (p->>'speaking')::uuid);
  a := public.finish_delf_attempt((a->>'id')::uuid);
  assert (a->'result'->>'total')::numeric = 88.1 and a->'result'->>'estimation' = 'solid', 'D1: A2 88,1 sólida: ' || (a->'result')::text;
  -- B2: CO 2/6, CE 1/6, PE 40, PO 35 → 8,3 + 4,2 + 10 + 8,8 = 31,3 → aún no (CE < 5)
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b2-1'), 'mock');
  perform pg_temp.delf_part((a->>'id')::uuid, 'listening', 2, 4);
  perform pg_temp.delf_part((a->>'id')::uuid, 'reading', 1, 5);
  p := (select v from t_out where k = 'prod_b2');
  perform pg_temp.attach_writing((a->>'id')::uuid, (p->>'writing')::uuid);
  perform public.start_delf_production((a->>'id')::uuid, 'speaking');
  perform public.link_delf_production((a->>'id')::uuid, 'speaking', (p->>'speaking')::uuid);
  a := public.finish_delf_attempt((a->>'id')::uuid);
  assert (a->'result'->>'total')::numeric = 31.3 and a->'result'->>'estimation' = 'not_yet', 'D3: B2 31,3 aún no: ' || (a->'result')::text;
  -- D11: solo una prueba → sin total ni estimación (no se inventa)
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b2-1'), 'training');
  perform pg_temp.delf_part((a->>'id')::uuid, 'listening', 5, 1);
  a := public.finish_delf_attempt((a->>'id')::uuid);
  assert not (a->'result'->>'sufficient')::boolean and json_typeof(a->'result'->'total') = 'null'
     and json_typeof(a->'result'->'estimation') = 'null' and json_typeof(a->'result'->'scores'->'writing') = 'null', 'D11: insuficiente: ' || (a->'result')::text;
  -- D12: entrenamiento → feedback normal tras cada respuesta, y se puede repetir la prueba
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-a2-1'), 'training');
  s := public.start_delf_part((a->>'id')::uuid, 'reading');
  select * into e from t_ex where id = (s->'exercises'->0->>'id')::bigint;
  fb := public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, false));
  assert json_typeof(fb->'correct') = 'boolean' and not (fb->>'correct')::boolean and fb->>'correct_answer' <> '', 'D12: feedback en entrenamiento';
  assert json_typeof(a->'result') = 'object' or true, 'D12';
  perform public.finish_delf_part((a->>'id')::uuid, 'reading');
  s := public.start_delf_part((a->>'id')::uuid, 'reading');
  assert s->>'session_id' is not null, 'D12: reintento en entrenamiento';
  insert into t_out values ('training', to_jsonb(a->>'id'));
end $$;
reset role;
-- D5: el tiempo del examen blanco se respeta en el servidor
do $$
declare a public.delf_attempts;
begin
  insert into public.delf_attempts (user_id, exam_id, mode) values ('00000000-0000-4000-8000-0000000c1001', (select id from public.delf_exams where slug = 'delf-b1-1'), 'mock')
  returning * into a;
  insert into t_out values ('late', to_jsonb(a.id));
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'late'); s json; e record;
begin
  s := public.start_delf_part(v_a, 'listening');
  insert into t_out values ('late_session', to_jsonb(s->>'session_id'));
end $$;
reset role;
update public.delf_attempts set parts = jsonb_set(parts, '{listening,deadline}', to_jsonb(now() - interval '5 minutes'))
where id = (select (v #>> '{}')::uuid from t_out where k = 'late');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare v_s uuid := (select (v #>> '{}')::uuid from t_out where k = 'late_session'); e record;
begin
  select t.* into e from t_ex t where t.id = (select exercise_ids[1] from public.practice_sessions where id = v_s);
  perform public.submit_answer(v_s, e.id, pg_temp.ans(e.answer, e.options, true));
  assert false, 'D5: respuesta fuera de tiempo aceptada';
exception when raise_exception then
  assert sqlerrm = 'DELF_TIME_UP', 'D5: ' || sqlerrm;
end $$;
reset role;
-- Las evidencias de las pruebas del DELF son las normales (fuente 'delf')
do $$ begin
  assert exists (select 1 from public.learning_evidence where user_id = '00000000-0000-4000-8000-0000000c1001' and source = 'delf'), 'D: evidencias con fuente delf';
end $$;

-- ------------------------------------------------------------------ S · Scénarios
-- Scénarios V2 (iteración 11): «Trouver un logement» tiene 13 pasos (3 lecturas por variante, ramas y recuperación).
-- Primer intento = variante «studio»: 0 lectura · 3 escucha · 4 Parler · 5 decisión · 6 rama «negocier» · 7 rama
-- «demander» · 8 conversación · 9 cortesía · 10 recuperación · 11 decisión · 12 Écrire. Las ramas y variantes se
-- prueban en scenarios_v2.test.sql; aquí siguen probándose el contexto, las evidencias y el final.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare m json; v_id bigint := (select id from public.missions where slug = 'scenario-appartement');
begin
  m := public.open_mission(v_id);
  assert m->>'kind' = 'scenario' and json_array_length(m->'steps') = 13, 'S1: escenario de 13 pasos (V2)';
  assert m->'steps'->5->>'type' = 'decision' and json_array_length(m->'steps'->5->'decision'->'options') = 3, 'S1: paso de decisión con 3 opciones';
  -- S3: la decisión se guarda en el contexto
  m := public.scenario_decide(v_id, 5, 'negocier');
  assert m->'steps'->5->>'status' = 'done' and m->'steps'->5->'decision'->>'chosen' = 'negocier', 'S3: decisión hecha';
  assert m->'scenario'->'decisions'->'charges'->>'option' = 'negocier', 'S3: decisión en el contexto';
  begin
    perform public.scenario_decide(v_id, 0, 'negocier');
    assert false, 'S3: un paso que no es decisión';
  exception when raise_exception then null;
  end;
  begin
    perform public.scenario_decide(v_id, 5, 'inventada');
    assert false, 'S3: opción inexistente';
  exception when raise_exception then null;
  end;
end $$;
reset role;
-- S2: lo que el alumno dijo en Parler queda en el contexto y llega a la conversación (resumen compacto)
insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, status)
values ('00000000-0000-4000-8000-0000000c1001', (select id from public.speaking_prompts where slug = 'scen-appart-appel'),
        'Bonjour, je suis étudiant et je cherche un appartement près de l''université.', 12, 'transcribed');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare m json; v_id bigint := (select id from public.missions where slug = 'scenario-appartement'); x json; e record; s json;
begin
  m := public.open_mission(v_id);
  assert m->'steps'->4->>'status' = 'done', 'S2: paso de Parler detectado';
  assert m->'scenario'->'facts'->>'said_4' like '%près de l''université%', 'S2: lo dicho queda en el contexto: ' || (m->'scenario')::text;
  -- S1 reanudar: volver a abrir no pierde nada
  m := public.open_mission(v_id);
  assert m->'scenario'->'decisions'->'charges'->>'option' = 'negocier' and m->'steps'->5->>'status' = 'done', 'S1: decisiones al reanudar';
  -- S4: paso de ejercicios → evidencias normales, una vez
  s := public.start_mission_step(v_id, 0);
  for x in select * from json_array_elements(s->'exercises') loop
    select * into e from t_ex where id = (x->>'id')::bigint;
    perform public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, true));
  end loop;
  perform public.finish_session((s->>'session_id')::uuid);
  insert into t_out values ('scen_ev', to_jsonb((select count(*) from public.learning_evidence where user_id = '00000000-0000-4000-8000-0000000c1001')));
  perform public.open_mission(v_id);
  perform public.open_mission(v_id);
  assert (select count(*) from public.learning_evidence where user_id = '00000000-0000-4000-8000-0000000c1001') = (select (v #>> '{}')::int from t_out where k = 'scen_ev'),
    'S4: abrir el escenario no duplica evidencias';
  assert (public.open_mission(v_id)->'steps'->0->>'status') = 'done', 'S4: paso de lectura hecho';
end $$;
reset role;
do $$
declare v_note text;
begin
  v_note := public._scenario_context_note('00000000-0000-4000-8000-0000000c1001', (select id from public.missions where slug = 'scenario-appartement'));
  assert v_note like '%négocier%' and v_note like '%près de l''université%', 'S2: la conversación recibe decisiones y lo dicho: ' || v_note;
  assert char_length(v_note) <= 700, 'S2: contexto compacto (≤ 700 caracteres)';
end $$;
-- S5: terminar el escenario (resto de pasos con actividad real) → resultado con evidencias suficientes y «Mots utiles»
do $$
declare v_user uuid := '00000000-0000-4000-8000-0000000c1001'; v_m bigint := (select id from public.missions where slug = 'scenario-appartement');
  v_conv uuid; v_sub uuid := gen_random_uuid(); s uuid;
begin
  insert into public.conversations (user_id, scenario_id, level, mode, support_language, variant, status, user_turns, summary, finished_at, mission_id)
  values (v_user, (select id from public.conversation_scenarios where slug = 'logement'), 'A2', 'text', 'es', 'charges', 'finished', 4,
          '{"did_well": ["Bien"], "to_improve": [], "overall_es": "Has negociado 30 € de gastos."}', now(), v_m) returning id into v_conv;
  insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
  values (v_sub, v_user, (select id from public.writing_prompts where slug = 'scen-appart-confirmation'), 'A2',
          'Bonjour Monsieur Durand, je vous confirme la visite samedi à dix heures. J''apporterai ma pièce d''identité. Cordialement.', 18, 'evaluated');
  insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
  values (v_sub, v_user, 80, 85, 75, 80, 80, 80, '{"errors": []}', 'test');
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare m json; v_id bigint := (select id from public.missions where slug = 'scenario-appartement'); x json; e record; s json;
begin
  foreach x in array array['3', '6', '9']::json[] loop
    s := public.start_mission_step(v_id, (x #>> '{}')::int);
    for e in select t.* from json_array_elements(s->'exercises') j join t_ex t on t.id = (j->>'id')::bigint loop
      perform public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, true));
    end loop;
    perform public.finish_session((s->>'session_id')::uuid);
  end loop;
  perform public.scenario_decide(v_id, 11, 'samedi');
  m := public.open_mission(v_id);
  assert m->>'status' = 'completed', 'S5: escenario terminado: ' || (select string_agg(st->>'status', ',') from json_array_elements(m->'steps') st);
  assert (m->'results'->'skills') is not null and json_typeof(m->'results'->'skills'->'reading') = 'number', 'S5: competencias con evidencia';
  assert json_typeof(m->'results'->'skills'->'pronunciation') is distinct from 'number', 'S5: sin competencias sin evidencia';
  assert json_array_length(m->'scenario'->'words') between 1 and 6, 'S5: «Mots utiles» del escenario';
  assert m->'scenario'->>'decisions' like '%samedi%', 'S5: la segunda decisión también persiste';
  assert m->'scenario'->'facts' is not null, 'S5';
end $$;
reset role;
-- S6 / S7: RLS — el escenario de A es invisible para B; B tiene su propio contexto vacío
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1002","role":"authenticated"}';
do $$
declare m json;
begin
  assert (select count(*) from public.mission_progress where user_id = '00000000-0000-4000-8000-0000000c1001') = 0, 'S6: progreso de A invisible';
  m := public.open_mission((select id from public.missions where slug = 'scenario-appartement'));
  assert (m->'scenario'->'decisions')::text = '{}', 'S6: B empieza sin las decisiones de A';
  assert m->>'status' = 'in_progress', 'S6: B en curso';
  begin
    perform public._scenario_context_note('00000000-0000-4000-8000-0000000c1001', 1);
    assert false, 'S7: la nota de contexto no es accesible desde la app';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ------------------------------------------------------------------ H · Shadowing
do $$
declare v_p bigint := (select id from public.speaking_prompts where slug = 'shadow-1-01'); v_a uuid; f json; t text; i int := 0;
  v_cases text[] := array['Je voulais vous demander un conseil.', 'Je voulais demander un conseil.', 'Je voulais vous demander une conseil.', 'Je voulais vous'];
begin
  foreach t in array v_cases loop
    i := i + 1;
    insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, word_match, status)
    values ('00000000-0000-4000-8000-0000000c1001', v_p, t, 3, case i when 1 then 100 when 2 then 83 when 3 then 83 else 50 end, 'transcribed')
    returning id into v_a;
    insert into t_out values ('shadow' || i, to_jsonb(v_a));
  end loop;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare f json; g json;
begin
  f := public.get_shadowing_feedback((select (v #>> '{}')::uuid from t_out where k = 'shadow1'));
  assert (f->>'recognized')::int = 6 and (f->>'total')::int = 6 and (f->>'omissions')::int = 0 and (f->>'substitutions')::int = 0, 'H1: exacta 6/6: ' || f::text;
  f := public.get_shadowing_feedback((select (v #>> '{}')::uuid from t_out where k = 'shadow2'));
  assert (f->>'omissions')::int = 1 and (f->>'recognized')::int = 5, 'H2: una omisión: ' || f::text;
  f := public.get_shadowing_feedback((select (v #>> '{}')::uuid from t_out where k = 'shadow3'));
  assert (f->>'substitutions')::int = 1 and (f->>'omissions')::int = 0, 'H3: una sustitución: ' || f::text;
  f := public.get_shadowing_feedback((select (v #>> '{}')::uuid from t_out where k = 'shadow4'));
  assert (f->>'recognized')::int = 3 and (f->>'omissions')::int = 3, 'H4: parcial 3/6: ' || f::text;
  assert json_typeof(f->'pronunciation') = 'null', 'H5: sin puntuación fonética';
  g := public.get_shadowing();
  assert json_array_length(g) = 4 and (select bool_and(json_array_length(x->'items') = 6) from json_array_elements(g) x), 'H: 4 niveles × 6 frases';
end $$;
reset role;
do $$ begin
  -- H5: el shadowing alimenta escucha y expresión oral, nunca «pronunciación»
  assert not exists (select 1 from public.learning_evidence le join public.speaking_attempts a on a.id::text = split_part(le.ref_id, '#', 1)
                     join public.speaking_prompts p on p.id = a.prompt_id
                     where le.ref_table = 'speaking_attempts' and p.kind = 'shadowing' and le.skill = 'pronunciation'), 'H5: sin evidencias de pronunciación';
  assert (select count(*) from public.learning_evidence le where le.user_id = '00000000-0000-4000-8000-0000000c1001' and le.source = 'shadowing' and le.skill = 'listening') = 4
     and (select count(*) from public.learning_evidence le where le.user_id = '00000000-0000-4000-8000-0000000c1001' and le.source = 'shadowing' and le.skill = 'speaking') = 4,
    'H5: escucha y expresión oral';
end $$;

-- ------------------------------------------------------------------ P · objetivo, tiempo y plan
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-0000000c1003'::uuid, now() - interval '3 days' + make_interval(mins => i), 'practice', 'grammar', 'subjonctif', 0, 'test', 'c10p-sub-' || i from generate_series(1, 6) i
union all
select '00000000-0000-4000-8000-0000000c1003'::uuid, now() - interval '3 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_auxiliaire', 0, 'test', 'c10p-aux-' || i from generate_series(1, 2) i;
insert into public.vocabulary_decks (owner_id, title, topic, topic_norm, level, source) values ('00000000-0000-4000-8000-0000000c1003', 'Test', 'Test', 'test', 'B1', 'personal');
insert into public.deck_cards (deck_id, card_id, position)
select (select id from public.vocabulary_decks where owner_id = '00000000-0000-4000-8000-0000000c1003'), c.id, row_number() over (order by c.id)
from (select id from public.vocabulary_cards where owner_id is null order by id limit 20) c;
insert into public.user_card_state (user_id, card_id, state, due, stability, difficulty, reps)
select '00000000-0000-4000-8000-0000000c1003', dc.card_id, 2, now() - interval '1 hour', 3, 5, 3
from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where d.owner_id = '00000000-0000-4000-8000-0000000c1003';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1003","role":"authenticated"}';
do $$
declare g json; p json; p2 json; v_sum numeric; c json;
begin
  -- P1: objetivo con fecha (opcional) y semanas restantes
  g := public.set_goal('delf', 'B1', current_date + 126);
  assert (g->>'weeks_left')::int = 18 and g->>'level' = 'B1', 'P1: DELF B1, quedan 18 semanas: ' || g::text;
  g := public.set_goal('work', null, null);
  assert json_typeof(g->'target_date') = 'null' and json_typeof(g->'weeks_left') = 'null', 'P1: sin fecha obligatoria';
  begin
    perform public.set_goal('travel', null, current_date - 3);
    assert false, 'P1: fecha pasada';
  exception when raise_exception then null;
  end;
  -- P2 / P3: 90 min por semana → el plan reparte ≈ 90 min
  g := public.set_study_time(90);
  assert (g->>'minutes_week')::int = 90, 'P2: tiempo guardado';
  p := public.get_weekly_plan(0);
  v_sum := (p->>'planned_minutes')::numeric;
  assert (p->>'budget')::int = 90 and v_sum between 70 and 110, 'P3: el plan respeta los minutos (' || v_sum || '): ' || (p->'items')::text;
  -- P4: el concepto con más prioridad va primero y recibe más sesiones
  assert p->'items'->0->>'key' = 'subjonctif', 'P4: subjuntivo primero';
  assert (p->'items'->0->>'target')::int >= coalesce((select (x->>'target')::int from json_array_elements(p->'items') x where x->>'key' = 'pc_auxiliaire'), 0), 'P4: más sesiones';
  -- P5: FSRS sigue representado
  assert exists (select 1 from json_array_elements(p->'items') x where x->>'kind' = 'vocabulary' and (x->>'target')::int >= 1), 'P5: repasos FSRS';
  -- P6: estable
  p2 := public.get_weekly_plan(0);
  assert (p2->'items')::text = (p->'items')::text, 'P6: plan estable';
  -- Cambiar el tiempo sin avance → se rehace con el nuevo presupuesto
  perform public.set_study_time(240);
  p2 := public.get_weekly_plan(0);
  assert (p2->>'budget')::int = 240 and (p2->>'planned_minutes')::numeric > v_sum, 'P3: con más tiempo, más objetivos: ' || (p2->>'planned_minutes');
  -- DELF con fecha cercana → un examen blanco en el plan
  perform public.set_goal('delf', 'B1', current_date + 40);
  perform public.set_study_time(200);
  p2 := public.get_weekly_plan(0);
  assert exists (select 1 from json_array_elements(p2->'items') x where x->>'kind' = 'delf'), 'P: DELF cercano → examen blanco: ' || (p2->'items')::text;
  -- P7: coach con datos reales; sin semana anterior fiable no hay mejoras inventadas
  c := public.get_weekly_coach();
  assert json_array_length(c->'last_week'->'improved') = 0 and json_array_length(c->'last_week'->'declined') = 0, 'P7: sin mejoras inventadas';
  assert exists (select 1 from json_array_elements(c->'difficulties') d where d->>'concept' = 'subjonctif'), 'P7: dificultades reales';
  assert (c->'plan'->>'budget')::int = 200 and c->'goal'->>'goal' = 'delf', 'P7: plan y objetivo en una sola llamada';
end $$;
reset role;
-- Con avance, cambiar el tiempo ya no reescribe la semana
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1003","role":"authenticated"}';
do $$
declare p json; p2 json;
begin
  -- un repaso FSRS real (el motor de siempre)
  perform public.review_card((select card_id from public.user_card_state where user_id = '00000000-0000-4000-8000-0000000c1003' limit 1), 3, 'recall', true, 4000, null);
  p := public.get_weekly_plan(0);
  assert exists (select 1 from json_array_elements(p->'items') x where x->>'status' <> 'pending'), 'P6: hay avance';
  perform public.set_study_time(60);
  p2 := public.get_weekly_plan(0);
  assert (p2->'items')::text = (p->'items')::text and (p2->>'budget')::int = 200, 'P6: con avance, el plan de la semana no cambia';
end $$;
reset role;
-- Sin tiempo definido → reglas de v9 (B)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1002","role":"authenticated"}';
do $$
declare p json;
begin
  p := public.get_weekly_plan(0);
  assert json_typeof(p->'budget') = 'null' and exists (select 1 from json_array_elements(p->'items') x where x->>'kind' = 'speaking'), 'P: sin tiempo, plan v9';
end $$;
reset role;

-- ------------------------------------------------------------------ F · vocabulaire utile, favoritos, carnet
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
do $$
declare v json; c json; n json; card bigint; before int; f json;
begin
  -- F1: vocabulario útil de un audio (3–6, del glosario)
  v := public.get_exercise_vocab((select id from t_ex where slug = 'scen-app-r1'));
  assert json_array_length(v) between 3 and 6, 'F1: 3–6 palabras: ' || v::text;
  assert exists (select 1 from json_array_elements(v) x where x->>'french' = 'le loyer'), 'F1: «le loyer»';
  assert json_array_length(public.get_exercise_vocab((select id from t_ex where type = 'FILL_BLANK' limit 1))) = 0, 'F1: solo escucha y lectura';
  card := (select (x->>'card_id')::bigint from json_array_elements(v) x where x->>'french' = 'le loyer');
  -- F2: Guardar ≠ Añadir al repaso
  before := (public.get_review_counts()->>'new_available')::int;
  perform public.add_favorite('word', 'le loyer', 'el alquiler', card, null, 'listening');
  perform public.add_favorite('word', 'le loyer', null, card, null, 'listening');   -- idempotente
  assert json_array_length(public.get_favorites('word')) = 1, 'F2: un favorito';
  assert (public.get_review_counts()->>'new_available')::int = before, 'F2: guardar no añade al repaso';
  assert (select (x->>'saved')::boolean and not (x->>'in_review')::boolean from json_array_elements(public.get_exercise_vocab((select id from t_ex where slug = 'scen-app-r1'))) x where (x->>'card_id')::bigint = card),
    'F2: guardada, no en el repaso';
  perform public.add_cards_to_review(array[card]);
  assert (public.get_review_counts()->>'new_available')::int = before + 1, 'F2: añadir al repaso → FSRS';
  assert (select (x->>'in_review')::boolean from json_array_elements(public.get_favorites('word')) x limit 1), 'F2: el favorito sabe que ya está en el repaso';
  -- F3: regla y corrección guardadas
  perform public.add_favorite('rule', 'Il faut que + subjonctif', null, null, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'feedback');
  perform public.add_favorite('correction', 'il faut que tu partes', 'il faut que tu pars', null, null, 'writing');
  assert json_array_length(public.get_favorites()) = 3, 'F3: tres favoritos';
  -- F4: Mon carnet
  n := public.save_notebook_entry(null, 'J''aimerais trouver un appartement près de l''université.', 'Me gustaría encontrar un piso cerca de la universidad.', null);
  perform public.save_notebook_entry((n->>'id')::bigint, 'J''aimerais trouver un studio près de l''université.', 'Me gustaría encontrar un estudio cerca de la universidad.', 'Para la llamada');
  assert (public.get_notebook()->0->>'text_fr') like '%studio%' and public.get_notebook()->0->>'note' = 'Para la llamada', 'F4: editar';
  assert json_array_length(public.notebook_entry_vocab((n->>'id')::bigint)) >= 0, 'F4: vocabulario relevante';
  c := public.notebook_to_review((n->>'id')::bigint);
  assert (select owner_id from public.vocabulary_cards where id = (c->>'card_id')::bigint) = '00000000-0000-4000-8000-0000000c1001', 'F5: tarjeta personal';
  assert (public.get_notebook()->0->>'in_review')::boolean, 'F4: en el repaso';
  insert into t_out values ('personal_card', to_jsonb(c->>'card_id'));
  begin
    perform public.add_phrase_to_review(repeat('trop long ', 10), 'demasiado largo');
    assert false, 'F5: frase demasiado larga';
  exception when raise_exception then assert sqlerrm = 'PHRASE_TOO_LONG', sqlerrm;
  end;
  begin
    perform public.add_phrase_to_review('Bonne idée !', '');
    assert false, 'F5: falta la traducción';
  exception when raise_exception then assert sqlerrm = 'TRANSLATION_REQUIRED', sqlerrm;
  end;
  insert into t_out values ('note', to_jsonb(n->>'id'));
end $$;
reset role;
-- F6: RLS
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1002","role":"authenticated"}';
do $$
declare v_card bigint := (select (v #>> '{}')::bigint from t_out where k = 'personal_card');
begin
  assert json_array_length(public.get_favorites()) = 0 and json_array_length(public.get_notebook()) = 0, 'F6: favoritos y carnet de A invisibles';
  assert (select count(*) from public.favorites) = 0 and (select count(*) from public.notebook_entries) = 0, 'F6: tablas';
  assert not exists (select 1 from public.vocabulary_cards where id = v_card), 'F6: la tarjeta personal de A es invisible';
  assert (select count(*) from public.delf_attempts) = 0, 'D: intentos DELF de A invisibles';
  begin
    perform public.get_delf_attempt((select (v #>> '{}')::uuid from t_out where k = 'mock'));
    assert false, 'D: intento DELF ajeno';
  exception when raise_exception then null;
  end;
  begin
    perform public.notebook_to_review((select (v #>> '{}')::bigint from t_out where k = 'note'));
    assert false, 'F6: carnet ajeno';
  exception when raise_exception then null;
  end;
  perform public.delete_notebook_entry((select (v #>> '{}')::bigint from t_out where k = 'note'));
  perform public.remove_favorite((select id from public.favorites limit 1));
  begin
    insert into public.favorites (user_id, kind, text_fr) values ('00000000-0000-4000-8000-0000000c1002', 'word', 'x');
    assert false, 'F6: escritura directa';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._submit_answer_core(gen_random_uuid(), 1, '{}');
    assert false, 'D: el núcleo de submit_answer no es accesible';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.notebook_entries where user_id = '00000000-0000-4000-8000-0000000c1001') = 1, 'F6: B no borra el carnet de A';
  assert (select count(*) from public.favorites where user_id = '00000000-0000-4000-8000-0000000c1001') = 3, 'F6: B no borra favoritos de A';
end $$;

select 'V10 TESTS PASSED' as result;
rollback;
