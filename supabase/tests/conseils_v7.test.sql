-- =====================================================================
-- OuiOui · Test Iteración 7: estructuras, corrección flexible, emparejar, evidencias, Carnet d'erreurs,
-- repaso, misión «Aide ton ami», Défi du jour, logros de aprendizaje y aislamiento entre alumnos.
-- Usuarios temporales; Parler y Écrire se simulan como los guardan sus Edge Functions.
-- Transacción con ROLLBACK: no deja nada guardado.
--   supabase db query --linked -f supabase/tests/conseils_v7.test.sql
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-00000000c701', 'authenticated', 'authenticated', 'c7-a@ouioui.invalid', '{"username":"Alma"}', now() - interval '2 days', now()),
  ('00000000-0000-4000-8000-00000000c702', 'authenticated', 'authenticated', 'c7-b@ouioui.invalid', '{"username":"Bruno","interface_language":"en"}', now(), now());
update public.profiles set current_level = 'B1' where id = '00000000-0000-4000-8000-00000000c701';

-- Soluciones (solo el superusuario las lee; los alumnos no tienen acceso a exercises.answer)
create temp table t_ex on commit drop as
  select id, slug, type, answer, options, content, concept from public.exercises where slug ~ '^(a2c|b1c|b2c|aide-ami)-';
grant select on t_ex to authenticated;
create temp table t_ids (k text primary key, v text) on commit drop;
grant select, insert, update on t_ids to authenticated;

-- ------------------------------------------------------------------ 1. ESTRUCTURAS (motor ARE real)
do $$
declare s record; t text; bad text := ''; a jsonb;
begin
  -- Cada estructura reconoce sus ejemplos y no sus contraejemplos
  for s in select * from public.learning_structures loop
    for t in select jsonb_array_elements_text(s.examples->'match') loop
      if not (public._structure_text(t) ~ s.pattern) then bad := bad || s.key || ' «' || t || '» '; end if;
    end loop;
    for t in select jsonb_array_elements_text(s.examples->'no_match') loop
      if public._structure_text(t) ~ s.pattern then bad := bad || s.key || ' falso positivo «' || t || '» '; end if;
    end loop;
  end loop;
  assert bad = '', 'ejemplos de estructuras: ' || bad;
  assert (select count(*) from public.learning_structures where family = 'conseils') = 26, '26 estructuras de la familia conseils';

  assert exists (select 1 from public._detect_structures('Tu dois pratiquer tous les jours.') where key = 'devoir'), 'tu dois + infinitif';
  assert not exists (select 1 from public._detect_structures('Tu dois pratiquer tous les jours.') where kind = 'error'), 'sin errores';
  assert exists (select 1 from public._detect_structures('Tu dois de pratiquer.') where key = 'err_devoir_de' and concept = 'devoir_infinitif'), 'tu dois de + inf. detectado';
  assert not exists (select 1 from public._detect_structures('Tu dois de pratiquer.') where key = 'devoir'), 'un error no cuenta como estructura bien usada';
  assert exists (select 1 from public._detect_structures('Il faut boire de l''eau.') where key = 'il_faut'), 'il faut + inf.';
  assert exists (select 1 from public._detect_structures('Tu devrais te reposer.') where key = 'devrais'), 'tu devrais';
  assert exists (select 1 from public._detect_structures('Il vaut mieux partir tôt.') where key = 'il_vaut_mieux'), 'il vaut mieux';
  assert exists (select 1 from public._detect_structures('Il vaut mieux de partir.') where key = 'err_il_vaut_mieux_de'), 'il vaut mieux de ✗';
  assert exists (select 1 from public._detect_structures('À ta place, j''irais voir le médecin.') where key = 'a_ta_place'), 'à ta place + cond.';
  assert exists (select 1 from public._detect_structures('À ta place, je vais voir le médecin.') where key = 'err_a_ta_place_present'), 'à ta place + presente ✗';
  assert (select count(distinct key) from public._detect_structures(
    'Tu ferais mieux de te reposer. Je vous recommande de vérifier. Il serait préférable de partir. Si j''étais toi, j''attendrais. Pourquoi ne pas en parler ?')
    where key in ('ferais_mieux', 'recommander_de', 'serait_preferable', 'si_j_etais', 'suggestion_nuancee')) = 5, 'estructuras B2';
  assert exists (select 1 from public._detect_structures('Si je serais toi, je partirais.') where key = 'err_si_conditionnel'), 'si + condicional ✗';
  -- Falsos positivos razonables
  assert not exists (select 1 from public._detect_structures('Tu dois de l''argent à Paul. Il faut de la patience. Elle pratique le piano. Je te conseille ce livre. Pour ta santé, c''est mieux.')),
    'sin falsos positivos (deber dinero, il faut de + nombre, presente, conseiller + nombre, pour + determinante)';
  -- Sin acentos ni mayúsculas, con apóstrofo tipográfico
  assert exists (select 1 from public._detect_structures('A TA PLACE, J’IRAIS A LA PREFECTURE')), 'normalización: mayúsculas, acentos, apóstrofos';
  a := public._analyze_structures('Tu dois de pratiquer.', 'en');
  assert a->'issues'->0->>'right' = 'Tu dois pratiquer.' and a->'issues'->0->>'label' = 'devoir + de + infinitive', 'análisis localizado (EN) con la forma correcta';
