-- =====================================================================
-- OuiOui · Test Iteración 9 (diagnóstico, plan semanal, escucha, dictado y refuerzo):
--   1–3   test de nivel: alumno A2, alumno B1, datos insuficientes; aplicar solo cambia el nivel
--   4–6   plan semanal: prioriza errores activos, incluye FSRS pendiente, estable; dominar → completado + siguiente
--   7–9   dictado: normaliza puntuación / mayúsculas / apóstrofos, detecta errores reales y deja evidencias
--   10    escucha: la pista pondera, volver a escuchar no penaliza
--   11–13 replay: mismo concepto, otro ejercicio, ventana de 20 h, nunca en la ruta, máx. 2
--   14–16 «Corregir mis errores»: conceptos de esa corrección, mejora el estado, Parler sin fonética inventada
--   17    vocabulario desde los errores: umbral, aceptar crea tarjetas en un mazo (FSRS), descartar
--   18    hace 30 días: datos insuficientes sin inventar cifras
--   19    Écrire: objetivo obligatorio bloquea fuera de rango; orientativo no
--   20    RLS con dos alumnos (plan, sesiones, diagnóstico, dictado, correcciones, descartes)
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-00000000c901', 'authenticated', 'authenticated', 'c9-a@ouioui.invalid', '{"username":"Amélie"}', now() - interval '60 days', now()),
  ('00000000-0000-4000-8000-00000000c902', 'authenticated', 'authenticated', 'c9-b@ouioui.invalid', '{"username":"Benoît","interface_language":"en"}', now(), now()),
  ('00000000-0000-4000-8000-00000000c903', 'authenticated', 'authenticated', 'c9-d1@ouioui.invalid', '{"username":"Diane"}', now(), now()),
  ('00000000-0000-4000-8000-00000000c904', 'authenticated', 'authenticated', 'c9-d2@ouioui.invalid', '{"username":"Dorian"}', now(), now()),
  ('00000000-0000-4000-8000-00000000c905', 'authenticated', 'authenticated', 'c9-d3@ouioui.invalid', '{"username":"Denise"}', now(), now());
update public.profiles set current_level = 'B1' where id = '00000000-0000-4000-8000-00000000c901';
update public.profiles set current_level = 'B2' where id in ('00000000-0000-4000-8000-00000000c903', '00000000-0000-4000-8000-00000000c904');

create temp table t_ex on commit drop as
  select id, slug, type, level, skill, concept, context, answer, options, template_signature from public.exercises;
grant select on t_ex to authenticated;
create temp table t_out (k text primary key, v jsonb) on commit drop;
grant select, insert, update on t_out to authenticated;

-- Respuesta correcta o incorrecta a partir de la solución guardada
create function pg_temp.ans(p_answer jsonb, p_opts jsonb, p_ok boolean) returns jsonb language sql immutable as $$
  select case
    when p_answer ? 'index' then jsonb_build_object('index', case when p_ok then (p_answer->>'index')::int
                                                              else ((p_answer->>'index')::int + 1) % greatest(jsonb_array_length(p_opts), 2) end)
    when p_answer ? 'pairs' then case when p_ok then jsonb_build_object('pairs', p_answer->'pairs')
                                      else jsonb_build_object('pairs', '[["zzz","qqq"]]'::jsonb) end
    else jsonb_build_object('text', case when p_ok then p_answer->>'text' else 'zzz qqq' end)
  end $$;

-- ------------------------------------------------------------------ 7–8 · dictado (comparación palabra a palabra)
do $$
declare d jsonb;
begin
  -- TEST 7: puntuación, mayúsculas y apóstrofo tipográfico no cuentan
  d := public._dictation_diff('Il faut que je finisse ce travail avant demain.', 'il faut que je finisse ce travail avant demain');
  assert (d->>'accuracy')::numeric = 1 and (d->>'wrong')::int = 0, '7: sin errores reales → 100 %: ' || d::text;
  d := public._dictation_diff('Bien qu’il soit tard, nous continuons.', 'bien qu''il soit tard nous continuons');
  assert (d->>'accuracy')::numeric = 1, '7: apóstrofo recto = tipográfico: ' || d::text;
  -- TEST 8: «fini» por «finisse» es un error real (otra forma), no un despiste de letras
  d := public._dictation_diff('Il faut que je finisse ce travail avant demain.', 'Il faut que je fini ce travail avant demain.');
  assert (d->>'wrong')::int = 1 and (d->>'correct_words')::int = 8, '8: fini ≠ finisse: ' || d::text;
  assert exists (select 1 from jsonb_array_elements(d->'tokens') x where x->>'op' = 'wrong' and x->>'expected' = 'finisse' and x->>'given' = 'fini'),
    '8: el token fallado es finisse/fini';
  d := public._dictation_diff('Mon frère est à la gare.', 'Mon frere est a la gare.');
  assert (d->>'accent')::int = 2 and (d->>'wrong')::int = 0, '8: frere / a = acentos: ' || d::text;
  d := public._dictation_diff('Nous habitons à Paris depuis trois ans.', 'Nous habitons à Paris trois ans.');
  assert (d->>'missing')::int = 1, '8: palabra que falta: ' || d::text;
