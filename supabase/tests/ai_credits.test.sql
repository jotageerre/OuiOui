-- =====================================================================
-- OuiOui · Test créditos de IA compartidos (iteración 15, fase 1) — una transacción con ROLLBACK y usuarios temporales
--   C1  configuración: 5 gratuitos, interruptor apagado = comportamiento v13 (nada se cobra), Anthropic en allowlist
--   C2  usuario A: 5 usos entre FUNCIONES DISTINTAS; el sexto se bloquea (credits_exhausted) con hora de renovación
--   C3  usuario B tiene su propio saldo
--   C4  idempotencia: repetir una operación ya hecha o en curso no cobra dos veces
--   C5  fallos técnicos (proveedor caído / ocupado / salida inválida / liberada / reserva colgada) devuelven el uso
--   C6  una operación con varias llamadas (conversación) cobra UN crédito; si la primera falla se vuelve a cobrar
--   C7  funciones internas (transcripción, resumen, temas, TTS) no cobran ni consumen créditos extra
--   C8  créditos extra: se gastan DESPUÉS de los gratuitos, se devuelven a su origen, el replay de la concesión no duplica
--   C9  cambio de día reinicia el cupo; la renovación cae a medianoche de la zona configurada
--   C10 los límites de seguridad siguen mandando (global, por función, tamaño) y un rechazo nunca cobra
--   C11 permisos/RLS: el alumno solo ve SU saldo; no lee tablas, ni concede créditos, ni los gasta
--   C12 zona horaria inválida rechazada · borrar la cuenta borra saldo y gastos · invariante saldo = gastos
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000d1501', 'authenticated', 'authenticated', 'd15-a@ouioui.invalid', '{"username":"Aimé"}', now(), now()),
  ('00000000-0000-4000-8000-0000000d1502', 'authenticated', 'authenticated', 'd15-b@ouioui.invalid', '{"username":"Bérénice"}', now(), now());

-- Aislar de los límites reales (como la suite ai_gateway) y de los ritmos por función
update public.ai_model_allowlist set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null;
update public.ai_settings set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null, max_cost_day = null,
  max_cost_month = null, max_tokens_per_user_day = null, max_audio_per_user_day = null, circuit_state = 'normal',
  breaker_open_until = null, max_concurrent_per_user = 50, breaker_failures = 1000;
update public.ai_features set per_minute = 1000, per_day = 1000, expected_tokens = 100;

create function pg_temp.claim(p_user uuid, p_feature text, p_rid text, p_op text default null) returns jsonb
language sql as $$ select public._ai_claim(p_user, p_feature, p_rid, 10, null, null, p_op) $$;
create function pg_temp.done(p_claim jsonb, p_status text, p_cat text default null) returns jsonb
language sql as $$ select public._ai_finalize((p_claim->>'usage_id')::bigint, p_status, 50, 50, null, 100, 90, 1, p_cat) $$;
create function pg_temp.left_(p_user uuid) returns int
language sql as $$ select (public._ai_credit_state(p_user)->>'total_remaining')::int $$;

-- ------------------------------------------------------------------ C1
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1501'; r jsonb; v_spends0 bigint := (select count(*) from public.ai_credit_spends);   -- producción ya tiene gastos reales
begin
  assert (select daily_free_credits from public.ai_settings) = 5, 'C1: 5 usos gratuitos por defecto';
  -- (producción ya los tiene activos: se comprueba el valor por defecto de la columna y se apagan para probar el interruptor)
  assert (select column_default from information_schema.columns where table_name = 'ai_settings' and column_name = 'credits_enabled') = 'false',
    'C1: los créditos nacen apagados (se activan tras desplegar las funciones)';
  update public.ai_settings set credits_enabled = false;
  assert exists (select 1 from public.ai_model_allowlist where provider = 'anthropic' and model = 'claude-haiku-5-5' and kind = 'llm'),
    'C1: Haiku 5.5 en la allowlist';
  assert exists (select 1 from public.ai_pricing where provider = 'anthropic' and model = 'claude-haiku-5-5'), 'C1: tarifa de Haiku';
  assert not exists (select 1 from public.ai_features where provider = 'anthropic' and feature in ('conversation_turn', 'scenario_conversation', 'conversation_summary', 'practice_generation', 'deck_generation', 'topic_suggestion')),
    'C1: las funciones conversacionales y de generación siguen en Groq';
  assert (select count(*) from public.ai_features where credit_cost = 1) = 9, 'C1: 9 funciones cuestan 1 uso';
  assert (select count(*) from public.ai_features where credit_cost = 0) = 4, 'C1: 4 funciones internas cuestan 0';

  -- Interruptor apagado: 8 operaciones seguidas sin cobrar nada (comportamiento de la v13)
  for i in 1..8 loop
    r := pg_temp.claim(a, 'evaluate_writing', 'off-' || i);
    assert (r->>'ok')::boolean, 'C1: con créditos apagados no se bloquea';
    perform pg_temp.done(r, 'ok');
  end loop;
  assert (select count(*) from public.ai_credit_spends) = v_spends0, 'C1: apagado = no se cobra';
  assert (public._ai_credit_state(a)->>'enabled')::boolean = false, 'C1: el estado informa del interruptor';
  update public.ai_settings set credits_enabled = true;
  delete from public.ai_user_counters;
  delete from public.ai_usage_events;
