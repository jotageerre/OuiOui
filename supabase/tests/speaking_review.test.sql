-- =====================================================================
-- OuiOui · Test Parler con transcripción editable + «Mis audios» (iteración 15, fase 2) — una transacción con ROLLBACK
--   S1  un borrador no toca nada: ni intentos, ni evidencias, ni estadísticas
--   S2  historial: intento antiguo (sin stt_transcript) legible; repetir y autoevaluación fuera; borradores dentro
--   S3  intento nuevo editado: original (STT) y texto final por separado; nota = media de las tres puntuaciones
--   S4  aislamiento: B no ve, no abre ni descarta los borradores/intentos de A; anónimo no ejecuta nada
--   S5  créditos: transcribir NO gasta usos; evaluar gasta exactamente 1; reintento no cobra dos veces; un fallo lo devuelve
--   S6  descartar borrador · borrar la cuenta borra borradores
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000d1601', 'authenticated', 'authenticated', 'd16-a@ouioui.invalid', '{"username":"Aimé"}', now(), now()),
  ('00000000-0000-4000-8000-0000000d1602', 'authenticated', 'authenticated', 'd16-b@ouioui.invalid', '{"username":"Bérénice"}', now(), now());

update public.ai_model_allowlist set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null;
update public.ai_settings set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null, max_cost_day = null,
  max_cost_month = null, max_tokens_per_user_day = null, max_audio_per_user_day = null, circuit_state = 'normal',
  breaker_open_until = null, max_concurrent_per_user = 50, breaker_failures = 1000, credits_enabled = true;
update public.ai_features set per_minute = 1000, per_day = 1000;

create temp table t_ids (k text primary key, v text) on commit drop;
insert into t_ids select 'answer', id::text from public.speaking_prompts where kind in ('answer', 'situation') order by id limit 1;
insert into t_ids select 'repeat', id::text from public.speaking_prompts where kind = 'repeat' order by id limit 1;

-- ------------------------------------------------------------------ S1 · S2 · S3
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000d1601';
  v_ans bigint := (select v::bigint from t_ids where k = 'answer'); v_rep bigint := (select v::bigint from t_ids where k = 'repeat');
  n_att int; n_ev int; d1 uuid; list json; one json; att uuid;