end $$;

-- ------------------------------------------------------------------ 1–3 · test de nivel
-- D1 = alumno A2 (todo A2, 3/10 de B1, 1/10 de B2) · D2 = alumno B1 (falla un A2 de gramática, 8/10 B1, 3/10 B2)
do $$
declare
  u uuid; s json; x json; e record; k int; ok boolean; v_res json; v_pts int; v_sid uuid;
begin
  foreach u in array array['00000000-0000-4000-8000-00000000c903', '00000000-0000-4000-8000-00000000c904']::uuid[] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    v_pts := (select total_points from public.profiles where id = u);
    set local role authenticated;
    s := public.start_diagnostic();
    assert (s->>'kind') = 'diagnostic' and (s->>'xp_per_correct')::int = 0, '1: sesión de diagnóstico sin XP';
    assert json_array_length(s->'exercises') = 30, '1: 30 ítems';
    -- reanudar: la misma sesión
    assert (public.start_diagnostic()->>'session_id') = (s->>'session_id'), '1: se reanuda la misma sesión';
    k := 0;
    for x in select * from json_array_elements(s->'exercises') loop
      select * into e from t_ex where id = (x->>'id')::bigint;
      k := k + 1;
      ok := case
        when u = '00000000-0000-4000-8000-00000000c903' then
          e.level = 'A2' or (e.level = 'B1' and right(e.slug, 2) in ('g1', 'g2', 'v1')) or (e.level = 'B2' and right(e.slug, 2) = 'v1')
        else
          (e.level = 'A2' and e.slug <> 'diag-a2-g1') or (e.level = 'B1' and right(e.slug, 2) not in ('r2', 'l2'))
          or (e.level = 'B2' and right(e.slug, 2) in ('g1', 'v1', 'r1')) end;
      perform public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, ok));
    end loop;
    perform public.finish_session((s->>'session_id')::uuid);
    v_res := public.get_diagnostic_result((s->>'session_id')::uuid);
    reset role;
    assert (v_res->>'finished')::boolean and (v_res->>'sufficient')::boolean, '1: test terminado y suficiente: ' || v_res::text;
    assert (select total_points from public.profiles where id = u) = v_pts, '1: el test no da XP';
    if u = '00000000-0000-4000-8000-00000000c903' then
      -- TEST 1: alumno A2
      assert v_res->'level'->>'code' = 'A2', '1: nivel A2: ' || (v_res->'level')::text;
      assert v_res->'recommendation'->>'start_level' = 'A2', '1: empezar en A2';
      assert json_array_length(v_res->'recommendation'->'review') = 0, '1: nada que repasar por debajo de A2';
      assert (select count(*) from json_array_elements(v_res->'skills')) = 4, '1: 4 competencias medidas';
      assert v_res->'not_measured' ->> 0 = 'writing', '1: expresión escrita no medida';
      insert into t_out values ('d1', to_jsonb(v_res));
    else
      -- TEST 2: alumno B1, con el auxiliar de A2 como punto a repasar
      assert v_res->'level'->>'code' = 'B1', '2: nivel B1: ' || (v_res->'level')::text;
      assert v_res->'recommendation'->>'start_level' = 'B1', '2: empezar en B1';
      assert exists (select 1 from json_array_elements(v_res->'recommendation'->'review') r where r->>'concept' = 'pc_auxiliaire'),
        '2: repasar pc_auxiliaire (fallado en A2): ' || (v_res->'recommendation')::text;
      -- Aplicar: SOLO cambia el nivel (B2 → B1); XP, nodos y progreso intactos
      v_pts := (select total_points from public.profiles where id = u);
      k := (select count(*) from public.user_node_progress where user_id = u);
      v_sid := (s->>'session_id')::uuid;
      set local role authenticated;
      assert (public.apply_diagnostic_level(v_sid)->>'current_level') = 'B1', '2: aplicar devuelve B1';
      reset role;
      assert (select current_level from public.profiles where id = u) = 'B1', '2: nivel actualizado';
      assert (select total_points from public.profiles where id = u) = v_pts, '2: XP intacta';
      assert (select count(*) from public.user_node_progress where user_id = u) = k, '2: progreso de nodos intacto';
    end if;
  end loop;
end $$;

-- TEST 3: datos insuficientes (10 respuestas): sin nivel ni recomendación, y no se puede aplicar
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c905","role":"authenticated"}';
do $$
declare s json; x json; e record; k int := 0; v_res json;
begin
  s := public.start_diagnostic();
  for x in select * from json_array_elements(s->'exercises') loop
    exit when k >= 10;
    select * into e from t_ex where id = (x->>'id')::bigint;
    perform public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, true));
    k := k + 1;
  end loop;
  v_res := public.get_diagnostic_result((s->>'session_id')::uuid);
  assert not (v_res->>'sufficient')::boolean, '3: 10 respuestas no bastan';
  assert json_typeof(v_res->'level') = 'null' and json_typeof(v_res->'recommendation') = 'null', '3: sin nivel inventado';
  assert (v_res->>'answered')::int = 10, '3: 10 respondidas';
  begin
    perform public.apply_diagnostic_level((s->>'session_id')::uuid);
    assert false, '3: no se aplica un test sin terminar';
  exception when raise_exception then null;
  end;
  assert public.get_diagnostic_result() is null, '3: sin test terminado no hay «último resultado»';