end $$;

-- ------------------------------------------------------------------ C2 · C3
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1501'; b uuid := '00000000-0000-4000-8000-0000000d1502';
  r jsonb; st jsonb; feats text[] := array['evaluate_writing', 'evaluate_speaking', 'carnet_correction', 'conversation_turn', 'deck_generation'];
begin
  st := public._ai_credit_state(a);
  assert (st->>'daily_limit')::int = 5 and (st->>'free_used')::int = 0 and (st->>'total_remaining')::int = 5, 'C2: empieza con 5';
  -- 5 usos con 5 funciones DISTINTAS: el saldo es único, no por función
  for i in 1..5 loop
    r := pg_temp.claim(a, feats[i], 'c2-' || i);
    assert (r->>'ok')::boolean, 'C2: uso ' || i || ' permitido';
    perform pg_temp.done(r, 'ok');
    assert pg_temp.left_(a) = 5 - i, 'C2: tras el uso ' || i || ' quedan ' || (5 - i);
  end loop;
  -- el sexto, con cualquier función (incluida una que aún no se usó), se bloquea
  r := pg_temp.claim(a, 'delf_writing', 'c2-6');
  assert not (r->>'ok')::boolean and r->>'reason' = 'credits_exhausted', 'C2: el sexto uso se bloquea';
  assert (r->>'retry_after_s')::int between 1 and 90000, 'C2: indica cuánto falta para la renovación';
  r := pg_temp.claim(a, 'evaluate_writing', 'c2-7');
  assert r->>'reason' = 'credits_exhausted', 'C2: ni la misma función';
  st := public._ai_credit_state(a);
  assert (st->>'free_used')::int = 5 and (st->>'free_remaining')::int = 0 and (st->>'extra_remaining')::int = 0, 'C2: contador coherente';
  assert (st->>'resets_at')::timestamptz > now(), 'C2: renovación en el futuro';
  assert (select status from public.ai_usage_events where user_id = a and request_id = 'c2-6') = 'rejected', 'C2: el rechazo queda registrado';
  assert (select count(*) from public.ai_credit_spends where user_id = a and status = 'charged') = 5, 'C2: 5 gastos cobrados';

  -- C3: B no se ve afectado
  assert pg_temp.left_(b) = 5, 'C3: B tiene sus 5';
  r := pg_temp.claim(b, 'evaluate_writing', 'c3-1');
  assert (r->>'ok')::boolean, 'C3: B puede usar la IA mientras A está agotado';
  perform pg_temp.done(r, 'ok');
  assert pg_temp.left_(b) = 4 and pg_temp.left_(a) = 0, 'C3: saldos independientes';
end $$;

