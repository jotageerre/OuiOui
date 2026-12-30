-- =====================================================================
-- OuiOui · Test AI Gateway (iteración 13) — todo en una transacción con ROLLBACK y usuarios temporales
--   G1  registro de funciones y allowlist de modelos (un modelo fuera de la lista no se puede configurar)
--   G2  función desconocida y request_id inválido
--   G3  reserva correcta: modelo decidido por el servidor; la tabla de uso no tiene columnas de contenido
--   G4  uso real + coste (tarifa) + contadores reconciliados
--   G5  idempotencia: misma petición en curso → in_progress; ya hecha → duplicate (no se cobra dos veces)
--   G6  límite por minuto · G7 cupo diario (un fallo del proveedor no gasta cupo) · G8 tokens por usuario y día
--   G9  presupuesto global: peticiones, tokens, audio y coste (y coste NULL sin tarifa no bloquea)
--   G10 umbrales WARNING/CRITICAL/STOP (CRITICAL: solo funciones esenciales) y registro del cruce
--   G11 circuito NORMAL / DEGRADED / DISABLED y circuito automático por fallos del proveedor
--   G12 interruptor por función y por política · G13 entrada demasiado grande · G14 concurrencia por usuario
--   G15 abuso → bloqueo temporal (nunca permanente) · G16 reservas colgadas · G17 liberar devuelve todo
--   G18 RLS: el alumno no lee ni toca uso, configuración, precios ni contadores; get_my_ai_allowance solo lo suyo
--   G19 borrar la cuenta borra su uso · G20 exportación con su metadata · G21 analítica: 2 eventos nuevos
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000d1301', 'authenticated', 'authenticated', 'd13-a@ouioui.invalid', '{"username":"Aimé"}', now(), now()),
  ('00000000-0000-4000-8000-0000000d1302', 'authenticated', 'authenticated', 'd13-b@ouioui.invalid', '{"username":"Bérénice"}', now(), now());

-- Aislar de los límites reales: sin presupuesto de modelo y con margen global (se ajusta en cada prueba)
update public.ai_model_allowlist set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null;
update public.ai_settings set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null, max_cost_day = null,
  max_cost_month = null, max_tokens_per_user_day = null, max_audio_per_user_day = null, circuit_state = 'normal', breaker_open_until = null,
  credits_enabled = false;   -- esta suite prueba el Gateway sin el cupo diario compartido (lo cubre ai_credits); producción lo tiene activo

-- ------------------------------------------------------------------ G1–G5
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000d1301';
  r jsonb; r2 jsonb; v_id bigint; e public.ai_usage_events; g0 public.ai_counters; g1 public.ai_counters; bad text;