end $$;

-- ------------------------------------------------------------------ 2. CORRECCIÓN FLEXIBLE
do $$
declare e public.exercises; r jsonb;
begin
  select * into e from public.exercises where slug = 'a2c-tra-01';   -- Il faut faire du sport. → devoir
  assert (public._grade_final(e, '{"text": "Tu dois faire du sport."}')->>'correct')::boolean, 'respuesta exacta';
  assert (public._grade_final(e, '{"text": "Vous devez faire du sport."}')->>'correct')::boolean, 'otra solución aceptada';
  r := public._grade_final(e, '{"text": "On doit absolument faire du sport !"}');
  assert (r->>'correct')::boolean and r->>'via' = 'flex', 'equivalente válida (flex: devoir + contenido)';
  assert (public._grade_final(e, '{"text": "  TU   DOIS FAIRE DU SPORT  "}')->>'correct')::boolean, 'mayúsculas y espacios';
  assert not (public._grade_final(e, '{"text": "Il faut faire du sport."}')->>'correct')::boolean, 'sin transformar: incorrecta';
  r := public._grade_final(e, '{"text": "Tu dois de faire du sport."}');
  assert not (r->>'correct')::boolean and r->'issues'->0->>'key' = 'err_devoir_de', 'error de estructura detectado';

  select * into e from public.exercises where slug = 'a2c-tra-06';   -- Il est important de boire de l'eau.
  assert (public._grade_final(e, '{"text": "Il est important de boire de l’eau"}')->>'correct')::boolean, 'apóstrofo tipográfico';
  select * into e from public.exercises where slug = 'b1c-tra-06';   -- À ta place, j'irais à la préfecture.
  assert (public._grade_final(e, '{"text": "A ta place, j''irais a la prefecture"}')->>'correct')::boolean, 'sin acentos';

  -- Varias soluciones válidas (respuesta libre)
  select * into e from public.exercises where slug = 'a2c-con-06';   -- Mon ami veut progresser en français.
  assert (public._grade_final(e, '{"text": "Tu dois pratiquer."}')->>'correct')::boolean, 'tu dois pratiquer';
  assert (public._grade_final(e, '{"text": "Il faut parler avec des Français."}')->>'correct')::boolean, 'il faut parler';
  assert (public._grade_final(e, '{"text": "Pratique tous les jours !"}')->>'correct')::boolean, 'imperativo';
  assert (public._grade_final(e, '{"text": "Tu devrais regarder des séries."}')->>'correct')::boolean, 'tu devrais';
  assert (public._grade_final(e, '{"text": "À ta place, je pratiquerais davantage."}')->>'correct')::boolean, 'à ta place + raíz pratiqu*';
  assert not (public._grade_final(e, '{"text": "Je mange une pomme le matin."}')->>'correct')::boolean, 'sin consejo: incorrecta';
  assert not (public._grade_final(e, '{"text": "Tu dois de pratiquer."}')->>'correct')::boolean, 'con error de estructura: incorrecta';
  -- Raíces
  assert public._has_phrase('Je pratiquerais plus', 'pratiqu*') and not public._has_phrase('Je practice', 'pratiqu*'), 'raíz*';
  assert public._has_phrase('faire du sport', 'faire du sport') and not public._has_phrase('faire du sportif', 'faire du sport'), 'frase completa';