begin
  assert v_ans is not null and v_rep is not null, 'S0: hay preguntas de respuesta libre y de repetir';
  select count(*) into n_ev from public.learning_evidence where user_id = a;
  -- S1: un borrador (como el que crea la Edge Function)
  insert into public.speaking_drafts (user_id, prompt_id, request_id, transcript, duration_s)
  values (a, v_ans, 'rec-0001', 'je suis allé au marché hier', 12.5) returning id into d1;
  assert (select count(*) from public.speaking_attempts where user_id = a) = 0, 'S1: el borrador no es un intento';
  assert (select count(*) from public.learning_evidence where user_id = a) = n_ev, 'S1: el borrador no genera evidencias';
  begin
    insert into public.speaking_drafts (user_id, prompt_id, request_id, transcript) values (a, v_ans, 'rec-0001', 'otra');
    assert false, 'S1: request_id duplicado aceptado';
  exception when unique_violation then null;
  end;

  -- S2: intento antiguo (flujo previo: sin stt_transcript), repetir y autoevaluación
  insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, evaluation, status)
  values (a, v_ans, 'Antes dije esto', 8, '{"task_completion":90,"grammar":60,"vocabulary":75,"errors":[],"strengths":["bien"],"improved_version":"x","tip_es":"t","task_feedback_es":"f","task_achieved":true}', 'evaluated');
  insert into public.speaking_attempts (user_id, prompt_id, transcript, word_match, status) values (a, v_rep, 'Bonjour', 90, 'transcribed');
  insert into public.speaking_attempts (user_id, prompt_id, self_rating, status) values (a, v_ans, 2, 'self_assessed');
  insert into public.speaking_attempts (user_id, prompt_id, transcript, status) values (a, v_ans, 'Sin evaluar por fallo de IA', 'transcribed');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1601","role":"authenticated"}', true);
  list := public.get_my_audios();
  assert json_array_length(list) = 3, 'S2: 2 intentos libres + 1 borrador (sin repetir ni autoevaluación): ' || json_array_length(list);
  assert (select count(*) from json_array_elements(list) e where e->>'kind' = 'draft') = 1, 'S2: el borrador aparece';
  assert exists (select 1 from json_array_elements(list) e where (e->>'score')::int = 75 and e->>'level' is not null and (e->>'edited')::boolean = false),
    'S2: nota = media (90+60+75)/3 = 75; el intento antiguo no consta como editado';
  att := (select (e->>'id')::uuid from json_array_elements(list) e where (e->>'score')::int = 75);
  one := public.get_my_audio(att);
  assert one->>'original' = 'Antes dije esto' and one->>'final' = 'Antes dije esto' and (one->>'edited')::boolean = false, 'S2: intento antiguo legible';
  assert one->'evaluation'->>'tip_es' = 't' and one->>'title' is not null, 'S2: evaluación completa y título';

  -- S3: intento nuevo con edición del alumno
  perform set_config('request.jwt.claims', '', true);
  insert into public.speaking_attempts (user_id, prompt_id, transcript, stt_transcript, evaluation, status, request_id)
  values (a, v_ans, 'Je suis allé au marché hier.', 'je suis alé au marché hier', '{"task_completion":80,"grammar":70,"vocabulary":60}', 'evaluated', 'draft:' || d1)
  returning id into att;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1601","role":"authenticated"}', true);
  one := public.get_my_audio(att);
  assert one->>'original' = 'je suis alé au marché hier' and one->>'final' = 'Je suis allé au marché hier.', 'S3: original y final por separado';
  assert (one->>'edited')::boolean and (one->>'score')::int = 70, 'S3: editado y nota 70';
  assert (public.get_my_audio(d1)->>'kind') = 'draft' and public.get_my_audio(d1)->>'final' = 'je suis allé au marché hier', 'S3: el borrador también se abre';
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------------------ S4 permisos (usuario B)
create temp table t_x (k text primary key) on commit drop;
grant select, insert on t_x to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000d1602","role":"authenticated"}';
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1601'; v_id uuid; v_att uuid; list json;
begin
  list := public.get_my_audios();
  assert json_array_length(list) = 0, 'S4: B no ve nada de A';
  assert not exists (select 1 from public.speaking_drafts), 'S4: RLS en borradores';
  assert not exists (select 1 from public.speaking_attempts where user_id = a), 'S4: RLS en intentos';
  begin
    insert into public.speaking_drafts (user_id, prompt_id, request_id, transcript) values (a, 1, 'hack', 'x');
    assert false, 'S4: B insertó un borrador';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.speaking_drafts set transcript = 'x';
    assert false, 'S4: B modificó borradores';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1601'; b uuid := '00000000-0000-4000-8000-0000000d1602'; v_draft uuid; v_att uuid;
begin
  select id into v_draft from public.speaking_drafts where user_id = a limit 1;
  select id into v_att from public.speaking_attempts where user_id = a and stt_transcript is not null limit 1;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1602","role":"authenticated"}', true);
  assert public.get_my_audio(v_draft) is null and public.get_my_audio(v_att) is null, 'S4: B no abre lo de A';
  assert public.discard_speaking_draft(v_draft) = false, 'S4: B no descarta el borrador de A';
  perform set_config('request.jwt.claims', '', true);
  assert exists (select 1 from public.speaking_drafts where id = v_draft), 'S4: el borrador de A sigue';
end $$;
set local role anon;
do $$
begin
  begin perform public.get_my_audios(); assert false, 'S4: anónimo listó'; exception when insufficient_privilege then null; end;
  begin perform public.get_my_audio(gen_random_uuid()); assert false, 'S4: anónimo abrió'; exception when insufficient_privilege then null; end;
  begin perform public.discard_speaking_draft(gen_random_uuid()); assert false, 'S4: anónimo descartó'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ------------------------------------------------------------------ S5 créditos de IA
do $$
declare
  b uuid := '00000000-0000-4000-8000-0000000d1602'; c1 jsonb; c2 jsonb; c3 jsonb;
  left_ int;