begin
  -- G1
  assert (select count(*) from public.ai_features) = 13, 'G1: 13 funciones registradas';
  assert not exists (select 1 from public.ai_features f left join public.ai_model_allowlist m using (provider, model, kind) where m.model is null),
    'G1: todo modelo configurado está en la allowlist';
  begin
    update public.ai_features set model = 'modelo-x' where feature = 'conversation_turn';
    assert false, 'G1: se pudo poner un modelo fuera de la allowlist';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.ai_features set model = 'whisper-large-v3' where feature = 'conversation_turn';   -- STT en una función de texto
    assert false, 'G1: se pudo poner un modelo de otro tipo';
  exception when foreign_key_violation then null;
  end;

  -- G2
  assert public._ai_claim(a, 'inventada', 'x1')->>'reason' = 'unknown_feature', 'G2: función desconocida';
  assert public._ai_claim(a, 'conversation_turn', 'mal id con espacios')->>'reason' = 'invalid_request', 'G2: request_id inválido';
  assert public._ai_claim(gen_random_uuid(), 'conversation_turn', 'x2')->>'reason' = 'unauthorized', 'G2: usuario inexistente';

  -- G3
  select * into g0 from public.ai_counters where day = (now() at time zone 'utc')::date and scope = 'global';
  r := public._ai_claim(a, 'conversation_turn', 'conv:1', 120);
  assert (r->>'ok')::boolean, 'G3: reserva aceptada: ' || r::text;
  assert r->>'model' = 'openai/gpt-oss-120b' and r->>'provider' = 'groq', 'G3: el modelo lo decide el servidor';
  assert (r->>'timeout_ms')::int = 20000 and (r->>'max_retries')::int = 1, 'G3: timeout y reintentos de la configuración';
  v_id := (r->>'usage_id')::bigint;
  select * into e from public.ai_usage_events where id = v_id;
  assert e.status = 'reserved' and e.reserved_tokens = 1200 and e.input_size = 120, 'G3: reserva con lo esperado';
  select string_agg(column_name, ',') into bad from information_schema.columns
  where table_schema = 'public' and table_name = 'ai_usage_events'
    and column_name ~* '(prompt|response|text|transcript|content|message|audio_url|email|token$|access|refresh|answer)';
  assert bad is null, 'G3/G21: columnas de contenido en ai_usage_events: ' || bad;

  -- G4
  r2 := public._ai_finalize(v_id, 'ok', 1000, 500, null, 900, 700, 1, null, 12);
  select * into e from public.ai_usage_events where id = v_id;
  assert e.status = 'ok' and e.total_tokens = 1500 and e.claim_ms = 12, 'G4: tokens reales guardados';
  assert e.estimated_cost = 0.00045, 'G4: coste con la tarifa (1000×0,15 + 500×0,60)/1e6: ' || coalesce(e.estimated_cost::text, 'null');
  select * into g1 from public.ai_counters where day = (now() at time zone 'utc')::date and scope = 'global';
  assert g1.requests = coalesce(g0.requests, 0) + 1 and g1.tokens = coalesce(g0.tokens, 0) + 1500, 'G4: global reconciliado con el uso real';
  assert (select tokens from public.ai_user_counters where user_id = a and feature = 'conversation_turn') = 1500, 'G4: usuario reconciliado';
  assert public._ai_finalize(v_id, 'ok', 1, 1, null, 1, 1, 1, null)->>'reason' = 'not_reserved', 'G4: cerrar dos veces no cuenta dos veces';

  -- G5
  assert public._ai_claim(a, 'conversation_turn', 'conv:1')->>'reason' = 'duplicate', 'G5: petición ya hecha → duplicate';
  r := public._ai_claim(a, 'evaluate_writing', 'writing:abc', 800);
  assert public._ai_claim(a, 'evaluate_writing', 'writing:abc', 800)->>'reason' = 'in_progress', 'G5: doble «Corregir» → in_progress';
  assert (select count(*) from public.ai_usage_events where user_id = a and request_id = 'writing:abc') = 1, 'G5: una sola fila (un solo cobro)';
  perform public._ai_finalize((r->>'usage_id')::bigint, 'failed', null, null, null, 100, 90, 1, 'provider_down');
  r := public._ai_claim(a, 'evaluate_writing', 'writing:abc', 800);
  assert (r->>'ok')::boolean, 'G5: tras un fallo se puede reintentar la misma corrección';
  perform public._ai_finalize((r->>'usage_id')::bigint, 'released', null, null, null, null, null, 0, null);
end $$;