end $$;

-- ------------------------------------------------------------------ 3–5. EMPAREJAR, EVIDENCIAS, CARNET D'ERREURS (como alumno A)
insert into public.practice_sessions (id, user_id, exercise_ids, xp_per_correct, kind, competitive)
select '00000000-0000-4000-8000-0000000c7a01', '00000000-0000-4000-8000-00000000c701',
       array(select id from t_ex where slug in ('a2c-mat-01', 'a2c-mat-02', 'a2c-mat-04', 'a2c-tra-01', 'a2c-bank-01') order by slug), 10, 'practice', true;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c701","role":"authenticated"}';
do $$
declare
  s uuid := '00000000-0000-4000-8000-0000000c7a01';
  x record; r json; v_pairs jsonb;
begin
  -- Todas las parejas bien
  select * into x from t_ex where slug = 'a2c-mat-01';
  r := public.submit_answer(s, x.id, jsonb_build_object('pairs', x.answer->'pairs'));
  assert (r->>'correct')::boolean and json_array_length(r->'pair_results') = 4, 'emparejar: todo correcto';
  assert (select bool_and((p->>'correct')::boolean) from json_array_elements(r->'pair_results') p), 'cada pareja correcta';

  -- Parcial: se intercambian las dos primeras
  select * into x from t_ex where slug = 'a2c-mat-02';
  v_pairs := jsonb_build_array(
    jsonb_build_array(x.answer->'pairs'->0->>0, x.answer->'pairs'->1->>1), jsonb_build_array(x.answer->'pairs'->1->>0, x.answer->'pairs'->0->>1),
    x.answer->'pairs'->2, x.answer->'pairs'->3);
  r := public.submit_answer(s, x.id, jsonb_build_object('pairs', v_pairs));
  assert not (r->>'correct')::boolean, 'parcial cuenta como fallo';
  assert (select count(*) from json_array_elements(r->'pair_results') p where (p->>'correct')::boolean) = 2, '2 de 4 parejas';
  assert (select p->>'expected' from json_array_elements(r->'pair_results') p where p->>'left' = x.answer->'pairs'->0->>0) = x.answer->'pairs'->0->>1,
    'se indica la pareja correcta';
  assert (r->>'heart_lost')::boolean, 'vidas: un fallo en sesión competitiva quita una vida';

  -- Todas mal: rotación
  select * into x from t_ex where slug = 'a2c-mat-04';
  v_pairs := (select jsonb_agg(jsonb_build_array(x.answer->'pairs'->i->>0, x.answer->'pairs'->((i + 1) % 4)->>1) order by i) from generate_series(0, 3) i);
  r := public.submit_answer(s, x.id, jsonb_build_object('pairs', v_pairs));
  assert (select count(*) from json_array_elements(r->'pair_results') p where (p->>'correct')::boolean) = 0, '0 de 4';

  -- Intento final: no se puede responder dos veces
  begin
    perform public.submit_answer(s, x.id, jsonb_build_object('pairs', x.answer->'pairs'));
    assert false, 'segundo intento aceptado';
  exception when raise_exception then null;
  end;

  -- Transformación correcta (con estructura) y fallo de estructura (Carnet d'erreurs)
  select * into x from t_ex where slug = 'a2c-tra-01';
  r := public.submit_answer(s, x.id, '{"text": "Tu dois faire du sport."}');
  assert (r->>'correct')::boolean and (r->'structures')::jsonb ? 'tu dois + infinitif', 'estructuras usadas en la respuesta';
  select * into x from t_ex where slug = 'a2c-bank-01';
  r := public.submit_answer(s, x.id, '{"text": "Tu dois de pratiquer tous les jours."}');
  assert not (r->>'correct')::boolean and r->'issues'->0->>'right' = 'Tu dois pratiquer.', 'feedback del error con la forma correcta';
end $$;
reset role;

do $$
declare v_mat2 bigint := (select id from t_ex where slug = 'a2c-mat-02'); e record;
begin
  -- Evidencias: proporción de parejas, competencia y concepto; sin duplicados
  select * into e from public.learning_evidence le join public.exercise_attempts a on le.ref_table = 'exercise_attempts' and le.ref_id = a.id::text
  where a.exercise_id = v_mat2;
  assert e.outcome = 0.5 and e.skill = 'reading' and e.concept = 'donner_conseils', 'emparejar parcial = 0,5 en comprensión, concepto donner_conseils';
  assert (select count(*) from public.learning_evidence le join public.exercise_attempts a on le.ref_id = a.id::text and le.ref_table = 'exercise_attempts'
          where a.session_id = '00000000-0000-4000-8000-0000000c7a01') = 7, '5 respuestas → 7 evidencias (las 2 transformaciones también son escritura)';
  assert exists (select 1 from public.learning_evidence le join public.exercise_attempts a on le.ref_id = a.id::text
                 where a.exercise_id = (select id from t_ex where slug = 'a2c-tra-01') and le.skill = 'writing' and le.weight = 0.5), 'transformación → writing 0,5';
  assert (select structures from public.learning_evidence le join public.exercise_attempts a on le.ref_id = a.id::text
          where a.exercise_id = (select id from t_ex where slug = 'a2c-tra-01') and le.skill = 'grammar') = array['devoir'], 'evidencia con la estructura usada';
  assert (select count(*) from (select ref_table, ref_id, skill, count(*) from public.learning_evidence
          where user_id = '00000000-0000-4000-8000-00000000c701' group by 1, 2, 3 having count(*) > 1) d) = 0, 'sin evidencias duplicadas';
  -- Carnet: el fallo de estructura va al concepto preciso
  assert exists (select 1 from public.user_errors where user_id = '00000000-0000-4000-8000-00000000c701' and concept = 'devoir_infinitif'
                 and sample->>'right' = 'Tu dois pratiquer.'), 'error de estructura en el Carnet (devoir_infinitif)';
end $$;

-- Escrito con un error de estructura (como lo guarda evaluate-writing): incrementa el mismo concepto
insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
values ('00000000-0000-4000-8000-0000000c7b01', '00000000-0000-4000-8000-00000000c701', (select id from public.writing_prompts where slug = 'a2-conseille-moi'),
        'A2', 'Salut Marco ! Tu dois de parler avec les gens. Il faut écouter la radio. Pratique tous les jours !', 18, 'evaluated');
insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
values ('00000000-0000-4000-8000-0000000c7b01', '00000000-0000-4000-8000-00000000c701', 70, 80, 60, 70, 70, 70, '{"errors": []}', 'test');

do $$
declare m record;
begin
  assert (select sum(count) from public.user_errors where user_id = '00000000-0000-4000-8000-00000000c701' and concept = 'devoir_infinitif') = 2,
    'el error del escrito incrementa devoir_infinitif (2)';
  assert (select structures from public.learning_evidence where ref_table = 'writing_evaluations' and ref_id = '00000000-0000-4000-8000-0000000c7b01' and skill = 'writing')
    @> array['il_faut', 'imperatif'], 'estructuras del escrito en la evidencia de escritura';
  select * into m from public._mistakes('00000000-0000-4000-8000-00000000c701') where concept = 'devoir_infinitif';
  assert m.errors = 2 and m.status = 'new', 'Carnet: agrupado por concepto, 2 errores, nuevo';
end $$;

-- Aciertos posteriores (now() no avanza en la transacción: los errores se mueven 1 hora atrás)
update public.user_errors set last_seen_at = last_seen_at - interval '1 hour', first_seen_at = first_seen_at - interval '1 hour'
where user_id = '00000000-0000-4000-8000-00000000c701';
update public.learning_evidence set occurred_at = occurred_at - interval '1 hour' where user_id = '00000000-0000-4000-8000-00000000c701';
insert into public.practice_sessions (id, user_id, exercise_ids, xp_per_correct, kind, competitive)
select '00000000-0000-4000-8000-0000000c7a02', '00000000-0000-4000-8000-00000000c701',
       array(select id from t_ex where slug in ('a2c-bank-02', 'a2c-bank-03')), 1, 'review', false;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c701","role":"authenticated"}';
do $$
declare x record;
begin
  for x in select * from t_ex where slug in ('a2c-bank-02', 'a2c-bank-03') loop
    assert (public.submit_answer('00000000-0000-4000-8000-0000000c7a02', x.id, jsonb_build_object('index', (x.answer->>'index')::int))->>'correct')::boolean, 'acierto';
  end loop;
end $$;
reset role;
do $$
declare m record;
begin
  select * into m from public._mistakes('00000000-0000-4000-8000-00000000c701') where concept = 'devoir_infinitif';
  assert m.corrects_since = 2 and m.status = 'improving', 'Carnet: los aciertos posteriores lo pasan a «mejorando»';
end $$;

-- ------------------------------------------------------------------ 6. REVIEW ENGINE
-- Dos tarjetas vencidas en un mazo del alumno (FSRS solo cuenta las de sus mazos)
with d as (
  insert into public.vocabulary_decks (owner_id, title, topic, topic_norm, level, source)
  values ('00000000-0000-4000-8000-00000000c701', 'Test', 'Test', 'test-c7', 'B1', 'ai') returning id
), c as (select id from public.vocabulary_cards order by id limit 2)
insert into public.deck_cards (deck_id, card_id, position) select d.id, c.id, row_number() over () from d, c;
insert into public.user_card_state (user_id, card_id, state, due, stability, difficulty, reps)
select '00000000-0000-4000-8000-00000000c701', id, 2, now() - interval '1 hour', 3, 5, 3 from public.vocabulary_cards order by id limit 2;
update public.user_errors set last_seen_at = now() - interval '5 minutes' where user_id = '00000000-0000-4000-8000-00000000c701' and concept = 'devoir_infinitif';
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
values ('00000000-0000-4000-8000-00000000c701', now() - interval '5 minutes', 'practice', 'grammar', 'devoir_infinitif', 0, 'test', 'c7-recent');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c701","role":"authenticated"}';
do $$
declare p json; s json;
begin
  p := public.get_review_plan();
  assert p->'sections'->0->>'kind' = 'vocabulary', 'FSRS (tarjetas vencidas) sigue primero';
  assert exists (select 1 from json_array_elements(p->'sections') x where x->>'kind' = 'mistake' and x->>'concept' = 'devoir_infinitif'),
    'el error de devoir + infinitivo reaparece en el repaso';
  s := public.start_review_session('concept', 'devoir_infinitif');
  assert json_array_length(s->'exercises') >= 3, 'sesión de repaso con el motor de siempre';
  assert exists (select 1 from json_array_elements(s->'exercises') x where x->>'type' = 'TRANSFORM_SENTENCE'), 'puede salir una transformación';
  assert (select bool_and(e.concept = 'devoir_infinitif') from t_ex e
          where e.id in (select (x->>'id')::bigint from json_array_elements(s->'exercises') x)), 'todo del concepto';
  assert (select count(*) from information_schema.tables where table_schema = 'public' and table_name ~ '(srs|review_queue|spaced)') = 0, 'un solo SRS';
end $$;
reset role;

-- ------------------------------------------------------------------ 7. MISIÓN «Aide ton ami»
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c701","role":"authenticated"}';
do $$
declare v_mid bigint := (select id from public.missions where slug = 'aide-ton-ami'); m json; s json; x record; i int; v_wrong boolean;
begin
  m := public.open_mission(v_mid);
  assert json_array_length(m->'steps') = 5 and m->>'status' = 'in_progress', '5 pasos';
  for i in 0 .. 2 loop
    s := public.start_mission_step(v_mid, i);
    v_wrong := false;
    -- En el orden del paso: sin ORDER BY, el orden físico de exercises (cambia con cada upsert de contenido) decidía qué
    -- pregunta se fallaba; si era aide-ami-4 (gramática) en vez de una escucha, fallaba el aserto de puntuaciones.
    for x in select t.* from t_ex t join json_array_elements(s->'exercises') with ordinality e(v, n) on (e.v->>'id')::bigint = t.id order by e.n loop
      if x.type = 'MATCH_PAIRS' then
        perform public.submit_answer((s->>'session_id')::uuid, x.id, jsonb_build_object('pairs', x.answer->'pairs'));
      elsif x.answer ? 'index' then
        -- Falla una pregunta del primer paso
        perform public.submit_answer((s->>'session_id')::uuid, x.id, jsonb_build_object('index',
          case when i = 0 and not v_wrong then ((x.answer->>'index')::int + 1) % jsonb_array_length(x.options) else (x.answer->>'index')::int end));
        if i = 0 then v_wrong := true; end if;
      else
        perform public.submit_answer((s->>'session_id')::uuid, x.id, jsonb_build_object('text', x.answer->>'text'));
      end if;
    end loop;
    perform public.finish_session((s->>'session_id')::uuid);
  end loop;
  m := public.open_mission(v_mid);
  assert (select count(*) from json_array_elements(m->'steps') st where st->>'status' = 'done') = 3 and m->>'status' = 'in_progress', 'progreso: 3 de 5';
end $$;
reset role;

insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, evaluation, status)
values ('00000000-0000-4000-8000-00000000c701', (select id from public.speaking_prompts where slug = 'mission-ami-oral'),
        'Tu devrais parler un peu tous les jours. À ta place, je ferais un échange linguistique.', 9,
        '{"task_achieved": true, "task_completion": 90, "grammar": 85, "vocabulary": 80, "errors": [], "strengths": [], "improved_version": "x", "task_feedback_es": "x", "tip_es": "x"}', 'evaluated');
insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
values ('00000000-0000-4000-8000-0000000c7b02', '00000000-0000-4000-8000-00000000c701', (select id from public.writing_prompts where slug = 'mission-ami-message'),
        'B1', 'Salut Malik ! Il vaut mieux de cuisiner chez toi. Tu devrais éteindre ton écran à onze heures. Je te conseille de rejoindre une association.', 25, 'evaluated');
insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
values ('00000000-0000-4000-8000-0000000c7b02', '00000000-0000-4000-8000-00000000c701', 78, 85, 70, 80, 80, 75, '{"errors": []}', 'test');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c701","role":"authenticated"}';
do $$
declare v_mid bigint := (select id from public.missions where slug = 'aide-ton-ami'); m json; r jsonb;
begin
  m := public.open_mission(v_mid);
  assert m->>'status' = 'completed', 'misión completada';
  r := (m->'results')::jsonb;
  assert (select count(*) from jsonb_array_elements(r->'structures') x where x->>'key' in ('devrais', 'a_ta_place', 'conseiller_de')) = 3, 'structures utilisées';
  -- «Il vaut mieux de cuisiner» (mal) no cuenta como estructura del escrito; sí cuenta la transformación correcta del paso 3
  assert not (select coalesce('il_vaut_mieux' = any (structures), false) from public.learning_evidence
              where ref_table = 'writing_evaluations' and ref_id = '00000000-0000-4000-8000-0000000c7b02' and skill = 'writing'),
    'una estructura mal usada no cuenta como usada';
  assert r->'to_review' @> '[{"concept": "il_vaut_mieux"}]', '«À revoir»: il vaut mieux (error de estructura del escrito)';
  assert r->'focus'->>'family' = 'conseils' and (r->'focus'->>'evidence')::int >= 3, 'foco «Dar consejos» con evidencias suficientes';
  -- Vocabulario solo tiene una evidencia de peso 1 (la del escrito): no se muestra; la escucha refleja el fallo
  assert (select array_agg(k order by k) from jsonb_object_keys(r->'skills') k) = array['grammar', 'listening', 'reading', 'speaking', 'writing'],
    'solo competencias con evidencia suficiente: ' || (r->'skills')::text;
  assert (r->'skills'->>'listening')::int < 100 and (r->'skills'->>'reading')::int = 100, 'puntuaciones desde las evidencias';
  assert (r->>'xp')::int = 45, 'XP de la misión (primera vez)';