end $$;
reset role;

-- ------------------------------------------------------------------ 4–5 · plan semanal (datos reales)
-- A: errores activos de subjuntivo (5) y de auxiliar (3); 3 tarjetas FSRS vencidas en un mazo suyo
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c901'::uuid, now() - interval '3 days' + make_interval(mins => i), 'practice', 'grammar', 'subjonctif', 0, 'test', 'c9-sub-' || i
from generate_series(1, 5) i
union all
select '00000000-0000-4000-8000-00000000c901', now() - interval '3 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_auxiliaire', 0, 'test', 'c9-aux-' || i
from generate_series(1, 3) i;
insert into public.vocabulary_decks (owner_id, title, topic, topic_norm, level, source)
values ('00000000-0000-4000-8000-00000000c901', 'Test c9', 'Test', 'test', 'B1', 'mistakes');
insert into public.deck_cards (deck_id, card_id, position)
select (select id from public.vocabulary_decks where owner_id = '00000000-0000-4000-8000-00000000c901'), c.id, row_number() over (order by c.id)
from (select id from public.vocabulary_cards where id not in (32, 38) order by id limit 3) c;
insert into public.user_card_state (user_id, card_id, state, due, stability, difficulty, reps)
select '00000000-0000-4000-8000-00000000c901', dc.card_id, 2, now() - interval '1 hour', 3, 5, 3
from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where d.owner_id = '00000000-0000-4000-8000-00000000c901';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare p json; p2 json;
begin
  p := public.get_weekly_plan(0);
  -- TEST 4: el primer objetivo es el concepto con más prioridad (errores activos), luego el siguiente
  assert p->'items'->0->>'kind' = 'concept' and p->'items'->0->>'key' = 'subjonctif', '4: primero subjuntivo: ' || (p->'items')::text;
  assert p->'items'->1->>'key' = 'pc_auxiliaire', '4: después pc_auxiliaire';
  assert (p->'items'->0->>'target')::int = 3, '4: prioridad alta → 3 sesiones';
  assert (select count(*) from json_array_elements(p->'items') x where x->>'status' = 'pending') = json_array_length(p->'items'), '4: todo pendiente al empezar';
  -- TEST 5: FSRS pendiente → objetivo de vocabulario con las tarjetas que vencen esta semana
  assert exists (select 1 from json_array_elements(p->'items') x where x->>'kind' = 'vocabulary' and (x->>'target')::int = 3),
    '5: vocabulario con 3 repasos: ' || (p->'items')::text;
  assert exists (select 1 from json_array_elements(p->'items') x where x->>'kind' = 'speaking')
     and exists (select 1 from json_array_elements(p->'items') x where x->>'kind' = 'writing'), '5: Parler y Écrire';
  assert (p->>'minutes_left')::int > 0, '5: minutos pendientes';
  -- Estable: pedirlo otra vez no cambia los objetivos
  p2 := public.get_weekly_plan(0);
  assert (p2->'items')::text = (p->'items')::text, '5: el plan es estable';
  -- La semana pasada no se crea al consultarla
  assert not (public.get_weekly_plan(1)->>'exists')::boolean, '5: semana anterior sin plan';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.weekly_plans where user_id = '00000000-0000-4000-8000-00000000c901') = 1, '5: una fila por semana';
end $$;

-- ------------------------------------------------------------------ 11–13 · replay inteligente
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare s json; fb json; e record; x json; v_ids bigint[]; v_first bigint[]; k int := 0; v_rep int := 0;
begin
  s := public.start_review_session('concept', 'subjonctif');
  select array_agg((j->>'id')::bigint) into v_first from json_array_elements(s->'exercises') j;
  -- TEST 11: tras un fallo, otro ejercicio del MISMO concepto (otra frase), al final de la sesión
  for x in select * from json_array_elements(s->'exercises') loop
    select * into e from t_ex where id = (x->>'id')::bigint;
    fb := public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, false));
    assert not (fb->>'correct')::boolean, '11: respuesta incorrecta a propósito';
    assert fb->'concept'->>'key' = 'subjonctif' and json_typeof(fb->'concept'->'topic_id') = 'number', '11: «À revoir» con su regla';
    k := k + 1;
    if json_typeof(fb->'replay') = 'object' then
      v_rep := v_rep + 1;
      assert (select concept from t_ex where id = (fb->'replay'->>'id')::bigint) = 'subjonctif', '11: replay del mismo concepto';
      assert not ((fb->'replay'->>'id')::bigint = any (v_first)), '11: replay = ejercicio nuevo en la sesión';
      assert coalesce((select template_signature from t_ex where id = (fb->'replay'->>'id')::bigint), 'r')
             is distinct from coalesce(e.template_signature, 'e'), '11: otra frase (otra firma)';
    end if;
    exit when k >= 3;
  end loop;
  -- TEST 13 (máx.): como mucho 2 replays por sesión
  assert v_rep = 2, '11/13: 2 replays tras 3 fallos (máx. 2): ' || v_rep;
  select exercise_ids into v_ids from public.practice_sessions where id = (s->>'session_id')::uuid;
  assert cardinality(v_ids) = cardinality(v_first) + 2, '11: los replays se añaden al final';
  -- Estricto: la sesión de subjuntivo (con replays) solo tiene subjuntivo
  assert not exists (select 1 from unnest(v_ids) i join t_ex t on t.id = i where t.concept is distinct from 'subjonctif'), '11: todo subjuntivo';
  insert into t_out values ('replay_session', to_jsonb(s->>'session_id'));