-- ------------------------------------------------------------------ G6–G8
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1301'; b uuid := '00000000-0000-4000-8000-0000000d1302'; r jsonb; i int;
begin
  -- G6: 2 por minuto
  update public.ai_features set per_minute = 2, per_day = 100 where feature = 'carnet_correction';
  for i in 1..2 loop
    r := public._ai_claim(b, 'carnet_correction', 'carnet:' || i, 50);
    assert (r->>'ok')::boolean, 'G6: dentro del ritmo';
    perform public._ai_finalize((r->>'usage_id')::bigint, 'ok', 100, 100, null, 10, 9, 1, null);
  end loop;
  r := public._ai_claim(b, 'carnet_correction', 'carnet:3', 50);
  assert r->>'reason' = 'user_rate' and (r->>'retry_after_s')::int between 1 and 60, 'G6: 3.ª en el mismo minuto → user_rate: ' || r::text;
  assert (public._ai_claim(a, 'carnet_correction', 'carnet:a1', 50)->>'ok')::boolean, 'G6: el límite de B no afecta a A';

  -- G7: 3 al día; un fallo del proveedor no gasta cupo
  update public.ai_features set per_minute = 100, per_day = 3 where feature = 'practice_generation';
  r := public._ai_claim(b, 'practice_generation', 'p:1');
  perform public._ai_finalize((r->>'usage_id')::bigint, 'failed', null, null, null, 10, 9, 1, 'provider_busy');
  for i in 2..4 loop
    r := public._ai_claim(b, 'practice_generation', 'p:' || i);
    assert (r->>'ok')::boolean, 'G7: dentro del cupo (el fallo anterior no contó): ' || i;
    perform public._ai_finalize((r->>'usage_id')::bigint, 'ok', 10, 10, null, 10, 9, 1, null);
  end loop;
  assert public._ai_claim(b, 'practice_generation', 'p:5')->>'reason' = 'user_daily', 'G7: 4.ª correcta del día → user_daily';

  -- G8: tokens por usuario y día
  update public.ai_settings set max_tokens_per_user_day = 5000;
  r := public._ai_claim(b, 'evaluate_speaking', 's:1');                        -- reserva 2500
  perform public._ai_finalize((r->>'usage_id')::bigint, 'ok', 3000, 1000, null, 10, 9, 1, null);
  assert public._ai_claim(b, 'evaluate_speaking', 's:2')->>'reason' = 'user_tokens_daily', 'G8: tope de tokens del usuario';
  update public.ai_settings set max_tokens_per_user_day = null;
end $$;

-- ------------------------------------------------------------------ G9–G10
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000d1301'; r jsonb; v_req int; v_tok bigint; v_aud numeric; v_cost numeric;
  v_day date := (now() at time zone 'utc')::date;