end $$;
reset role;

-- ------------------------------------------------------------------ 8. DÉFI DU JOUR
do $$
declare c json; v_xp int; v_attempt uuid; v_b uuid := '00000000-0000-4000-8000-00000000c702';
begin
  c := public._challenge_json('00000000-0000-4000-8000-00000000c701');
  assert c->>'level' = 'B1' and not (c->>'done')::boolean, 'reto del nivel del alumno, pendiente';
  assert (public._daily_challenge('00000000-0000-4000-8000-00000000c701')).id = (c->>'prompt_id')::bigint, 'el mismo reto todo el día';
  insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, status)
  values ('00000000-0000-4000-8000-00000000c701', (c->>'prompt_id')::bigint, 'Tu devrais préparer tes réponses. Il vaut mieux arriver en avance.', 8, 'transcribed')
  returning id into v_attempt;
  assert public._complete_daily_challenge(v_b, v_attempt) = 0, 'otro alumno no puede completar el reto con esta grabación';
  v_xp := public._complete_daily_challenge('00000000-0000-4000-8000-00000000c701', v_attempt);
  assert v_xp = 15, 'XP del reto';
  assert public._complete_daily_challenge('00000000-0000-4000-8000-00000000c701', v_attempt) = 0, 'sin doble recompensa';
  assert (select sum(points) from public.point_events where user_id = '00000000-0000-4000-8000-00000000c701' and source = 'challenge') = 15, 'XP registrado una vez';
  assert (public._challenge_json('00000000-0000-4000-8000-00000000c701')->>'done')::boolean, 'reto hecho hoy';
  assert (select current_streak from public._streak('00000000-0000-4000-8000-00000000c701')) >= 1, 'cuenta para la racha';
  assert exists (select 1 from public.learning_evidence where ref_table = 'speaking_attempts' and ref_id like v_attempt::text || '#%'), 'evidencia oral (estructuras)';