end $$;
-- Los replays son opcionales: se puede cerrar la sesión sin responderlos (app antigua o alumno que termina antes)
do $$
declare v_sid uuid := (select (v #>> '{}')::uuid from t_out where k = 'replay_session'); v_ids bigint[]; x bigint; e record; r json; v_orig int;
begin
  select exercise_ids, cardinality(exercise_ids) - replay_count into v_ids, v_orig from public.practice_sessions where id = v_sid;
  foreach x in array v_ids[1:v_orig] loop
    if not exists (select 1 from public.exercise_attempts where session_id = v_sid and exercise_id = x) then
      select * into e from t_ex where id = x;
      perform public.submit_answer(v_sid, x, pg_temp.ans(e.answer, e.options, true));
    end if;
  end loop;
  r := public.finish_session(v_sid);
  assert (r->>'total')::int = v_orig, '11: los replays sin responder no cuentan: ' || r::text;
  assert (select cardinality(exercise_ids) = v_orig and replay_count = 0 from public.practice_sessions where id = v_sid), '11: replays sin responder fuera';
end $$;
reset role;

-- TEST 12: ventana de 20 h — si todo el pool del concepto se vio hace poco, no hay replay; uno visto hace 2 días sí
do $$
declare v_s public.practice_sessions; v_e public.exercises; v_pick bigint; v_old bigint;
begin
  select * into v_s from public.practice_sessions where id = (select (v #>> '{}')::uuid from t_out where k = 'replay_session');
  select * into v_e from public.exercises where id = v_s.exercise_ids[1];
  insert into public.user_exercise_stats (user_id, exercise_id, times_seen, last_seen_at)
  select v_s.user_id, p.id, 1, now() - interval '1 hour' from public._practice_pool(v_s.user_id) p where p.concept = 'subjonctif'
  on conflict (user_id, exercise_id) do update set last_seen_at = now() - interval '1 hour';
  assert public._replay_pick(v_s.user_id, v_s, v_e) is null, '12: todo visto hace < 20 h → sin replay';
  select p.id into v_old from public._practice_pool(v_s.user_id) p join public.exercises e on e.id = p.id
  where p.concept = 'subjonctif' and not (p.id = any (v_s.exercise_ids))
    and coalesce(e.template_signature, e.id::text) <> coalesce(v_e.template_signature, v_e.id::text) limit 1;
  update public.user_exercise_stats set last_seen_at = now() - interval '2 days' where user_id = v_s.user_id and exercise_id = v_old;
  v_pick := public._replay_pick(v_s.user_id, v_s, v_e);
  assert v_pick = v_old, '12: el único fuera de la ventana: ' || coalesce(v_pick::text, 'null') || ' vs ' || v_old;
  -- Sesión de la ruta para el test 13
  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive)
  values (v_s.user_id, array[v_s.exercise_ids[2]], 10, 'path', false);
end $$;
update public.user_exercise_stats set last_seen_at = now() - interval '3 days' where user_id = '00000000-0000-4000-8000-00000000c901';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare v_sid uuid; e record; fb json;
begin
  select id into v_sid from public.practice_sessions where kind = 'path' and finished_at is null order by started_at desc limit 1;
  select t.* into e from t_ex t where t.id = (select exercise_ids[1] from public.practice_sessions where id = v_sid);
  fb := public.submit_answer(v_sid, e.id, pg_temp.ans(e.answer, e.options, false));
  -- TEST 13: en la ruta no hay replay (no cambia la regla de aprobado ni las vidas)
  assert json_typeof(fb->'replay') = 'null', '13: sin replay en la ruta';
  assert (select cardinality(exercise_ids) from public.practice_sessions where id = v_sid) = 1, '13: la sesión de la ruta no crece';
end $$;
reset role;

-- ------------------------------------------------------------------ 9–10 · dictado y escucha: evidencias
do $$
declare v_s uuid;
begin
  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive)
  values ('00000000-0000-4000-8000-00000000c901',
          array(select id from t_ex where slug in ('tr-sub-dic-01', 'tr-sub-dic-02', 'tr-sub-dic-03', 'diag-a2-l1', 'diag-a2-l2', 'diag-b1-l1') order by slug),
          1, 'practice', false) returning id into v_s;
  insert into t_out values ('dic_session', to_jsonb(v_s));
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare v_s uuid := (select (v #>> '{}')::uuid from t_out where k = 'dic_session'); fb json; e record;
begin
  -- TEST 9: «fini» por «finisse» → fallo con su diff palabra a palabra
  select * into e from t_ex where slug = 'tr-sub-dic-01';
  fb := public.submit_answer(v_s, e.id, '{"text": "Il faut que je fini ce travail avant demain"}');
  assert not (fb->>'correct')::boolean, '9: fini ≠ finisse';
  assert (fb->'dictation'->>'wrong')::int = 1 and (fb->'dictation'->>'total_words')::int = 9, '9: diff en el feedback: ' || (fb->'dictation')::text;
  -- Puntuación y mayúsculas no cuentan: correcto
  select * into e from t_ex where slug = 'tr-sub-dic-03';
  fb := public.submit_answer(v_s, e.id, '{"text": "je veux que tu viennes avec nous samedi"}');
  assert (fb->>'correct')::boolean, '9: sin puntuación ni mayúscula sigue siendo correcto: ' || fb::text;
  -- Acento olvidado en un dictado: fallo (estricto) + Orthographe
  select * into e from t_ex where slug = 'tr-sub-dic-02';
  fb := public.submit_answer(v_s, e.id, '{"text": "Bien qu''il soit tard, nous continuons a travailler."}');
  assert not (fb->>'correct')::boolean and (fb->'dictation'->>'accent')::int = 1, '9: acento → fallo con aviso: ' || fb::text;
  -- TEST 10: escucha — sin ayuda 1; con huecos 0,85; con transcripción 0,6; volver a escuchar no penaliza
  select * into e from t_ex where slug = 'diag-a2-l1';
  perform public.submit_answer(v_s, e.id, jsonb_build_object('index', (e.answer->>'index')::int, 'replays', 4));
  select * into e from t_ex where slug = 'diag-a2-l2';
  perform public.submit_answer(v_s, e.id, jsonb_build_object('index', (e.answer->>'index')::int, 'hint', 'gap'));
  select * into e from t_ex where slug = 'diag-b1-l1';
  perform public.submit_answer(v_s, e.id, jsonb_build_object('index', (e.answer->>'index')::int, 'hint', 'transcript', 'replays', 2));
end $$;
reset role;
create temp table t_ev on commit drop as
  select a.exercise_id, x.slug, le.skill, le.concept, le.outcome::numeric as outcome, a.answer
  from public.learning_evidence le
  join public.exercise_attempts a on a.id::text = le.ref_id and le.ref_table = 'exercise_attempts'
  join t_ex x on x.id = a.exercise_id
  where a.session_id = (select (v #>> '{}')::uuid from t_out where k = 'dic_session');
do $$
begin
  assert (select outcome from t_ev where slug = 'tr-sub-dic-01' and concept = 'subjonctif') between 0.7 and 0.79,
    '9: dictado fallado = proporción de palabras (≤ 0,79): ' || (select outcome from t_ev where slug = 'tr-sub-dic-01' and concept = 'subjonctif');
  assert (select skill from t_ev where slug = 'tr-sub-dic-01' and concept = 'subjonctif') = 'listening', '9: el dictado alimenta la comprensión oral';
  assert exists (select 1 from t_ev where slug = 'tr-sub-dic-02' and concept = 'orthographe' and outcome = 0), '9: el acento olvidado es evidencia de Orthographe';
  assert exists (select 1 from t_ev where slug = 'tr-sub-dic-03' and concept = 'orthographe' and outcome = 1), '9: dictado limpio suma en Orthographe';
  assert exists (select 1 from public.user_errors where user_id = '00000000-0000-4000-8000-00000000c901' and concept = 'orthographe'),
    '9: Orthographe entra en el Carnet d''erreurs';
  assert (select outcome from t_ev where slug = 'diag-a2-l1' and skill = 'listening') = 1, '10: volver a escuchar no penaliza';
  assert (select outcome from t_ev where slug = 'diag-a2-l2' and skill = 'listening') = 0.85, '10: pista con huecos 0,85';
  assert (select outcome from t_ev where slug = 'diag-b1-l1' and skill = 'listening') = 0.6, '10: transcripción 0,6';
  assert (select (answer->>'replays')::int from t_ev where slug = 'diag-a2-l1' limit 1) = 4, '10: las escuchas quedan registradas';
end $$;

-- ------------------------------------------------------------------ 14–16 · «Corregir mis errores»
-- Corrección de Écrire con un error de subjuntivo (y expression_orale, que no se practica con ejercicios)
insert into public.writing_submissions (id, user_id, prompt_id, level, text, word_count, status)
values ('00000000-0000-4000-8000-0000000c9b01', '00000000-0000-4000-8000-00000000c901', (select id from public.writing_prompts where slug = 'a2-conseille-moi'),
        'B1', 'Il faut que tu viens demain. Je pense que c''est bien.', 11, 'evaluated');
insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary, coherence, orthography, result, model)
values ('00000000-0000-4000-8000-0000000c9b01', '00000000-0000-4000-8000-00000000c901', 60, 70, 50, 60, 60, 60,
        '{"errors": [{"concept": "subjonctif", "original": "que tu viens", "correction": "que tu viennes", "explanation_es": "Il faut que + subjuntivo", "error_type": "conjugation"},
                     {"concept": "expression_orale", "original": "x", "correction": "y", "explanation_es": "z", "error_type": "other"}]}', 'test');
-- Grabación de Parler: la evaluación no tiene errores de gramática (la pronunciación no se mide)
insert into public.speaking_attempts (id, user_id, prompt_id, transcript, duration_s, evaluation, status)
values ('00000000-0000-4000-8000-0000000c9a01', '00000000-0000-4000-8000-00000000c901', (select id from public.speaking_prompts where slug = 'mission-ami-oral'),
        'Tu devrais parler un peu tous les jours.', 6,
        '{"task_achieved": true, "task_completion": 90, "grammar": 85, "vocabulary": 80, "errors": [{"concept": "expression_orale", "original": "a", "correction": "b", "explanation_es": "c", "error_type": "other"}], "strengths": [], "improved_version": "x", "task_feedback_es": "x", "tip_es": "x"}',
        'evaluated');
insert into t_out select 'sub_before', to_jsonb(s) from public._concept_state('00000000-0000-4000-8000-00000000c901', 'subjonctif') s;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare pv json; s json; x json; e record; sm json;
begin
  -- TEST 14: solo los conceptos de ESA corrección que se pueden practicar
  pv := public.get_corrective_preview('writing', '00000000-0000-4000-8000-0000000c9b01');
  assert (pv->>'available')::boolean, '14: hay ejercicios para corregir: ' || pv::text;
  assert exists (select 1 from json_array_elements(pv->'concepts') c where c->>'concept' = 'subjonctif' and (c->>'practicable')::boolean), '14: subjuntivo';
  assert not exists (select 1 from json_array_elements(pv->'concepts') c where c->>'concept' = 'expression_orale'), '14: sin expression_orale';
  s := public.start_corrective_session('writing', '00000000-0000-4000-8000-0000000c9b01');
  assert json_array_length(s->'exercises') between 2 and 5, '14: 2–5 ejercicios';
  assert not exists (select 1 from json_array_elements(s->'exercises') j join t_ex t on t.id = (j->>'id')::bigint where t.concept is distinct from 'subjonctif'),
    '14: solo subjuntivo';
  assert (select focus from public.practice_sessions where id = (s->>'session_id')::uuid) like 'corrective:writing:%', '14: foco corrective';
  -- TEST 15: acertar la mini sesión mejora el estado del concepto (motor y evidencias de siempre)
  for x in select * from json_array_elements(s->'exercises') loop
    select * into e from t_ex where id = (x->>'id')::bigint;
    assert (public.submit_answer((s->>'session_id')::uuid, e.id, pg_temp.ans(e.answer, e.options, true))->>'correct')::boolean,
      '15: respuesta correcta a ' || e.slug;
  end loop;
  perform public.finish_session((s->>'session_id')::uuid);
  sm := public.get_session_summary((s->>'session_id')::uuid);
  assert (sm->>'total')::int = json_array_length(s->'exercises') and (sm->>'incorrect')::int = 0, '15: resumen con datos reales: ' || sm::text;
  assert exists (select 1 from json_array_elements(sm->'improved') c where c->>'concept' = 'subjonctif'), '15: «Has mejorado» subjuntivo: ' || sm::text;
  assert json_array_length(sm->'to_review') = 0, '15: nada «À revoir»';
  -- TEST 16: Parler — sin errores de gramática no hay corrección (no se inventan errores de pronunciación)
  pv := public.get_corrective_preview('speaking', '00000000-0000-4000-8000-0000000c9a01');
  assert json_array_length(pv->'concepts') = 0 and not (pv->>'available')::boolean, '16: Parler sin conceptos inventados: ' || pv::text;
  begin
    perform public.start_corrective_session('speaking', '00000000-0000-4000-8000-0000000c9a01');
    assert false, '16: no hay sesión correctiva sin errores';
  exception when raise_exception then
    assert sqlerrm = 'NO_CORRECTIVE', '16: NO_CORRECTIVE: ' || sqlerrm;
  end;
end $$;
reset role;
do $$
declare v_before jsonb := (select v from t_out where k = 'sub_before'); r record;
begin
  select * into r from public._concept_state('00000000-0000-4000-8000-00000000c901', 'subjonctif');
  assert r.active_load < (v_before->>'active_load')::numeric, '15: baja la carga de errores activos: ' || r.active_load || ' < ' || (v_before->>'active_load');
  assert r.status in ('improving', 'mastered'), '15: estado mejorando: ' || r.status;
  assert r.total_incorrect >= (v_before->>'total_incorrect')::int, '15: el histórico no se borra';
end $$;

-- ------------------------------------------------------------------ 6 · plan: dominar un concepto lo completa y entra el siguiente
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-00000000c906', 'authenticated', 'authenticated', 'c9-p@ouioui.invalid', '{"username":"Pauline"}', now() - interval '30 days', now());
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c906'::uuid, now() - interval '5 days' + make_interval(mins => i), 'practice', 'grammar', 'pc_auxiliaire', 0, 'test', 'c9p-ko-' || i
from generate_series(1, 5) i;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c906","role":"authenticated"}';
do $$
declare p json;
begin
  p := public.get_weekly_plan(0);
  assert (select count(*) from json_array_elements(p->'items') x where x->>'kind' = 'concept') = 1
     and p->'items'->0->>'key' = 'pc_auxiliaire', '6: un concepto en el plan: ' || (p->'items')::text;
end $$;
reset role;
-- Nuevo error en otro concepto: el plan de la semana no cambia mientras el objetivo siga pendiente
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c906'::uuid, now() - interval '4 days 12 hours' + make_interval(mins => i), 'practice', 'grammar', 'pc_participe', 0, 'test', 'c9p-pp-' || i
from generate_series(1, 3) i;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c906","role":"authenticated"}';
do $$
begin
  assert (select count(*) from json_array_elements(public.get_weekly_plan(0)->'items') x where x->>'kind' = 'concept') = 1,
    '6: un error nuevo no reescribe el plan';
end $$;
reset role;
insert into t_out select 'aux_before', to_jsonb(s) from public._concept_state('00000000-0000-4000-8000-00000000c906', 'pc_auxiliaire') s;
-- Aciertos en dos días distintos después de los fallos → dominado
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, ref_table, ref_id)
select '00000000-0000-4000-8000-00000000c906'::uuid, now() - make_interval(days => d) + make_interval(mins => i), 'practice', 'grammar', 'pc_auxiliaire', 1, 'test', 'c9p-ok-' || d || '-' || i
from generate_series(2, 3) d, generate_series(1, 6) i;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c906","role":"authenticated"}';
do $$
declare p json; it json;
begin
  p := public.get_weekly_plan(0);
  select x into it from json_array_elements(p->'items') x where x->>'key' = 'pc_auxiliaire';
  assert (it->>'mastered')::boolean and it->>'status' = 'completed', '6: dominado → completado: ' || it::text;
  -- Ajuste parcial: entra la siguiente debilidad (marcada como añadida)
  assert exists (select 1 from json_array_elements(p->'items') x where x->>'key' = 'pc_participe' and (x->>'added')::boolean),
    '6: entra pc_participe: ' || (p->'items')::text;
end $$;
reset role;
do $$
declare v_before jsonb := (select v from t_out where k = 'aux_before'); r record;
begin
  select * into r from public._concept_state('00000000-0000-4000-8000-00000000c906', 'pc_auxiliaire');
  assert r.status = 'mastered' and r.priority < (v_before->>'priority')::numeric, '6: dominar baja la prioridad: ' || r.priority;
end $$;

-- ------------------------------------------------------------------ 17 · vocabulario desde los errores
-- Un fallo no basta; dos respuestas falladas distintas sí. Solo con confirmación entra en FSRS.
do $$
declare v_s uuid; i int; v_ex bigint;
begin
  for i in 1 .. 2 loop
    foreach v_ex in array array[(select id from t_ex where slug = 'a2-u1-n1-e2'), (select id from t_ex where slug = 'a2-u2-n1-e3')] loop
      insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive)
      values ('00000000-0000-4000-8000-00000000c901', array[v_ex], 1, 'practice', false) returning id into v_s;
      insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
      values (v_s, '00000000-0000-4000-8000-00000000c901', v_ex,
              jsonb_build_object('index', ((select (answer->>'index')::int from t_ex where id = v_ex) + 1) % 3), false);
    end loop;
    if i = 1 then
      assert not exists (select 1 from public._vocab_trouble('00000000-0000-4000-8000-00000000c901') where card_id in (32, 38)), '17: un solo fallo no sugiere';
    end if;
  end loop;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare v json; r json; v_new int;
begin
  v := public.get_vocab_suggestions();
  assert exists (select 1 from json_array_elements(v) x where (x->>'card_id')::int = 32 and (x->>'fails')::int = 2), '17: le quartier sugerida: ' || v::text;
  assert exists (select 1 from json_array_elements(v) x where (x->>'card_id')::int = 38), '17: célibataire sugerida';
  v_new := (public.get_review_counts()->>'new_available')::int;
  -- Aceptar solo añade lo sugerido (999999 no estaba sugerida)
  r := public.accept_vocab_suggestions(array[32, 999999]::bigint[]);
  assert (r->>'added')::int = 1, '17: se añade 1: ' || r::text;
  assert exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
                 where d.id = (r->>'deck_id')::bigint and d.source = 'mistakes' and dc.card_id = 32), '17: en el mazo «Mis errores de vocabulario»';
  assert (public.get_review_counts()->>'new_available')::int = v_new + 1, '17: FSRS la presenta como nueva';
  assert not exists (select 1 from json_array_elements(public.get_vocab_suggestions()) x where (x->>'card_id')::int = 32), '17: ya no se sugiere';
  -- Descartar
  perform public.dismiss_vocab_suggestion(38);
  assert not exists (select 1 from json_array_elements(public.get_vocab_suggestions()) x where (x->>'card_id')::int = 38), '17: descartada';
  assert not exists (select 1 from public.user_card_state where user_id = '00000000-0000-4000-8000-00000000c901' and card_id = 38), '17: descartar no toca FSRS';
end $$;
reset role;

-- ------------------------------------------------------------------ 18 · hace 30 días → ahora sin inventar
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c902","role":"authenticated"}';
do $$
begin
  assert not exists (select 1 from json_array_elements(public.get_skill_map()) x
                     where json_typeof(x->'score_30d') <> 'null' or (x->>'sufficient_30d')::boolean),
    '18: alumno nuevo sin cifras de hace 30 días';
end $$;
reset role;

-- ------------------------------------------------------------------ 19 · Écrire: objetivo obligatorio u orientativo
update public.writing_prompts set word_target_mode = 'required', min_words = 10, max_words = 20 where slug = 'a2-conseille-moi';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
declare v_id bigint := (select id from public.writing_prompts where slug = 'a2-conseille-moi');
begin
  assert public.get_writing_prompt(v_id)->>'word_target_mode' = 'required', '19: el modo llega a la app';
  begin
    perform public.submit_writing(v_id, 'Salut Marco, tu devrais pratiquer.');
    assert false, '19: obligatorio fuera de rango no se acepta';
  exception when raise_exception then
    assert sqlerrm = 'WORDS_REQUIRED', '19: WORDS_REQUIRED: ' || sqlerrm;
  end;
end $$;
reset role;
update public.writing_prompts set word_target_mode = 'recommended' where slug = 'a2-conseille-moi';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c901","role":"authenticated"}';
do $$
begin
  assert (public.submit_writing((select id from public.writing_prompts where slug = 'a2-conseille-moi'), 'Salut Marco, tu devrais pratiquer.')->>'meets_min') = 'false',
    '19: orientativo: se acepta y solo avisa';
end $$;
reset role;

-- ------------------------------------------------------------------ 20 · RLS con dos alumnos
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000c902","role":"authenticated"}';
do $$
declare v_a_session uuid; v_d2 uuid;
begin
  assert (select count(*) from public.weekly_plans where user_id = '00000000-0000-4000-8000-00000000c901') = 0, '20: plan de A invisible';
  assert (public.get_weekly_plan(0)->'items')::text not like '%subjonctif%', '20: el plan de B no usa los errores de A';
  assert (select count(*) from public.weekly_plans) = 1, '20: B ve solo su plan';
  assert (select count(*) from public.exercise_attempts where user_id = '00000000-0000-4000-8000-00000000c901') = 0, '20: dictados de A invisibles';
  assert (select count(*) from public.vocab_suggestion_dismissals where user_id = '00000000-0000-4000-8000-00000000c901') = 0, '20: descartes de A invisibles';
  assert json_array_length(public.get_vocab_suggestions()) = 0, '20: sin sugerencias de A';
  v_a_session := (select (v #>> '{}')::uuid from t_out where k = 'replay_session');
  begin
    perform public.get_session_summary(v_a_session);
    assert false, '20: resumen de una sesión ajena';
  exception when raise_exception then null;
  end;
  begin
    perform public.submit_answer(v_a_session, 1, '{"index": 0}');
    assert false, '20: responder en una sesión ajena';
  exception when raise_exception then null;
  end;
  select id into v_d2 from public.practice_sessions where user_id = '00000000-0000-4000-8000-00000000c904' and kind = 'diagnostic';
  assert v_d2 is null, '20: sesiones de diagnóstico ajenas invisibles';
  v_d2 := (select (v->>'session_id')::uuid from t_out where k = 'd1');
  assert public.get_diagnostic_result(v_d2) is null, '20: resultado de diagnóstico ajeno = null';
  begin
    perform public.apply_diagnostic_level(v_d2);
    assert false, '20: aplicar un diagnóstico ajeno';
  exception when raise_exception then null;
  end;
  assert not (public.get_corrective_preview('writing', '00000000-0000-4000-8000-0000000c9b01')->>'available')::boolean
     and json_array_length(public.get_corrective_preview('writing', '00000000-0000-4000-8000-0000000c9b01')->'concepts') = 0, '20: corrección ajena sin conceptos';
  begin
    perform public.start_corrective_session('writing', '00000000-0000-4000-8000-0000000c9b01');
    assert false, '20: sesión correctiva con una corrección ajena';
  exception when raise_exception then null;
  end;
  begin
    perform public._replay_pick('00000000-0000-4000-8000-00000000c901', null, null);
    assert false, '20: _replay_pick no es accesible';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._diagnostic_result('00000000-0000-4000-8000-00000000c901', v_d2);
    assert false, '20: _diagnostic_result no es accesible';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.weekly_plans (user_id, week_start) values ('00000000-0000-4000-8000-00000000c902', current_date);
    assert false, '20: el plan no se escribe directamente';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'LEARNING LOOP V9 TESTS PASSED' as result;
rollback;