begin
  select requests, tokens, audio_seconds, cost into v_req, v_tok, v_aud, v_cost from public.ai_counters where day = v_day and scope = 'global';
  -- G9 peticiones
  update public.ai_settings set max_requests_day = v_req + 1;
  r := public._ai_claim(a, 'conversation_turn', 'g:req1', 10);      -- esencial: al 100 % (≥ CRITICAL) aún pasa
  assert (r->>'ok')::boolean, 'G9: la última petición del día cabe: ' || r::text;
  assert public._ai_claim(a, 'conversation_turn', 'g:req2', 10)->>'reason' = 'global_limit', 'G9: global de peticiones';
  perform public._ai_finalize((r->>'usage_id')::bigint, 'released', null, null, null, null, null, 0, null);
  update public.ai_settings set max_requests_day = null;
  -- G9 tokens
  select tokens into v_tok from public.ai_counters where day = v_day and scope = 'global';
  update public.ai_settings set max_tokens_day = v_tok + 1000;                -- topic_suggestion reserva 1200
  assert public._ai_claim(a, 'topic_suggestion', 'g:tok')->>'reason' = 'global_limit', 'G9: global de tokens';
  update public.ai_settings set max_tokens_day = null;
  -- G9 audio (la transcripción no consume tokens: el tope de tokens no la bloquea)
  update public.ai_settings set max_tokens_day = 0;
  select audio_seconds into v_aud from public.ai_counters where day = v_day and scope = 'global';
  r := public._ai_claim(a, 'speech_transcription', 'g:aud1', 100000);
  assert (r->>'ok')::boolean, 'G9: STT no se bloquea por tokens: ' || r::text;
  perform public._ai_finalize((r->>'usage_id')::bigint, 'ok', null, null, 6.7, 400, 380, 1, null);
  assert (select audio_seconds from public.ai_usage_events where id = (r->>'usage_id')::bigint) = 6.7
     and (select total_tokens from public.ai_usage_events where id = (r->>'usage_id')::bigint) is null, 'G9: audio real y sin tokens inventados';
  assert abs((select estimated_cost from public.ai_usage_events where id = (r->>'usage_id')::bigint) - 10.0 / 3600 * 0.111) < 1e-9,
    'G9: Whisper factura un mínimo de 10 s';
  select audio_seconds into v_aud from public.ai_counters where day = v_day and scope = 'global';
  update public.ai_settings set max_tokens_day = null, max_audio_seconds_day = (v_aud + 10)::int;   -- STT reserva 15 s
  assert public._ai_claim(a, 'speech_transcription', 'g:aud2', 100000)->>'reason' = 'global_limit', 'G9: global de audio';
  update public.ai_settings set max_audio_seconds_day = null;
  -- G9 coste (opcional): bloquea un modelo con tarifa; uno sin tarifa (coste NULL) no
  select cost into v_cost from public.ai_counters where day = v_day and scope = 'global';
  update public.ai_settings set max_cost_day = v_cost + 0.0001;
  assert public._ai_claim(a, 'deck_generation', 'g:cost1')->>'reason' = 'global_limit', 'G9: presupuesto de coste';
  update public.ai_features set model = 'openai/gpt-oss-20b' where feature = 'deck_generation';   -- sin tarifa
  r := public._ai_claim(a, 'deck_generation', 'g:cost2');
  assert (r->>'ok')::boolean, 'G9: sin tarifa (coste NULL) la cuota de coste no bloquea';
  assert r->>'model' = 'openai/gpt-oss-20b', 'G29: cambio de modelo en servidor (dentro de la allowlist) sin build';
  perform public._ai_finalize((r->>'usage_id')::bigint, 'ok', 100, 100, null, 10, 9, 1, null);
  assert (select estimated_cost from public.ai_usage_events where id = (r->>'usage_id')::bigint) is null, 'G9: coste NULL sin tarifa';
  update public.ai_features set model = 'openai/gpt-oss-120b' where feature = 'deck_generation';
  update public.ai_settings set max_cost_day = null;

  -- G10 umbrales: con el 95 % usado, CRITICAL bloquea lo no esencial y deja lo esencial
  select requests into v_req from public.ai_counters where day = v_day and scope = 'global';
  update public.ai_settings set max_requests_day = ceil((v_req + 1) / 0.95)::int;
  assert public._ai_claim(a, 'deck_generation', 'g:crit1')->>'reason' = 'global_degraded', 'G10: CRITICAL bloquea lo no esencial';
  r := public._ai_claim(a, 'evaluate_writing', 'g:crit2', 100);
  assert (r->>'ok')::boolean and r->>'budget_level' = 'critical', 'G10: lo esencial sigue en CRITICAL: ' || r::text;
  perform public._ai_finalize((r->>'usage_id')::bigint, 'released', null, null, null, null, null, 0, null);
  assert exists (select 1 from public.ai_threshold_events where day = v_day and scope = 'global' and dimension = 'requests_day' and level = 'critical'),
    'G10: cruce registrado';
  update public.ai_settings set warning_pct = 50, critical_pct = 99, stop_pct = 99.5;
  r := public._ai_claim(a, 'deck_generation', 'g:crit3');
  assert (r->>'ok')::boolean and r->>'budget_level' = 'warning', 'G10: umbrales configurables (CRITICAL al 99 %): ' || r::text;
  perform public._ai_finalize((r->>'usage_id')::bigint, 'released', null, null, null, null, null, 0, null);
  update public.ai_settings set warning_pct = 70, critical_pct = 90, stop_pct = 100, max_requests_day = null;
