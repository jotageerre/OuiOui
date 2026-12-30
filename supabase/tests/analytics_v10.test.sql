-- =====================================================================
-- OuiOui · Test Iteración 10 · dificultad observada y salud de los ejercicios (herramientas internas)
--   A1 menos de 20 intentos → insufficient · A2 very easy · A3 balanced · A4 hard
--   A5 esperada vs observada (revisar sin cambiar la dificultad) · A6 señales de salud (precisión baja, distractor,
--   reintentos) · A7 no accesible desde la app
-- Usuario temporal y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000ca001', 'authenticated', 'authenticated', 'c10-an@ouioui.invalid', '{"username":"Analytics"}', now(), now());

create temp table t_pick on commit drop as
  select k, id, (answer->>'index')::int as idx, jsonb_array_length(options) as nopt
  from (select row_number() over (order by id) as k, * from public.exercises
        where type = 'MULTIPLE_CHOICE' and status = 'approved' and jsonb_array_length(options) >= 3 and context is null
          -- sin respuestas previas de nadie: los recuentos son exactamente los del test
          and not exists (select 1 from public.exercise_attempts a where a.exercise_id = exercises.id)) x where k <= 5;

-- n respuestas por ejercicio (una sesión por respuesta); n_ok correctas; las incorrectas eligen siempre la misma opción
create function pg_temp.answers(p_k int, n int, n_ok int) returns void language plpgsql as $$
declare e record; s uuid; i int;
begin
  select * into e from t_pick where k = p_k;
  for i in 1 .. n loop
    insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive)
    values ('00000000-0000-4000-8000-0000000ca001', array[e.id], 0, 'practice', false) returning id into s;
    insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
    values (s, '00000000-0000-4000-8000-0000000ca001', e.id,
            jsonb_build_object('index', case when i <= n_ok then e.idx else (e.idx + 1) % e.nopt end), i <= n_ok);
  end loop;
end $$;

select pg_temp.answers(1, 25, 25);   -- 100 %
select pg_temp.answers(2, 25, 18);   -- 72 %
select pg_temp.answers(3, 25, 11);   -- 44 %
select pg_temp.answers(4, 10, 2);    -- pocos datos
select pg_temp.answers(5, 25, 5);    -- 20 %, siempre el mismo distractor
-- el ejercicio 1 dice ser difícil (4): observado muy fácil → revisar (sin tocar su dificultad)
update public.exercises set difficulty = 4 where id = (select id from t_pick where k = 1);

do $$
declare r record; h record;
begin
  select * into r from public._exercise_difficulty(20) d where d.exercise_id = (select id from t_pick where k = 4);
  assert r.attempts = 10 and r.observed = 'insufficient' and r.gap is null and not coalesce(r.review, false), 'A1: menos de 20 intentos sin clasificar';
  select * into r from public._exercise_difficulty(20) d where d.exercise_id = (select id from t_pick where k = 1);
  assert r.observed = 'very_easy' and r.accuracy = 1 and r.correct = 25, 'A2: very easy: ' || row_to_json(r)::text;
  -- A5: esperada (4 = hard) frente a observada (very easy) → revisar; la dificultad no se modifica
  assert r.expected = 'hard' and r.gap = 3 and r.review, 'A5: esperada vs observada';
  assert (select difficulty from public.exercises where id = r.exercise_id) = 4, 'A5: no se cambia la dificultad';
  select * into r from public._exercise_difficulty(20) d where d.exercise_id = (select id from t_pick where k = 2);
  assert r.observed = 'balanced' and r.accuracy = 0.72, 'A3: balanced: ' || row_to_json(r)::text;
  select * into r from public._exercise_difficulty(20) d where d.exercise_id = (select id from t_pick where k = 3);
  assert r.observed = 'hard' and r.incorrect = 14, 'A4: hard: ' || row_to_json(r)::text;
  -- A6: salud
  select * into h from public._exercise_health(20) x where x.exercise_id = (select id from t_pick where k = 5);
  assert 'low_accuracy' = any (h.flags) and 'distractor' = any (h.flags), 'A6: precisión baja y distractor: ' || row_to_json(h)::text;
  assert h.top_distractor = ((select idx from t_pick where k = 5) + 1) % (select nopt from t_pick where k = 5) and h.distractor_share = 0.8, 'A6: distractor 80 %';
  assert 'retries' = any (h.flags), 'A6: el mismo alumno lo responde ≥ 3 veces';
  select * into h from public._exercise_health(20) x where x.exercise_id = (select id from t_pick where k = 2);
  assert not ('low_accuracy' = any (h.flags)) and not ('distractor' = any (h.flags)), 'A6: un ejercicio equilibrado no tiene esas señales';
  assert not exists (select 1 from public._exercise_health(20) x where x.exercise_id = (select id from t_pick where k = 4)), 'A6: sin datos no hay señales';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000ca001","role":"authenticated"}';
do $$
begin
  perform public._exercise_health(20);
  assert false, 'A7: la salud de ejercicios no es accesible desde la app';
exception when insufficient_privilege then null;
end $$;
reset role;

select 'ANALYTICS V10 TESTS PASSED' as result;
rollback;
