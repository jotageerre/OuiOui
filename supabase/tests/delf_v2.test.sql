-- =====================================================================
-- OuiOui · Test Iteración 11 · DELF V2
--   W1–W9   Production écrite con reloj del servidor: deadline fijo, no se reinicia, borrador en el servidor (sobrevive
--           a reabrir), bloqueo al acabarse el tiempo SIN perder el texto, entrega automática, vacío = 0, sin atajos
--   O1–O5   Production orale: preparación → producción, grabación dentro de tiempo y duración, «missed» = 0
--   T1–T2   Entraînement: sin reloj obligatorio, salir y retomar, nuevo intento
--   H1–H4   «Mes examens»: comparación solo mismo nivel y modo, tendencias sin inventar, RLS
--   E1      Segundo examen B1 (y A2) completos
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1101', 'authenticated', 'authenticated', 'c11-a@ouioui.invalid', '{"username":"Aline"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1102', 'authenticated', 'authenticated', 'c11-b@ouioui.invalid', '{"username":"Basile"}', now(), now());

create temp table t_out (k text primary key, v jsonb) on commit drop;
grant select, insert, update on t_out to authenticated;
-- n palabras «mot»
create function pg_temp.words(n int) returns text language sql immutable as $$ select btrim(repeat('mot ', n)) $$;
grant execute on function pg_temp.words(int) to authenticated;

-- ------------------------------------------------------------------ E1 · contenido
do $$
declare e public.delf_exams; v_slug text;
begin
  foreach v_slug in array array['delf-b1-2', 'delf-a2-2'] loop
    select * into e from public.delf_exams where slug = v_slug;
    assert e.id is not null, 'E1: falta el examen';
    assert jsonb_array_length(e.parts->'listening') >= 6 and jsonb_array_length(e.parts->'reading') >= 6, 'E1: 6 + 6 ítems';
    assert (select count(*) from public.exercises where context = 'delf' and slug in (select jsonb_array_elements_text((e.parts->'listening') || (e.parts->'reading'))))
           = jsonb_array_length(e.parts->'listening') + jsonb_array_length(e.parts->'reading'), 'E1: ejercicios cargados';
    assert exists (select 1 from public.writing_prompts where slug = e.parts->>'writing' and word_target_mode = 'required'), 'E1: PE obligatoria';
    assert exists (select 1 from public.speaking_prompts where slug = e.parts->>'speaking'), 'E1: PO';
    assert (e.minutes->>'speaking_prep')::int > 0, 'E1: preparación de la PO';
  end loop;
  assert (select count(*) from public.delf_exams where level = 'B1') >= 2, 'E1: dos exámenes B1';
end $$;

-- ------------------------------------------------------------------ W · Production écrite (examen blanco B1-2)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare a json; p json; p2 json; r json;
begin
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b1-2'), 'mock');
  insert into t_out values ('mock', to_jsonb(a->>'id'));
  assert json_typeof(a->'server_now') = 'string', 'W1: hora del servidor';
  -- W8: no se puede entregar sin empezar ni saltarse el reloj
  begin
    perform public.submit_delf_writing((a->>'id')::uuid, pg_temp.words(170));
    assert false, 'W8: entrega sin empezar';
  exception when raise_exception then assert sqlerrm = 'DELF_NOT_STARTED', sqlerrm;
  end;
  p := public.start_delf_production((a->>'id')::uuid, 'writing');
  assert (p->'state'->>'started')::boolean and p->'state'->>'deadline' is not null, 'W1: reloj fijado: ' || p::text;
  assert (p->'state'->>'deadline')::timestamptz = now() + interval '45 minutes', 'W1: 45 min de B1';
  assert not (p->>'locked')::boolean and p->>'draft' = '', 'W1: editable y vacío';
  -- W2: el borrador se guarda en el servidor y vuelve al reabrir
  r := public.save_delf_draft((a->>'id')::uuid, 'Premier jet du texte');
  assert (r->>'saved')::boolean, 'W2: guardado';
  p2 := public.start_delf_production((a->>'id')::uuid, 'writing');
  assert p2->>'draft' = 'Premier jet du texte', 'W2: el borrador sobrevive a reabrir';
  assert p2->'state'->>'deadline' = p->'state'->>'deadline', 'W1: reabrir NO reinicia el reloj';
  assert (public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b1-2'), 'mock')->>'id') = (a->>'id'), 'W1: no hay intento nuevo (ni reloj nuevo)';
  -- W9: a tiempo se exige el número de palabras
  begin
    perform public.submit_delf_writing((a->>'id')::uuid, pg_temp.words(40));
    assert false, 'W9: 40 palabras aceptadas';
  exception when raise_exception then assert sqlerrm = 'WORDS_REQUIRED', sqlerrm;
  end;
  begin
    perform public.link_delf_production((a->>'id')::uuid, 'writing', gen_random_uuid());
    assert false, 'W8: atajo por link';
  exception when raise_exception then assert sqlerrm = 'DELF_TIMED_PART', sqlerrm;
  end;
  r := public.save_delf_draft((a->>'id')::uuid, 'Le texte écrit à temps, avec quelques idées.');
end $$;
reset role;
-- Se acaba el tiempo (simulado moviendo el deadline al pasado)
update public.delf_attempts set parts = jsonb_set(parts, '{writing,deadline}', to_jsonb(now() - interval '2 minutes'))
where id = (select (v #>> '{}')::uuid from t_out where k = 'mock');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'mock'); r json; p json;
begin
  -- W3: fuera de tiempo no se sobrescribe y la parte queda bloqueada… y entregada con lo escrito a tiempo
  r := public.save_delf_draft(v_a, 'Texte modifié APRÈS la fin');
  assert not (r->>'saved')::boolean and (r->'production'->>'locked')::boolean, 'W3: bloqueado: ' || r::text;
  assert r->'production'->>'draft' = 'Le texte écrit à temps, avec quelques idées.', 'W3: se conserva lo escrito a tiempo';
  assert (r->'production'->'state'->>'done')::boolean and (r->'production'->'state'->>'timed_out')::boolean, 'W6: entrega automática al acabarse el tiempo';
  -- W4: el texto entregado es el del borrador (aunque tenga menos palabras de las pedidas: nunca se pierde)
  assert (select text from public.writing_submissions where user_id = auth.uid() order by created_at desc limit 1)
         = 'Le texte écrit à temps, avec quelques idées.', 'W4: texto entregado = borrador';
  -- W5: no se entrega dos veces
  begin
    perform public.submit_delf_writing(v_a, pg_temp.words(170));
    assert false, 'W5: segunda entrega';
  exception when raise_exception then assert sqlerrm = 'DELF_PART_DONE', sqlerrm;
  end;
  p := public.start_delf_production(v_a, 'writing');
  assert (p->>'locked')::boolean and p->>'draft' = 'Le texte écrit à temps, avec quelques idées.', 'W3: reabrir tras el tiempo = bloqueado con el texto';
end $$;
reset role;

-- W7: escrito vacío al acabarse el tiempo → PE 0 (nota real); W4b: entrega explícita fuera de tiempo usa el borrador
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare a json; b json;
begin
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-a2-2'), 'mock');
  perform public.start_delf_production((a->>'id')::uuid, 'writing');
  insert into t_out values ('empty', to_jsonb(a->>'id'));
  b := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b1-1'), 'mock');
  perform public.start_delf_production((b->>'id')::uuid, 'writing');
  perform public.save_delf_draft((b->>'id')::uuid, 'Borrador guardado a tiempo');
  insert into t_out values ('late_submit', to_jsonb(b->>'id'));
end $$;
reset role;
update public.delf_attempts set parts = jsonb_set(parts, '{writing,deadline}', to_jsonb(now() - interval '1 minute'))
where id in (select (v #>> '{}')::uuid from t_out where k in ('empty', 'late_submit'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare v_e uuid := (select (v #>> '{}')::uuid from t_out where k = 'empty'); v_l uuid := (select (v #>> '{}')::uuid from t_out where k = 'late_submit');
  r json; a json; n int := (select count(*) from public.writing_submissions where user_id = auth.uid());
begin
  r := public.submit_delf_writing(v_l, 'Texto enviado tarde que NO debe contar');
  assert (r->>'timed_out')::boolean and (select text from public.writing_submissions where id = (r->>'submission_id')::uuid) = 'Borrador guardado a tiempo',
    'W4b: fuera de tiempo se entrega el borrador, no lo enviado tarde';
  a := public.finish_delf_attempt(v_e);
  assert (a->'result'->'scores'->>'writing')::numeric = 0 and (a->'result'->>'writing_timed_out')::boolean, 'W7: vacío = 0: ' || (a->'result')::text;
  assert (a->'parts'->'writing'->>'empty')::boolean, 'W7: marcado como vacío';
  assert (select count(*) from public.writing_submissions where user_id = auth.uid()) = n + 1, 'W7: el vacío no crea un texto';
  assert json_typeof(a->'result'->'total') = 'null', 'W7: sin las demás pruebas no hay total';
end $$;
reset role;

-- ------------------------------------------------------------------ O · Production orale (examen blanco B1-2)
-- La grabación la crea evaluate-speaking (service_role); aquí se insertan como lo haría la función.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'mock'); p json;
begin
  begin
    perform public.link_delf_production(v_a, 'speaking', gen_random_uuid());
    assert false, 'O3: grabación inexistente';
  exception when raise_exception then null;
  end;
  p := public.start_delf_production(v_a, 'speaking');
  -- O1: preparación 5 min, después producción 12 min (si no se pulsa, empieza sola)
  assert p->'state'->>'phase' = 'prep' and (p->>'prep_minutes')::int = 5 and (p->>'minutes')::int = 12, 'O1: ' || p::text;
  assert (p->'state'->>'prep_deadline')::timestamptz = now() + interval '5 minutes'
     and (p->'state'->>'deadline')::timestamptz = now() + interval '17 minutes', 'O1: relojes del servidor';
  -- O2: empezar a hablar antes → la producción empieza ahora
  p := public.begin_delf_speaking(v_a);
  assert p->'state'->>'phase' = 'production' and (p->'state'->>'deadline')::timestamptz = now() + interval '12 minutes', 'O2: ' || p::text;
  p := public.start_delf_production(v_a, 'speaking');
  assert (p->'state'->>'deadline')::timestamptz = now() + interval '12 minutes', 'O2: reabrir no reinicia';
end $$;
reset role;
do $$
declare v_long uuid := gen_random_uuid(); v_ok uuid := gen_random_uuid(); v_pr bigint := (select id from public.speaking_prompts where slug = 'delf-b1-2-po');
begin
  insert into public.speaking_attempts (id, user_id, prompt_id, transcript, duration_s, status)
  values (v_long, '00000000-0000-4000-8000-0000000c1101', v_pr, 'Trop long', 60 * 12 + 60, 'transcribed'),
         (v_ok, '00000000-0000-4000-8000-0000000c1101', v_pr, 'Je trouve que le covoiturage est une bonne idée.', 150, 'transcribed');
  insert into t_out values ('sp_long', to_jsonb(v_long)), ('sp_ok', to_jsonb(v_ok));
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'mock'); a json;
begin
  begin
    perform public.link_delf_production(v_a, 'speaking', (select (v #>> '{}')::uuid from t_out where k = 'sp_long'));
    assert false, 'O3: grabación más larga que el tiempo';
  exception when raise_exception then assert sqlerrm = 'DELF_TIME_UP', sqlerrm;
  end;
  a := public.link_delf_production(v_a, 'speaking', (select (v #>> '{}')::uuid from t_out where k = 'sp_ok'));
  assert (a->'parts'->'speaking'->>'done')::boolean and a->'parts'->'speaking'->>'phase' = 'done', 'O3: enlazada';
  begin
    perform public.link_delf_production(v_a, 'speaking', (select (v #>> '{}')::uuid from t_out where k = 'sp_ok'));
    assert false, 'O3: segunda grabación';
  exception when raise_exception then assert sqlerrm = 'DELF_PART_DONE', sqlerrm;
  end;
end $$;
reset role;

-- O4: grabación hecha después del final · O5: oral empezada y nunca grabada → «missed» = 0
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'late_submit'); v_e uuid := (select (v #>> '{}')::uuid from t_out where k = 'empty');
begin
  perform public.start_delf_production(v_a, 'speaking');
end $$;
reset role;
update public.delf_attempts set parts = jsonb_set(jsonb_set(parts, '{speaking,deadline}', to_jsonb(now() - interval '10 minutes')),
                                                  '{speaking,prep_started_at}', to_jsonb(now() - interval '30 minutes'))
where id = (select (v #>> '{}')::uuid from t_out where k = 'late_submit');
do $$
declare v_late uuid := gen_random_uuid();
begin
  -- la grabación llega 7 min después del final (más que el margen de 3 min de subida)
  insert into public.speaking_attempts (id, user_id, prompt_id, transcript, duration_s, status, created_at)
  values (v_late, '00000000-0000-4000-8000-0000000c1101', (select id from public.speaking_prompts where slug = 'delf-b1-1-po'), 'Tard', 60, 'transcribed', now() - interval '3 minutes');
  insert into t_out values ('sp_late', to_jsonb(v_late));
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'late_submit'); a json;
begin
  begin
    perform public.link_delf_production(v_a, 'speaking', (select (v #>> '{}')::uuid from t_out where k = 'sp_late'));
    assert false, 'O4: grabación fuera de tiempo';
  exception when raise_exception then assert sqlerrm = 'DELF_TIME_UP', sqlerrm;
  end;
  -- O5: el servidor la da por no hecha (deadline + 5 min) al abrir el intento
  a := public.get_delf_attempt(v_a);
  assert (a->'parts'->'speaking'->>'missed')::boolean and (a->'parts'->'speaking'->>'done')::boolean, 'O5: missed: ' || (a->'parts')::text;
  a := public.finish_delf_attempt(v_a);
  assert (a->'result'->'scores'->>'speaking')::numeric = 0 and (a->'result'->>'speaking_missed')::boolean, 'O5: PO = 0';
  assert json_typeof(a->'result'->'scores'->'listening') = 'null', 'O5: lo que no se empezó sigue sin nota';
end $$;
reset role;

-- ------------------------------------------------------------------ T · Entraînement
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
do $$
declare a json; p json; r json; v_first uuid;
begin
  a := public.start_delf_attempt((select id from public.delf_exams where slug = 'delf-b1-2'), 'training');
  p := public.start_delf_production((a->>'id')::uuid, 'writing');
  assert json_typeof(p->'state'->'deadline') = 'null' and not (p->>'locked')::boolean, 'T1: sin reloj obligatorio';
  perform public.save_delf_draft((a->>'id')::uuid, 'Je reprends plus tard');
  -- T2: salir y retomar
  p := public.start_delf_production((a->>'id')::uuid, 'writing');
  assert p->>'draft' = 'Je reprends plus tard', 'T2: retomar el borrador';
  r := public.submit_delf_writing((a->>'id')::uuid, pg_temp.words(170));
  v_first := (r->>'submission_id')::uuid;
  assert v_first is not null and not (r->>'timed_out')::boolean, 'T1: entregado';
  -- T1b: nuevo intento de la prueba: borrador nuevo, el texto anterior sigue enlazado hasta la nueva entrega
  p := public.start_delf_production((a->>'id')::uuid, 'writing');
  assert p->>'draft' = '' and (p->'state'->>'done')::boolean, 'T1b: nuevo borrador, prueba aún hecha';
  r := public.submit_delf_writing((a->>'id')::uuid, pg_temp.words(175));
  assert (r->>'submission_id')::uuid <> v_first, 'T1b: el nuevo texto sustituye al anterior';
  -- Oral en entrenamiento: sin reloj
  p := public.start_delf_production((a->>'id')::uuid, 'speaking');
  assert p->'state'->>'phase' = 'open' and json_typeof(p->'state'->'deadline') = 'null', 'T1: oral sin reloj';
end $$;
reset role;

-- ------------------------------------------------------------------ H · «Mes examens»
do $$
declare v_b1 bigint := (select id from public.delf_exams where slug = 'delf-b1-1'); v_b12 bigint := (select id from public.delf_exams where slug = 'delf-b1-2');
  v_a2 bigint := (select id from public.delf_exams where slug = 'delf-a2-1');
  u uuid := '00000000-0000-4000-8000-0000000c1102';
  res jsonb := '{"scores": {"listening": 15, "reading": 15, "writing": 15, "speaking": 16}, "total": 61, "estimation": "close"}';
begin
  -- Trends unitarios (reglas fijas)
  assert public._delf_trend(array[10, 12]::numeric[])->>'trend' = 'insufficient', 'H2: < 3 notas → insuficiente';
  assert public._delf_trend(array[10, 12, 15]::numeric[])->>'trend' = 'up', 'H2: sube';
  assert public._delf_trend(array[15, 15, 14]::numeric[])->>'trend' = 'stable', 'H2: estable';
  assert public._delf_trend(array[20, 18, 15]::numeric[])->>'trend' = 'down', 'H2: baja';
  assert (public._delf_trend(array[5, 20, 10, 12, 18]::numeric[])->>'delta')::numeric = 4, 'H2: media de hasta 3 anteriores';
  -- B: B1 examen blanco 61 → (A2 90 entre medias) → B1 72 · y un entrenamiento B1 de 80
  insert into public.delf_attempts (user_id, exam_id, mode, status, started_at, finished_at, result) values
    (u, v_b1, 'mock', 'finished', now() - interval '20 days', now() - interval '20 days', res),
    (u, v_a2, 'mock', 'finished', now() - interval '10 days', now() - interval '10 days',
       '{"scores": {"listening": 23, "reading": 22, "writing": 22, "speaking": 23}, "total": 90, "estimation": "solid"}'),
    (u, v_b12, 'mock', 'finished', now() - interval '2 days', now() - interval '2 days',
       '{"scores": {"listening": 18, "reading": 19, "writing": 17, "speaking": 18}, "total": 72, "estimation": "solid"}'),
    (u, v_b12, 'training', 'finished', now() - interval '1 day', now() - interval '1 day',
       '{"scores": {"listening": 20, "reading": 20, "writing": 20, "speaking": 20}, "total": 80, "estimation": "solid"}');
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1102","role":"authenticated"}';
do $$
declare h json; b1 json; b1t json; a2 json;
begin
  h := public.get_delf_history();
  select x into b1 from json_array_elements(h) x where x->>'level' = 'B1' and x->>'mode' = 'mock';
  select x into b1t from json_array_elements(h) x where x->>'level' = 'B1' and x->>'mode' = 'training';
  select x into a2 from json_array_elements(h) x where x->>'level' = 'A2';
  -- H1: 61 → 72 (+11), comparando solo B1 con B1 y examen blanco con examen blanco
  assert json_array_length(b1->'attempts') = 2, 'H1: dos B1 blancos: ' || h::text;
  assert (b1->'attempts'->0->>'total')::numeric = 72 and (b1->'attempts'->0->>'previous_total')::numeric = 61
     and (b1->'attempts'->0->>'delta_total')::numeric = 11, 'H1: 61 → 72: ' || (b1->'attempts')::text;
  assert json_typeof(b1->'attempts'->1->'delta_total') = 'null', 'H1: el primero no tiene con qué compararse';
  assert json_typeof(a2->'attempts'->0->'delta_total') = 'null', 'H1: el A2 no se compara con el B1';
  assert json_typeof(b1t->'attempts'->0->'delta_total') = 'null', 'H1: el entrenamiento no se compara con el examen blanco';
  -- H2: con 2 notas no hay tendencia (no se inventa)
  assert b1->'trends'->'total'->>'trend' = 'insufficient' and b1->'trends'->'writing'->>'trend' = 'insufficient', 'H2: insuficiente';
end $$;
-- H3: RLS e intentos ajenos
do $$
declare v_a uuid := (select (v #>> '{}')::uuid from t_out where k = 'mock');
begin
  assert not exists (select 1 from json_array_elements(public.get_delf_history()) x, json_array_elements(x->'attempts') y
                     where (y->>'id')::uuid = v_a), 'H3: historial solo propio';
  assert (select count(*) from public.delf_attempts where user_id = '00000000-0000-4000-8000-0000000c1101') = 0, 'H3: RLS de delf_attempts';
  begin
    perform public.save_delf_draft(v_a, 'intrus');
    assert false, 'H3: borrador ajeno';
  exception when raise_exception then assert sqlerrm = 'Intento no encontrado', sqlerrm;
  end;
  begin
    perform public.start_delf_production(v_a, 'writing');
    assert false, 'H3: producción ajena';
  exception when raise_exception then assert sqlerrm = 'Intento no encontrado', sqlerrm;
  end;
end $$;
reset role;
-- H4: anon no puede usar las RPC nuevas
do $$
begin
  assert not has_function_privilege('anon', 'public.get_delf_history()', 'execute'), 'H4: anon';
  assert not has_function_privilege('anon', 'public.save_delf_draft(uuid, text)', 'execute'), 'H4: anon';
  assert not has_function_privilege('authenticated', 'public._delf_writing_finalize(public.delf_attempts, text, boolean)', 'execute'), 'H4: interna';
  assert not has_function_privilege('authenticated', 'public._delf_autoclose(public.delf_attempts)', 'execute'), 'H4: interna';
end $$;

select 'DELF V2 TESTS PASSED' as result;
rollback;