end $$;

-- ------------------------------------------------------------------ G11–G17
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000d1301'; b uuid := '00000000-0000-4000-8000-0000000d1302'; r jsonb; i int; v_id bigint;
  v_day date := (now() at time zone 'utc')::date; v_before int;
begin
  -- limpiar reservas abiertas de pruebas anteriores
  update public.ai_usage_events set status = 'released' where user_id in (a, b) and status = 'reserved';
  -- G11 circuito
  update public.ai_settings set circuit_state = 'degraded';
  assert public._ai_claim(a, 'deck_generation', 'c:1')->>'reason' = 'degraded', 'G11: DEGRADED bloquea lo no esencial';
  r := public._ai_claim(a, 'conversation_turn', 'c:2', 10);
  assert (r->>'ok')::boolean, 'G11: DEGRADED deja lo esencial';
  perform public._ai_finalize((r->>'usage_id')::bigint, 'released', null, null, null, null, null, 0, null);
  update public.ai_settings set circuit_state = 'disabled';
  assert public._ai_claim(a, 'conversation_turn', 'c:3', 10)->>'reason' = 'circuit_disabled', 'G11: DISABLED bloquea todo';
  update public.ai_settings set circuit_state = 'normal';
  -- circuito automático: 5 fallos «proveedor caído» en la ventana → abierto
  update public.ai_features set per_minute = 100, per_day = 100 where feature = 'conversation_turn';
  update public.ai_settings set max_concurrent_per_user = 10;
  for i in 1..5 loop
    r := public._ai_claim(b, 'conversation_turn', 'down:' || i, 10);
    perform public._ai_finalize((r->>'usage_id')::bigint, 'failed', null, null, null, 30000, 30000, 1, case when i % 2 = 0 then 'timeout' else 'provider_down' end);
  end loop;
  assert (select breaker_open_until > now() from public.ai_settings), 'G11: circuito abierto tras 5 fallos';
  r := public._ai_claim(a, 'conversation_turn', 'down:a', 10);
  assert r->>'reason' = 'breaker_open' and (r->>'retry_after_s')::int > 0, 'G11: nadie llama al proveedor caído: ' || r::text;
  update public.ai_settings set breaker_open_until = now() - interval '1 second';
  assert (public._ai_claim(a, 'conversation_turn', 'down:a2', 10)->>'ok')::boolean, 'G11: pasado el enfriamiento vuelve NORMAL';
  update public.ai_usage_events set status = 'released' where user_id = a and request_id = 'down:a2';
  delete from public.ai_usage_events where user_id = b and request_id like 'down:%';   -- que no reabran el circuito

  -- G12 interruptor por función y por política
  update public.ai_features set enabled = false where feature = 'conversation_turn';
  assert public._ai_claim(a, 'conversation_turn', 'k:1', 10)->>'reason' = 'feature_disabled', 'G12: kill switch';
  update public.ai_features set enabled = true where feature = 'conversation_turn';
  insert into public.ai_user_state (user_id, policy) values (b, 'zz_test');
  insert into public.ai_policy_limits (policy, feature, enabled) values ('zz_test', 'evaluate_writing', false);
  assert public._ai_claim(b, 'evaluate_writing', 'k:2', 10)->>'reason' = 'feature_disabled', 'G12: política propia (solo ese usuario)';
  r := public._ai_claim(a, 'evaluate_writing', 'k:3', 10);
  assert (r->>'ok')::boolean, 'G12: los demás siguen en default';
  perform public._ai_finalize((r->>'usage_id')::bigint, 'released', null, null, null, null, null, 0, null);

  -- G13 entrada demasiado grande (Écrire 4000, Conversation 400, audio en bytes)
  assert public._ai_claim(a, 'evaluate_writing', 'big:1', 4001)->>'reason' = 'input_too_large', 'G13: Écrire > 4000';
  assert public._ai_claim(a, 'conversation_turn', 'big:2', 401)->>'reason' = 'input_too_large', 'G13: Conversation > 400';
  assert public._ai_claim(a, 'speech_transcription', 'big:3', 5000000)->>'reason' = 'input_too_large', 'G13: audio > 4 MB';

  -- G14 concurrencia (3 abiertas por usuario)
  update public.ai_settings set max_concurrent_per_user = 3;
  update public.ai_features set per_minute = 100 where feature = 'carnet_correction';
  for i in 1..3 loop
    assert (public._ai_claim(a, 'carnet_correction', 'cc:' || i, 10)->>'ok')::boolean, 'G14: concurrentes permitidas';
  end loop;
  assert public._ai_claim(a, 'conversation_turn', 'cc:4', 10)->>'reason' = 'too_many_concurrent', 'G14: 4.ª simultánea';

  -- G16 reservas colgadas: se cierran solas (fallo 'stale') y devuelven lo reservado
  update public.ai_usage_events set created_at = now() - interval '10 minutes' where user_id = a and request_id like 'cc:%';
  select requests into v_before from public.ai_user_counters where user_id = a and feature = 'carnet_correction' and day = v_day;
  r := public._ai_claim(a, 'conversation_turn', 'cc:5', 10);
  assert (r->>'ok')::boolean, 'G16: las colgadas ya no bloquean: ' || r::text;
  assert (select count(*) from public.ai_usage_events where user_id = a and request_id like 'cc:_' and request_id <> 'cc:5'
          and status = 'failed' and provider_error_category = 'stale') = 3, 'G16: cerradas como stale';
  assert (select requests from public.ai_user_counters where user_id = a and feature = 'carnet_correction' and day = v_day) = v_before - 3,
    'G16: no gastan el cupo del alumno';
  update public.ai_usage_events set created_at = now() - interval '10 minutes' where id = (r->>'usage_id')::bigint;
  assert public._ai_reap_stale() >= 1, 'G16: el cron cierra las de todos';

  -- G17 liberar devuelve petición y tokens
  select requests into v_before from public.ai_counters where day = v_day and scope = 'global';
  r := public._ai_claim(a, 'conversation_turn', 'rel:1', 10);
  v_id := (r->>'usage_id')::bigint;
  perform public._ai_finalize(v_id, 'released', null, null, null, null, null, 0, null);
  assert (select requests from public.ai_counters where day = v_day and scope = 'global') = v_before, 'G17: liberada = no cuenta';

  -- G15 abuso: 20 rechazos por ritmo en 10 min → bloqueo temporal
  update public.ai_features set per_minute = 1 where feature = 'topic_suggestion';
  r := public._ai_claim(a, 'topic_suggestion', 'ab:0');
  perform public._ai_finalize((r->>'usage_id')::bigint, 'ok', 1, 1, null, 1, 1, 1, null);
  for i in 1..20 loop perform public._ai_claim(a, 'topic_suggestion', 'ab:' || i); end loop;
  assert (select abuse_state from public.ai_user_state where user_id = a) = 'temp_blocked', 'G15: bloqueo temporal';
  r := public._ai_claim(a, 'evaluate_writing', 'ab:w', 10);
  assert r->>'reason' = 'abuse_blocked' and (r->>'retry_after_s')::int > 0, 'G15: bloqueado en todas las funciones';
  assert exists (select 1 from public.security_events where user_id = a and event = 'ai_temp_blocked'), 'G15: evento de seguridad';
  update public.ai_user_state set blocked_until = now() - interval '1 second' where user_id = a;
  perform public._ai_reap_stale();
  assert (select abuse_state from public.ai_user_state where user_id = a) = 'suspicious', 'G15: nunca bloqueo permanente';
  assert (public._ai_claim(a, 'evaluate_writing', 'ab:w2', 10)->>'ok')::boolean, 'G15: vuelve a poder usarlo';