end $$;

-- ------------------------------------------------------------------ 9. LOGROS DE APRENDIZAJE
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, structures, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c701', now(), 'speaking', 'speaking', 'donner_conseils', 1,
       array[(array['devoir', 'il_faut', 'imperatif', 'devrais', 'il_vaut_mieux'])[1 + i % 5]], 'test', 'c7-ach-' || i
from generate_series(1, 25) i;
do $$
declare v json; v_ids text[];
begin
  -- «À ta place…» ya se pudo conceder al terminar la misión (6 estructuras distintas); los demás, ahora
  v := public._grant_new_achievements('00000000-0000-4000-8000-00000000c701');
  v_ids := array(select x->>'id' from json_array_elements(v) x);
  assert v_ids @> array['bon_conseiller', 'conseiller_oral'], 'logros por evidencias: ' || array_to_string(v_ids, ',');
  assert exists (select 1 from public.user_achievements where user_id = '00000000-0000-4000-8000-00000000c701' and achievement_id = 'a_ta_place'),
    'À ta place… (5 estructuras distintas)';
  assert json_array_length(public._grant_new_achievements('00000000-0000-4000-8000-00000000c701')) = 0, 'se conceden una sola vez';
  assert (select count(*) from public.user_achievements where user_id = '00000000-0000-4000-8000-00000000c701'
          and achievement_id in ('bon_conseiller', 'a_ta_place', 'conseiller_oral')) = 3, 'sin duplicados';
  assert (select count(*) from public.gem_transactions where user_id = '00000000-0000-4000-8000-00000000c701' and reason = 'achievement'
          and ref in ('bon_conseiller', 'a_ta_place', 'conseiller_oral')) = 3, 'gemas por logro (como al terminar una sesión)';
  assert json_array_length(public._grant_new_achievements('00000000-0000-4000-8000-00000000c702')) = 0, 'el otro alumno no los consigue';
  assert public._achievement_progress('00000000-0000-4000-8000-00000000c702', 'family_correct', 'conseils') = 0, 'progreso aislado por alumno';