-- ------------------------------------------------------------------ C4 · C5
do $$
declare b uuid := '00000000-0000-4000-8000-0000000d1502'; r jsonb; r2 jsonb; cat text; n int := pg_temp.left_(b);
begin
  -- C4: en curso → in_progress (no cobra otra vez); ya hecha → duplicate
  r := pg_temp.claim(b, 'evaluate_writing', 'c4-1');
  assert (r->>'ok')::boolean and pg_temp.left_(b) = n - 1, 'C4: cobra una vez';
  r2 := pg_temp.claim(b, 'evaluate_writing', 'c4-1');
  assert r2->>'reason' = 'in_progress' and pg_temp.left_(b) = n - 1, 'C4: doble toque en curso no cobra';
  perform pg_temp.done(r, 'ok');
  r2 := pg_temp.claim(b, 'evaluate_writing', 'c4-1');
  assert r2->>'reason' = 'duplicate' and pg_temp.left_(b) = n - 1, 'C4: la misma petición ya hecha no cobra';

  -- C5: cada fallo técnico devuelve el uso; reintentar con el mismo request_id cobra UNA vez
  n := pg_temp.left_(b);
  foreach cat in array array['provider_down', 'provider_busy', 'timeout', 'invalid_output', 'bad_request', 'auth', 'no_credit', 'internal'] loop
    r := pg_temp.claim(b, 'evaluate_speaking', 'c5-' || cat);
    assert (r->>'ok')::boolean and pg_temp.left_(b) = n - 1, 'C5 ' || cat || ': reservado';
    perform pg_temp.done(r, 'failed', cat);
    assert pg_temp.left_(b) = n, 'C5 ' || cat || ': el fallo devuelve el uso';
  end loop;
  r := pg_temp.claim(b, 'evaluate_speaking', 'c5-provider_down');   -- reintento del primero
  assert (r->>'ok')::boolean and pg_temp.left_(b) = n - 1, 'C5: el reintento cobra una vez';
  perform pg_temp.done(r, 'ok');
  assert pg_temp.left_(b) = n - 1, 'C5: y no se devuelve al terminar bien';
  n := pg_temp.left_(b);
  -- liberada (nunca se llamó al proveedor)
  r := pg_temp.claim(b, 'carnet_correction', 'c5-rel');
  perform pg_temp.done(r, 'released');
  assert pg_temp.left_(b) = n, 'C5: liberada devuelve el uso';
  -- reserva colgada: la cierra el sistema
  r := pg_temp.claim(b, 'carnet_correction', 'c5-stale');
  assert pg_temp.left_(b) = n - 1, 'C5: reservada';
  update public.ai_usage_events set created_at = now() - interval '1 hour' where user_id = b and request_id = 'c5-stale';
  assert public._ai_reap_stale() >= 1, 'C5: el cron cierra la reserva colgada';
  assert pg_temp.left_(b) = n, 'C5: la reserva colgada devuelve el uso';
  -- cerrar dos veces no devuelve dos veces
  perform pg_temp.done(r, 'failed', 'internal');
  assert pg_temp.left_(b) = n, 'C5: finalizar de nuevo no devuelve otro uso';
  assert (select free_used from public.ai_credit_days where user_id = b) >= 0, 'C5: nunca negativo';
end $$;