end $$;

-- ------------------------------------------------------------------ G18 RLS / permisos
create temp table t_ai (k text primary key, v jsonb) on commit drop;
grant select, insert on t_ai to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000d1302","role":"authenticated"}';
do $$
declare t text; r json;
begin
  foreach t in array array['ai_usage_events', 'ai_features', 'ai_pricing', 'ai_settings', 'ai_counters', 'ai_user_counters',
                           'ai_user_state', 'ai_model_allowlist', 'ai_policy_limits', 'ai_threshold_events', 'ai_usage_report_daily',
                           'ai_usage_report_top_users'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      assert false, 'G18: ' || t || ' legible por el alumno';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    update public.ai_features set per_day = 9999;
    assert false, 'G18: el alumno cambió la configuración';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ai_pricing set input_per_m = 0;
    assert false, 'G18: el alumno cambió precios';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ai_settings set circuit_state = 'normal', max_requests_day = 999999;
    assert false, 'G18: el alumno cambió presupuestos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._ai_claim('00000000-0000-4000-8000-0000000d1302', 'conversation_turn', 'hack', 1);
    assert false, 'G18: el alumno llamó a _ai_claim';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._ai_finalize(1, 'ok', 0, 0, 0, 0, 0, 0, null);
    assert false, 'G18: el alumno llamó a _ai_finalize';
  exception when insufficient_privilege then null;
  end;
  r := public.get_my_ai_allowance();
  insert into t_ai values ('b', r::jsonb);
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000d1301","role":"authenticated"}';
do $$ begin insert into t_ai values ('a', public.get_my_ai_allowance()::jsonb); end $$;
reset role;
do $$
declare va jsonb := (select v from t_ai where k = 'a'); vb jsonb := (select v from t_ai where k = 'b');
begin
  assert (select (x->>'used')::int from jsonb_array_elements(vb) x where x->>'feature' = 'carnet_correction') = 2, 'G18: B ve su uso';
  assert (select (x->>'used')::int from jsonb_array_elements(va) x where x->>'feature' = 'carnet_correction') = 1
     and (select (x->>'used')::int from jsonb_array_elements(va) x where x->>'feature' = 'practice_generation') = 0,
    'G18: A solo ve lo suyo (no el uso de B): ' || va::text;
  assert not (va::text ~* '(model|provider|price|tokens|budget)'), 'G18: sin modelos, precios ni tokens para el alumno';
end $$;
set local role anon;
do $$ begin
  perform public.get_my_ai_allowance();
  assert false, 'G18: anónimo';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ------------------------------------------------------------------ G20 exportación · G19 borrado · G21 analítica
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000d1301","role":"authenticated"}';
do $$ begin insert into t_ai values ('export', public.export_my_data()::jsonb); end $$;
reset role;
do $$
declare x jsonb := (select v->'ai_usage' from t_ai where k = 'export');
begin
  assert jsonb_array_length(x) > 0, 'G20: la exportación incluye el uso de IA del alumno';
  assert not (x::text ~* '(d13-b|input_per_m|max_tokens_day|budget|"model")'), 'G20: sin datos de otros, precios ni presupuestos';
end $$;
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1301'; b uuid := '00000000-0000-4000-8000-0000000d1302';
begin
  delete from auth.users where id = a;
  assert (select count(*) from public.ai_usage_events where user_id = a) + (select count(*) from public.ai_user_counters where user_id = a)
       + (select count(*) from public.ai_user_state where user_id = a) = 0, 'G19: el uso de IA del alumno borrado desaparece';
  assert (select count(*) from public.ai_usage_events where user_id = b) > 0, 'G19: el de B sigue';
  insert into public.product_events (event, props) values ('ai_limit_shown', '{"reason":"daily_limit"}'), ('ai_unavailable_shown', '{}');
end $$;

select 'AI GATEWAY TESTS PASSED' as result;
rollback;