begin
  -- 3 transcripciones (STT): ningún uso gastado
  for i in 1..3 loop
    c1 := public._ai_claim(b, 'speech_transcription', 'stt:rec' || i, 100000, null, null, null);
    assert (c1->>'ok')::boolean, 'S5: STT permitido';
    perform public._ai_finalize((c1->>'usage_id')::bigint, 'ok', null, null, 9, 10, 10, 1, null);
  end loop;
  assert (public._ai_credit_state(b)->>'free_remaining')::int = 5, 'S5: transcribir no gasta usos';
  -- editar texto = ninguna llamada de IA: nada que comprobar en la base de datos salvo que el saldo sigue igual
  -- evaluar el borrador: 1 uso; la clave estable del intento evita cobrar dos veces
  c2 := public._ai_claim(b, 'evaluate_speaking', 'speak:draft:abc', 80, null, null, null);
  assert (c2->>'ok')::boolean and (public._ai_credit_state(b)->>'free_remaining')::int = 4, 'S5: evaluar gasta 1';
  c3 := public._ai_claim(b, 'evaluate_speaking', 'speak:draft:abc', 80, null, null, null);
  assert c3->>'reason' = 'in_progress' and (public._ai_credit_state(b)->>'free_remaining')::int = 4, 'S5: doble toque no cobra';
  perform public._ai_finalize((c2->>'usage_id')::bigint, 'failed', null, null, null, 10, 10, 1, 'provider_down');
  assert (public._ai_credit_state(b)->>'free_remaining')::int = 5, 'S5: el fallo técnico devuelve el uso';
  c2 := public._ai_claim(b, 'evaluate_speaking', 'speak:draft:abc', 80, null, null, null);
  assert (c2->>'ok')::boolean and (public._ai_credit_state(b)->>'free_remaining')::int = 4, 'S5: el reintento cobra una vez';
  perform public._ai_finalize((c2->>'usage_id')::bigint, 'ok', 100, 100, null, 10, 10, 1, null);
  c3 := public._ai_claim(b, 'evaluate_speaking', 'speak:draft:abc', 80, null, null, null);
  assert c3->>'reason' = 'duplicate' and (public._ai_credit_state(b)->>'free_remaining')::int = 4, 'S5: repetir una evaluación terminada no cobra';
  -- sin usos: transcribir sigue permitido (el borrador se conserva para mañana), evaluar no
  for i in 1..4 loop
    c1 := public._ai_claim(b, 'evaluate_speaking', 'speak:other' || i, 80, null, null, null);
    perform public._ai_finalize((c1->>'usage_id')::bigint, 'ok', 100, 100, null, 10, 10, 1, null);
  end loop;
  assert public._ai_claim(b, 'evaluate_speaking', 'speak:last', 80, null, null, null)->>'reason' = 'credits_exhausted', 'S5: sin usos no se evalúa';
  assert (public._ai_claim(b, 'speech_transcription', 'stt:later', 100000, null, null, null)->>'ok')::boolean, 'S5: pero se puede transcribir';
end $$;

-- ------------------------------------------------------------------ S6
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1601'; v_draft uuid;
begin
  select id into v_draft from public.speaking_drafts where user_id = a limit 1;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1601","role":"authenticated"}', true);
  assert public.discard_speaking_draft(v_draft), 'S6: A descarta su borrador';
  assert public.get_my_audio(v_draft) is null, 'S6: ya no existe';
  perform set_config('request.jwt.claims', '', true);
  insert into public.speaking_drafts (user_id, prompt_id, request_id, transcript)
  values (a, (select v::bigint from t_ids where k = 'answer'), 'rec-0002', 'texto');
  delete from auth.users where id = a;
  assert not exists (select 1 from public.speaking_drafts where user_id = a), 'S6: borrar la cuenta borra los borradores';
end $$;

-- ------------------------------------------------------------------ S7 retención de 14 días
do $$
declare b uuid := '00000000-0000-4000-8000-0000000d1602'; p bigint := (select v::bigint from t_ids where k = 'answer'); n int;
begin
  insert into public.speaking_drafts (user_id, prompt_id, request_id, transcript, created_at) values
    (b, p, 'old-15d', 'viejo', now() - interval '15 days'), (b, p, 'old-13d', 'reciente', now() - interval '13 days'),
    (b, p, 'new-now', 'nuevo', now());
  n := public._purge_speaking_drafts();
  assert n >= 1, 'S7: se borra lo de más de 14 días';
  assert not exists (select 1 from public.speaking_drafts where request_id = 'old-15d'), 'S7: el de 15 días ya no existe';
  assert (select count(*) from public.speaking_drafts where request_id in ('old-13d', 'new-now')) = 2, 'S7: los de 13 días y de hoy se conservan';
  assert not exists (select 1 from public.speaking_attempts where request_id like 'draft:%' and stt_transcript = 'viejo'), 'S7: no toca intentos';
  begin
    set local role authenticated;
    perform public._purge_speaking_drafts();
    assert false, 'S7: un alumno ejecutó la limpieza';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

select 'SPEAKING REVIEW TESTS PASSED' as result;
rollback;