-- ------------------------------------------------------------------ C6 · C7
do $$
declare c uuid := '00000000-0000-4000-8000-0000000d1503'; r jsonb; r2 jsonb; r3 jsonb;
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (c, 'authenticated', 'authenticated', 'd15-c@ouioui.invalid', '{"username":"Camille"}', now(), now());
  -- C6: una conversación = un crédito, aunque tenga muchos turnos (request_id distinto, misma operación)
  r := pg_temp.claim(c, 'conversation_turn', 'turn:1', 'conv:abc');
  assert (r->>'ok')::boolean and pg_temp.left_(c) = 4, 'C6: el primer turno cobra';
  perform pg_temp.done(r, 'ok');
  for i in 2..6 loop
    r := pg_temp.claim(c, 'conversation_turn', 'turn:' || i, 'conv:abc');
    assert (r->>'ok')::boolean and pg_temp.left_(c) = 4, 'C6: el turno ' || i || ' no vuelve a cobrar';
    perform pg_temp.done(r, 'ok');
  end loop;
  -- un turno posterior que falla no devuelve el crédito de la conversación
  r := pg_temp.claim(c, 'conversation_turn', 'turn:7', 'conv:abc');
  perform pg_temp.done(r, 'failed', 'provider_down');
  assert pg_temp.left_(c) = 4, 'C6: un turno tardío que falla no devuelve el crédito de la conversación';
  -- si el PRIMER turno falla, se devuelve y el siguiente intento vuelve a cobrar
  r := pg_temp.claim(c, 'scenario_conversation', 'turn:1', 'conv:def');
  assert pg_temp.left_(c) = 3, 'C6: cobra';
  perform pg_temp.done(r, 'failed', 'timeout');
  assert pg_temp.left_(c) = 4, 'C6: el primer turno fallido devuelve el crédito';
  r := pg_temp.claim(c, 'scenario_conversation', 'turn:1b', 'conv:def');
  assert (r->>'ok')::boolean and pg_temp.left_(c) = 3, 'C6: y el reintento lo cobra otra vez';
  perform pg_temp.done(r, 'ok');
  -- operaciones distintas = créditos distintos aunque sea la misma función
  r2 := pg_temp.claim(c, 'conversation_turn', 'turn:g1', 'conv:ghi');
  assert pg_temp.left_(c) = 2, 'C6: otra conversación cobra otro crédito';
  perform pg_temp.done(r2, 'ok');

  -- C7: internas = coste 0, aunque no quede nada
  r := pg_temp.claim(c, 'evaluate_writing', 'c7-a'); perform pg_temp.done(r, 'ok');
  r := pg_temp.claim(c, 'evaluate_writing', 'c7-b'); perform pg_temp.done(r, 'ok');
  assert pg_temp.left_(c) = 0, 'C7: saldo agotado';
  perform public._ai_grant_credit(c, 'promo', 'c7-extra', 3);
  for r3 in select pg_temp.claim(c, f, 'c7-' || f) from unnest(array['speech_transcription', 'conversation_summary', 'topic_suggestion']) f loop
    assert (r3->>'ok')::boolean, 'C7: función interna disponible sin saldo gratuito: ' || r3::text;
    perform pg_temp.done(r3, 'ok');
  end loop;
  assert (select sum(remaining) from public.ai_credit_grants where user_id = c) = 3, 'C7: las internas no gastan créditos extra';
  assert (select count(*) from public.ai_credit_spends where user_id = c and feature in
            ('speech_transcription', 'conversation_summary', 'topic_suggestion', 'tts_generation')) = 0, 'C7: ningún gasto interno';
  -- la conversación ya pagada sigue sin saldo
  r := pg_temp.claim(c, 'conversation_turn', 'turn:9', 'conv:abc');
  assert (r->>'ok')::boolean, 'C7: la conversación ya pagada continúa aunque el saldo gratuito sea 0';
  perform pg_temp.done(r, 'ok');
  assert (select sum(remaining) from public.ai_credit_grants where user_id = c) = 3, 'C7: y no consume extra';
  -- comprobación orientativa
  assert (public._ai_credit_check(c, 'evaluate_speaking', 'x1')->>'ok')::boolean, 'C7: con extra, la comprobación es ok';
  assert not (public._ai_credit_check(c, 'speech_transcription', 'x2')->>'required')::boolean, 'C7: transcribir no requiere crédito';
end $$;

-- ------------------------------------------------------------------ C8
do $$
declare d uuid := '00000000-0000-4000-8000-0000000d1504'; r jsonb; g jsonb; g2 jsonb;
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (d, 'authenticated', 'authenticated', 'd15-d@ouioui.invalid', '{"username":"Dominique"}', now(), now());
  g := public._ai_grant_credit(d, 'ad_reward', 'ssv-1', 1);
  g2 := public._ai_grant_credit(d, 'ad_reward', 'ssv-1', 1);   -- replay del mismo anuncio
  assert (g->>'granted')::boolean and not (g2->>'granted')::boolean, 'C8: el replay no concede dos veces';
  assert (public._ai_credit_state(d)->>'extra_remaining')::int = 1 and pg_temp.left_(d) = 6, 'C8: 5 + 1 extra';
  for i in 1..5 loop r := pg_temp.claim(d, 'evaluate_writing', 'c8-' || i); perform pg_temp.done(r, 'ok'); end loop;
  assert (public._ai_credit_state(d)->>'free_remaining')::int = 0 and (public._ai_credit_state(d)->>'extra_remaining')::int = 1,
    'C8: primero se gastan los gratuitos';
  r := pg_temp.claim(d, 'evaluate_writing', 'c8-6');
  assert (r->>'ok')::boolean and (public._ai_credit_state(d)->>'extra_remaining')::int = 0, 'C8: el sexto usa el extra';
  assert (select source from public.ai_credit_spends where user_id = d and op_key = 'c8-6') = 'extra', 'C8: gasto marcado como extra';
  perform pg_temp.done(r, 'failed', 'provider_down');
  assert (public._ai_credit_state(d)->>'extra_remaining')::int = 1 and (public._ai_credit_state(d)->>'free_remaining')::int = 0,
    'C8: el fallo devuelve el extra a su origen, no a los gratuitos';
  r := pg_temp.claim(d, 'evaluate_writing', 'c8-7'); perform pg_temp.done(r, 'ok');
  r := pg_temp.claim(d, 'evaluate_writing', 'c8-8');
  assert r->>'reason' = 'credits_exhausted', 'C8: agotados gratuitos y extra';
  -- caducado: no cuenta
  perform public._ai_grant_credit(d, 'promo', 'old', 1, now() - interval '1 minute');
  assert pg_temp.left_(d) = 0, 'C8: un crédito caducado no cuenta';
  -- el origen 'ad_reward' no se puede inventar con otro valor
  begin
    insert into public.ai_credit_grants (user_id, source, ref, amount, remaining) values (d, 'hack', 'z', 1, 1);
    assert false, 'C8: origen no permitido';
  exception when check_violation then null;
  end;