end $$;

-- ------------------------------------------------------------------ 10. RLS (alumno B frente a los datos de A)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c702","role":"authenticated"}';
do $$
declare v_a uuid := '00000000-0000-4000-8000-00000000c701'; n int;
begin
  assert (select count(*) from public.learning_evidence where user_id = v_a) = 0, 'B no ve las evidencias de A';
  assert (select count(*) from public.user_errors where user_id = v_a) = 0, 'B no ve los errores de A';
  assert (select count(*) from public.mission_progress where user_id = v_a) = 0, 'B no ve la misión de A';
  begin
    update public.mission_progress set status = 'in_progress' where user_id = v_a;
    get diagnostics n = row_count;
    assert n = 0, 'B no modifica la misión de A';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_achievements (user_id, achievement_id) values (v_a, 'first_steps');
    assert false, 'B concede un logro a A';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._complete_daily_challenge(v_a, gen_random_uuid());
    assert false, 'B llama al cierre del reto';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._grant_new_achievements(v_a);
    assert false, 'B concede logros';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.learning_structures limit 1;
    assert false, 'B lee los patrones de corrección';
  exception when insufficient_privilege then null;
  end;
  assert (public.get_daily_challenge()->>'done')::boolean = false, 'el reto de B es suyo (pendiente)';
  assert (select relrowsecurity from pg_class where oid = 'public.learning_structures'::regclass), 'RLS activa en learning_structures';