end $$;

-- ------------------------------------------------------------------ C9
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1501'; st jsonb; tz text := (select credit_reset_tz from public.ai_settings); r jsonb;
begin
  assert pg_temp.left_(a) = 0, 'C9: A sigue agotado hoy';
  st := public._ai_credit_state(a, now() + interval '1 day');
  assert (st->>'free_used')::int = 0 and (st->>'total_remaining')::int = 5, 'C9: mañana A vuelve a tener 5';
  assert ((public._ai_credit_resets_at())::timestamptz at time zone tz)::time = '00:00', 'C9: renueva a medianoche de ' || tz;
  assert public._ai_credit_resets_at() > now() and public._ai_credit_resets_at() <= now() + interval '25 hours', 'C9: dentro de las próximas 24-25 h';
  -- día nuevo de verdad: las filas de «hoy» pasan a ser de ayer
  update public.ai_credit_days set day = day - 1;
  assert pg_temp.left_(a) = 5, 'C9: con el día cambiado el cupo se reinicia';
  r := pg_temp.claim(a, 'evaluate_writing', 'c9-1');
  assert (r->>'ok')::boolean and pg_temp.left_(a) = 4, 'C9: y se vuelve a poder usar';
  perform pg_temp.done(r, 'ok');
  -- cambiar el cupo diario desde el servidor
  update public.ai_settings set daily_free_credits = 7;
  assert pg_temp.left_(a) = 6, 'C9: el límite diario se configura en el servidor';
  update public.ai_settings set daily_free_credits = 5;
end $$;

-- ------------------------------------------------------------------ C10
do $$
declare e uuid := '00000000-0000-4000-8000-0000000d1505'; r jsonb; n int;
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (e, 'authenticated', 'authenticated', 'd15-e@ouioui.invalid', '{"username":"Émile"}', now(), now());
  -- presupuesto global agotado: se rechaza SIN cobrar
  update public.ai_settings set max_requests_day = 0;
  r := pg_temp.claim(e, 'evaluate_writing', 'c10-1');
  assert r->>'reason' = 'global_limit' and pg_temp.left_(e) = 5, 'C10: límite global rechaza sin cobrar';
  update public.ai_settings set max_requests_day = null;
  -- cupo propio de la función (seguridad): rechaza sin cobrar
  update public.ai_features set per_day = 1 where feature = 'carnet_correction';
  r := pg_temp.claim(e, 'carnet_correction', 'c10-2'); perform pg_temp.done(r, 'ok');
  n := pg_temp.left_(e);
  r := pg_temp.claim(e, 'carnet_correction', 'c10-3');
  assert r->>'reason' = 'user_daily' and pg_temp.left_(e) = n, 'C10: el cupo por función sigue mandando y no cobra';
  update public.ai_features set per_day = 1000 where feature = 'carnet_correction';
  -- entrada demasiado grande
  r := public._ai_claim(e, 'evaluate_writing', 'c10-4', 999999, null, null, null);
  assert r->>'reason' = 'input_too_large' and pg_temp.left_(e) = n, 'C10: tamaño máximo sigue mandando y no cobra';
  -- interruptor de la función
  update public.ai_features set enabled = false where feature = 'deck_generation';
  r := pg_temp.claim(e, 'deck_generation', 'c10-5');
  assert r->>'reason' = 'feature_disabled' and pg_temp.left_(e) = n, 'C10: función apagada no cobra';
  update public.ai_features set enabled = true where feature = 'deck_generation';
  -- circuito
  update public.ai_settings set circuit_state = 'disabled';
  r := pg_temp.claim(e, 'evaluate_writing', 'c10-6');
  assert r->>'reason' = 'circuit_disabled' and pg_temp.left_(e) = n, 'C10: circuito apagado no cobra';
  update public.ai_settings set circuit_state = 'normal';
  -- concurrencia por usuario
  update public.ai_settings set max_concurrent_per_user = 1;
  r := pg_temp.claim(e, 'evaluate_writing', 'c10-7');
  assert (r->>'ok')::boolean, 'C10: primera reserva';
  assert pg_temp.claim(e, 'evaluate_speaking', 'c10-8')->>'reason' = 'too_many_concurrent' and pg_temp.left_(e) = n - 1,
    'C10: la concurrencia sigue mandando y no cobra';
  perform pg_temp.done(r, 'ok');
  update public.ai_settings set max_concurrent_per_user = 50;
  -- invariante: lo gastado hoy = filas cobradas
  assert (select coalesce(sum(free_used), 0) from public.ai_credit_days where user_id = e)
       = (select count(*) from public.ai_credit_spends where user_id = e and status = 'charged' and source = 'free'),
    'C10: invariante saldo = gastos cobrados';
end $$;

-- ------------------------------------------------------------------ C11 permisos
-- B gasta 1 hoy (tras el cambio de día de C9) y A gasta 3: cada uno debe ver SOLO lo suyo
do $$ declare r jsonb; begin
  r := pg_temp.claim('00000000-0000-4000-8000-0000000d1502', 'evaluate_writing', 'c11-b'); perform pg_temp.done(r, 'ok');
  for i in 1..3 loop r := pg_temp.claim('00000000-0000-4000-8000-0000000d1501', 'carnet_correction', 'c11-a' || i); perform pg_temp.done(r, 'ok'); end loop;
end $$;
create temp table t_c (k text primary key, v jsonb) on commit drop;
grant select, insert on t_c to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000d1502","role":"authenticated"}';
do $$
declare t text; r json;
begin
  foreach t in array array['ai_credit_days', 'ai_credit_grants', 'ai_credit_spends'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      assert false, 'C11: ' || t || ' legible por el alumno';
    exception when insufficient_privilege then null;
    end;
    begin
      execute format('delete from public.%I', t);
      assert false, 'C11: ' || t || ' modificable por el alumno';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public._ai_grant_credit('00000000-0000-4000-8000-0000000d1502', 'ad_reward', 'hack', 50);
    assert false, 'C11: el alumno se concedió créditos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._ai_claim('00000000-0000-4000-8000-0000000d1502', 'evaluate_writing', 'hack');
    assert false, 'C11: el alumno reservó directamente';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ai_settings set daily_free_credits = 100;
    assert false, 'C11: el alumno cambió el cupo';
  exception when insufficient_privilege then null;
  end;
  r := public.get_my_ai_credits();
  assert (r->>'daily_limit')::int = 5 and (r->>'free_remaining')::int = (r->>'total_remaining')::int, 'C11: ve su saldo';
  assert (r->>'free_remaining')::int = 4, 'C11: es el saldo de B (4), no el de A (que tiene 1)';
  assert not (r::jsonb ? 'user_id') and not (r::jsonb ? 'model') and not (r::jsonb ? 'tokens'), 'C11: nada técnico en la respuesta';
  assert (r->>'resets_at') is not null and (r->>'ads_enabled')::boolean = false, 'C11: hora de renovación y anuncios apagados';
end $$;
reset role;

-- ------------------------------------------------------------------ C12
do $$
declare d uuid := '00000000-0000-4000-8000-0000000d1504'; n int;
begin
  begin
    update public.ai_settings set credit_reset_tz = 'Mars/Olympus';
    assert false, 'C12: zona horaria inválida aceptada';
  exception when raise_exception then null;
  end;
  update public.ai_settings set credit_reset_tz = 'America/Mexico_City';
  assert pg_temp.left_(d) is not null, 'C12: otra zona válida funciona';
  update public.ai_settings set credit_reset_tz = 'Europe/Madrid';
  assert exists (select 1 from public.ai_credit_spends where user_id = d), 'C12: D tiene gastos';
  delete from auth.users where id = d;
  assert not exists (select 1 from public.ai_credit_spends where user_id = d)
     and not exists (select 1 from public.ai_credit_days where user_id = d)
     and not exists (select 1 from public.ai_credit_grants where user_id = d), 'C12: borrar la cuenta borra saldo, gastos y concesiones';
end $$;

select 'AI CREDITS TESTS PASSED' as result;
rollback;