end $$;
reset role;

-- ------------------------------------------------------------------ 11. CONTENIDO Y RUTA
do $$
declare ru record;
begin
  select u.position, s.slug as section, (select count(*) from public.lesson_nodes n where n.unit_id = u.id) as nodes into ru
  from public.course_units u join public.course_sections s on s.id = u.section_id where u.slug = 'a2-conseils';
  assert ru.section = 'a2-s1' and ru.position = 5 and ru.nodes = 8, 'A2 Donner des conseils: final de la sección 1, 8 nodos';
  select u.position, s.slug as section, (select count(*) from public.lesson_nodes n where n.unit_id = u.id) as nodes into ru
  from public.course_units u join public.course_sections s on s.id = u.section_id where u.slug = 'b1-u4';
  assert ru.section = 'b1-s1' and ru.position = 4 and ru.nodes = 7, 'B1 Vivre à l''étranger: hueco b1-u4, 7 nodos';
  assert not exists (select 1 from public.exercises where slug like 'b2c-%' and node_id is not null), 'B2: solo banco (fuera de la ruta)';
  assert (select count(*) from public.speaking_prompts where category = 'defi') = 8, '8 Défis';
  assert (select count(*) from public.speaking_prompts where category = 'defi' and listed) = 0, 'los retos no salen en las listas';
  assert (select count(*) from public.exercises where slug ~ '^(a2c|b1c|b2c|aide-ami)-') = 101, '101 ejercicios';
  assert (select count(*) from public.exercises where slug ~ '^(a2c|b1c|b2c)-bank-' and node_id is null) = 35, '35 de banco';
end $$;

select 'CONSEILS V7 TESTS PASSED' as result;
rollback;
