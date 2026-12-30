-- =====================================================================
-- OuiOui · Test anuncios recompensados (iteración 15, fase 3) — una transacción con ROLLBACK y usuarios temporales
--   R1  nada se activa solo: interruptor apagado → sin sesión; sin ad unit → «no configurado»
--   E1  SOLO ADULTOS: edad desconocida / menor → sin sesión (decide el servidor); comprobación neutral que solo guarda la banda
--   R2  un anuncio validado = un crédito extra; el replay de la misma transacción no suma; el saldo gratuito no cambia
--   R3  recompensas falsas: usuario incorrecto, ad unit incorrecto, sesión inexistente, otra transacción sobre una sesión ya cobrada,
--       transacción reutilizada en otra sesión, recompensa 0, callback fuera de plazo
--   R4  tope diario (3) y saldo máximo (5), comprobados ANTES de enseñar el anuncio; callbacks fuera del margen respetan los topes
--   R9  GARANTÍA: ningún anuncio válido se queda sin recompensa (sesiones reservadas, topes cambiados después, saldo máximo, doble toque)
--   R10 presupuesto de IA agotado / circuito apagado: no se ofrece el anuncio; el extra no se gasta sin presupuesto
--   R5  caducidad (7 días) y orden de consumo: gratuitos primero, extra después; un fallo devuelve el extra
--   R6  reutilización de sesión, estado para la app, callbacks tardíos y desordenados
--   R7  permisos y RLS · R8 borrar la cuenta y retención
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000d1701', 'authenticated', 'authenticated', 'd17-a@ouioui.invalid', '{"username":"Aimé"}', now(), now()),
  ('00000000-0000-4000-8000-0000000d1702', 'authenticated', 'authenticated', 'd17-b@ouioui.invalid', '{"username":"Bérénice"}', now(), now());

update public.ai_model_allowlist set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null;
update public.ai_settings set max_requests_day = null, max_tokens_day = null, max_audio_seconds_day = null, max_cost_day = null,
  max_cost_month = null, max_tokens_per_user_day = null, max_audio_per_user_day = null, circuit_state = 'normal', breaker_open_until = null,
  max_concurrent_per_user = 50, breaker_failures = 1000, credits_enabled = true, rewarded_ads_enabled = false, rewarded_ads_test_mode = false,
  rewarded_ad_units = '{}'::jsonb, rewarded_ads_daily_cap = 3, extra_credit_max = 5, extra_credit_ttl_days = 7, ad_session_ttl_min = 15,
  ad_late_grace_min = 10, ad_redeem_window_min = 120;
update public.ai_features set per_minute = 1000, per_day = 1000;

create function pg_temp.claim(p_user uuid, p_feature text, p_rid text) returns jsonb language sql as
$$ select public._ai_claim(p_user, p_feature, p_rid, 10, null, null, null) $$;
create function pg_temp.done(p_claim jsonb, p_status text, p_cat text default null) returns jsonb language sql as
$$ select public._ai_finalize((p_claim->>'usage_id')::bigint, p_status, 50, 50, null, 100, 90, 1, p_cat) $$;
create function pg_temp.credits(p_user uuid) returns jsonb language sql as $$ select public._ai_credit_state(p_user) $$;
create function pg_temp.extra(p_user uuid) returns int language sql as $$ select (public._ai_extra_state(p_user)->>'balance')::int $$;
create function pg_temp.adult(p_user uuid) returns void language sql as
$$ insert into public.user_ad_eligibility (user_id, band) values (p_user, 'adult') on conflict (user_id) do update set band = 'adult' $$;
create function pg_temp.mk(p_user uuid, p_name text) returns void language plpgsql as $$
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (p_user, 'authenticated', 'authenticated', 'd17-' || substr(p_user::text, 33) || '@ouioui.invalid', json_build_object('username', p_name)::jsonb, now(), now());
  perform pg_temp.adult(p_user);
end; $$;
-- Prepara + canjea una sesión completa; devuelve el resultado del canje
create function pg_temp.watch(p_user uuid, p_tx text) returns jsonb language plpgsql as $$
declare p jsonb;
begin
  p := public._ai_ad_prepare(p_user, 'android', 'ref-' || p_user::text);
  if not (p->>'ok')::boolean then return p; end if;
  return public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || p_user::text, p->>'ad_unit', p_tx, 1);
end; $$;
-- Sesión «caducada pero aún reservada» (dentro del margen de 10 min)
create function pg_temp.expire_into_grace(p_session uuid) returns void language sql as
$$ update public.ai_ad_sessions set expires_at = now() - interval '1 minute' where id = p_session $$;

select pg_temp.adult('00000000-0000-4000-8000-0000000d1702');

-- ------------------------------------------------------------------ R1
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1701'; r jsonb;
begin
  r := public._ai_ad_prepare(a, 'android', 'ref-aaaaaaaa');
  assert r->>'reason' = 'ads_disabled', 'R1: con el interruptor apagado no hay sesión';
  assert not exists (select 1 from public.ai_ad_sessions), 'R1: no se creó nada';
  update public.ai_settings set rewarded_ads_enabled = true;
  assert public._ai_ad_prepare(a, 'android', 'ref-aaaaaaaa')->>'reason' = 'age_unknown', 'R1/E1: sin comprobación de edad no hay anuncios';
  perform pg_temp.adult(a);
  assert public._ai_ad_prepare(a, 'android', 'ref-aaaaaaaa')->>'reason' = 'not_configured', 'R1: sin ad unit configurada: no configurado (no se inventa ninguna)';
  assert public._ai_ad_prepare(a, 'windows', 'ref-aaaaaaaa')->>'reason' = 'invalid_request', 'R1: plataforma inválida';
end $$;

update public.ai_settings set rewarded_ads_enabled = true, rewarded_ad_units = '{"android":"ca-app-pub-1111111111111111/2222222222","ios":"ca-app-pub-1111111111111111/3333333333"}';

-- ------------------------------------------------------------------ E1 · solo adultos y comprobación neutral
do $$
declare g uuid := '00000000-0000-4000-8000-0000000d1710'; h uuid := '00000000-0000-4000-8000-0000000d1711'; y int := extract(year from now() at time zone 'utc')::int; v json;
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (g, 'authenticated', 'authenticated', 'd17-g@ouioui.invalid', '{"username":"Gaël"}', now(), now()),
    (h, 'authenticated', 'authenticated', 'd17-h@ouioui.invalid', '{"username":"Hélène"}', now(), now());
  assert public._ai_ad_prepare(g, 'android', 'ref-gggggggg')->>'reason' = 'age_unknown', 'E1: edad desconocida → sin sesión';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1710","role":"authenticated"}', true);
  v := public.get_my_ai_credits();
  assert v->>'ads_age' = 'unknown' and not (v->>'can_watch_ad')::boolean and v->>'ad_block_reason' = 'age_unknown', 'E1: la app ve edad desconocida';
  assert public.set_my_age_band(y - 30)->>'band' = 'adult', 'E1: nacido hace 30 años → adulto';
  perform set_config('request.jwt.claims', '', true);
  assert (public._ai_ad_prepare(g, 'android', 'ref-gggggggg')->>'ok')::boolean, 'E1: adulto → sesión emitida';
  assert (select array_agg(column_name::text order by column_name) from information_schema.columns where table_name = 'user_ad_eligibility')
         = array['band', 'checked_at', 'user_id'], 'E1: solo banda y fecha de comprobación (ni año ni fecha de nacimiento)';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1710","role":"authenticated"}', true);
  assert public.set_my_age_band(y - 5)->>'band' = 'adult', 'E1: un adulto no cambia de banda';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1711","role":"authenticated"}', true);
  assert public.set_my_age_band(y - 12)->>'band' = 'not_adult', 'E1: menor → no adulto';
  assert public.set_my_age_band(y - 40)->>'band' = 'not_adult' and not (public.set_my_age_band(y - 40)->>'changed')::boolean, 'E1: no se puede reintentar con otra edad';
  assert public.set_my_age_band(y - 18)->>'band' = 'not_adult', 'E1: quien cumple 18 este año cuenta como no adulto (prudencia)';
  assert public.get_my_ai_credits()->>'ads_age' = 'not_adult', 'E1: la app lo sabe (para no ofrecer nada)';
  perform set_config('request.jwt.claims', '', true);
  assert public._ai_ad_prepare(h, 'android', 'ref-hhhhhhhh')->>'reason' = 'age_not_adult', 'E1: menor → _ai_ad_prepare lo rechaza (comprobación en el servidor)';
  assert not exists (select 1 from public.ai_ad_sessions where user_id = h), 'E1: ninguna sesión para un menor';
  assert (pg_temp.credits(h)->>'free_remaining')::int = 5 and (pg_temp.claim(h, 'evaluate_writing', 'e1-h')->>'ok')::boolean, 'E1: los 5 usos gratuitos no dependen de la edad';
  update public.user_ad_eligibility set checked_at = now() - interval '366 days' where user_id = h;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1711","role":"authenticated"}', true);
  assert public.set_my_age_band(y - 30)->>'band' = 'adult', 'E1: pasado un año se puede volver a comprobar';
  begin perform public.set_my_age_band(y + 1); assert false, 'E1: año futuro aceptado'; exception when raise_exception then null; end;
  begin perform public.set_my_age_band(1850); assert false, 'E1: año imposible aceptado'; exception when raise_exception then null; end;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------------------ R2
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1701'; p jsonb; r jsonb;
begin
  assert (pg_temp.credits(a)->>'free_remaining')::int = 5, 'R2: 5 gratuitos de partida';
  p := public._ai_ad_prepare(a, 'android', 'ref-' || a::text);
  assert (p->>'ok')::boolean and p->>'nonce' is not null and (p->>'ads_left')::int = 3, 'R2: sesión emitida, quedan 3 anuncios';
  assert p->>'ad_unit' = 'ca-app-pub-1111111111111111/2222222222', 'R2: ad unit del servidor (no del cliente)';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, p->>'ad_unit', 'tx-0001', 1);
  assert (r->>'granted')::boolean and pg_temp.extra(a) = 1, 'R2: un anuncio validado = 1 crédito extra';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, p->>'ad_unit', 'tx-0001', 1);
  assert (r->>'ok')::boolean and (r->>'duplicate')::boolean and not (r->>'granted')::boolean and pg_temp.extra(a) = 1, 'R2: callback duplicado = 0 créditos adicionales';
  assert (pg_temp.credits(a)->>'free_remaining')::int = 5 and (pg_temp.credits(a)->>'total_remaining')::int = 6, 'R2: los 5 gratuitos se conservan; total 6';
  assert (select count(*) from public.ai_credit_grants where user_id = a and source = 'ad_reward') = 1, 'R2: un único registro de crédito';
  assert (select expires_at from public.ai_credit_grants where user_id = a) between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', 'R2: caduca a los 7 días';
  assert (select count(*) from public.ai_ad_callbacks where result = 'granted') = 1 and (select count(*) from public.ai_ad_callbacks where result = 'duplicate') = 1, 'R2: auditoría';
end $$;

-- ------------------------------------------------------------------ R3 recompensas falsas
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1701'; b uuid := '00000000-0000-4000-8000-0000000d1702'; p jsonb; p2 jsonb; r jsonb; n0 int := pg_temp.extra(a);
begin
  p := public._ai_ad_prepare(a, 'android', 'ref-' || a::text);
  assert (p->>'ok')::boolean, 'R3: nueva sesión de A';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || b::text, p->>'ad_unit', 'tx-bad1', 1)->>'reason' = 'user_mismatch', 'R3: usuario incorrecto rechazado';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, 'ca-app-pub-9999999999999999/0000000000', 'tx-bad2', 1)->>'reason' = 'ad_unit_mismatch', 'R3: ad unit incorrecta rechazada';
  assert public._ai_ad_redeem(gen_random_uuid(), 'ref-' || a::text, p->>'ad_unit', 'tx-bad3', 1)->>'reason' = 'unknown_session', 'R3: sesión inexistente rechazada';
  assert pg_temp.extra(a) = n0, 'R3: ninguna recompensa falsa concedió créditos';
  p2 := public._ai_ad_prepare(a, 'android', 'ref-' || a::text);
  assert (p2->>'ok')::boolean and p2->>'nonce' = p->>'nonce', 'R3: tras rechazos incoherentes la sesión legítima sigue abierta';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, p->>'ad_unit', 'tx-bad4', 0)->>'reason' = 'bad_reward', 'R3: recompensa 0 rechazada';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, p->>'ad_unit', 'tx-0002', 1);
  assert (r->>'granted')::boolean and pg_temp.extra(a) = n0 + 1, 'R3: el canje bueno sí funciona';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, p->>'ad_unit', 'tx-0003', 1)->>'reason' = 'session_used', 'R3: una sesión no cobra dos veces con transacciones distintas';
  p2 := public._ai_ad_prepare(a, 'android', 'ref-' || a::text);
  assert public._ai_ad_redeem((p2->>'nonce')::uuid, 'ref-' || a::text, p2->>'ad_unit', 'tx-0002', 1)->>'reason' = 'transaction_reused', 'R3: transacción reutilizada en otra sesión rechazada';
  assert pg_temp.extra(a) = n0 + 1, 'R3: sigue +1';
  p2 := public._ai_ad_prepare(b, 'android', 'ref-' || b::text);
  update public.ai_ad_sessions set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours 45 minutes' where id = (p2->>'nonce')::uuid;
  assert public._ai_ad_redeem((p2->>'nonce')::uuid, 'ref-' || b::text, p2->>'ad_unit', 'tx-late', 1)->>'reason' = 'too_late', 'R3: callback fuera del límite absoluto rechazado';
  assert pg_temp.extra(b) = 0, 'R3: B sin créditos';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || a::text, p->>'ad_unit', '!!', 1)->>'reason' = 'invalid_transaction', 'R3: transaction_id inválido';
end $$;

-- ------------------------------------------------------------------ R4 topes
do $$
declare c uuid := '00000000-0000-4000-8000-0000000d1703'; r jsonb; p jsonb;
begin
  perform pg_temp.mk(c, 'Camille');
  for i in 1..3 loop
    r := pg_temp.watch(c, 'tx-c' || i);
    assert (r->>'granted')::boolean, 'R4: anuncio ' || i || ' concedido';
  end loop;
  assert pg_temp.extra(c) = 3, 'R4: 3 créditos extra';
  p := public._ai_ad_prepare(c, 'android', 'ref-' || c::text);
  assert p->>'reason' = 'daily_cap' and (p->>'ads_left')::int = 0, 'R4: el 4.º anuncio ni se ofrece (tope diario 3)';
  assert (select count(*) from public.ai_ad_sessions where user_id = c) = 3, 'R4: sin sesión nueva';
  update public.ai_ad_sessions set created_at = created_at - interval '1 day' where user_id = c;
  update public.ai_credit_days set day = day - 1 where user_id = c;
  p := public._ai_ad_prepare(c, 'android', 'ref-' || c::text);
  assert (p->>'ok')::boolean, 'R4: con el día nuevo vuelven los 3 anuncios';
  update public.ai_settings set extra_credit_max = 4;
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || c::text, p->>'ad_unit', 'tx-c4', 1);
  assert (r->>'granted')::boolean and pg_temp.extra(c) = 4, 'R4: llega al máximo (4)';
  assert public._ai_ad_prepare(c, 'android', 'ref-' || c::text)->>'reason' = 'extra_cap', 'R4: con el saldo máximo no se ofrece otro anuncio (no se pierde ninguna recompensa)';
  update public.ai_settings set extra_credit_max = 50;
end $$;

do $$
declare d uuid := '00000000-0000-4000-8000-0000000d1704'; ids uuid[] := array[]::uuid[]; s uuid; r jsonb; n int := 0;
begin
  perform pg_temp.mk(d, 'Dominique');
  for i in 1..5 loop
    insert into public.ai_ad_sessions (user_id, user_ref, ad_unit, status, expires_at)
    values (d, 'ref-' || d::text, 'ca-app-pub-1111111111111111/2222222222', 'expired', now() - interval '1 hour') returning id into s;
    ids := ids || s;
  end loop;
  for i in reverse 5..1 loop
    r := public._ai_ad_redeem(ids[i], 'ref-' || d::text, 'ca-app-pub-1111111111111111/2222222222', 'tx-d' || i, 1);
    if (r->>'granted')::boolean then n := n + 1; end if;
  end loop;
  assert n = 3 and pg_temp.extra(d) = 3, 'R4: callbacks fuera del margen y desordenados: nunca más de 3 al día (' || n || ')';
  assert (select count(*) from public.ai_ad_callbacks where reason = 'daily_cap') = 2, 'R4: los 2 sobrantes quedan registrados como daily_cap';
end $$;

-- ------------------------------------------------------------------ R9 garantía de recompensa
do $$
declare k uuid := '00000000-0000-4000-8000-0000000d1712'; m uuid := '00000000-0000-4000-8000-0000000d1713'; s1 jsonb; s2 jsonb; s3 jsonb; n int := 0; r jsonb;
begin
  update public.ai_settings set extra_credit_max = 5, rewarded_ads_daily_cap = 3;
  perform pg_temp.mk(k, 'Karim'); perform pg_temp.mk(m, 'Marie');
  s1 := public._ai_ad_prepare(k, 'android', 'ref-' || k::text);
  assert public._ai_ad_prepare(k, 'android', 'ref-' || k::text)->>'nonce' = s1->>'nonce' and public._ai_ad_outstanding(k) = 1, 'R9: doble toque = una reserva';
  perform pg_temp.expire_into_grace((s1->>'nonce')::uuid);
  s2 := public._ai_ad_prepare(k, 'android', 'ref-' || k::text);
  assert (s2->>'ok')::boolean and s2->>'nonce' <> s1->>'nonce', 'R9: 2.ª sesión';
  perform pg_temp.expire_into_grace((s2->>'nonce')::uuid);
  s3 := public._ai_ad_prepare(k, 'android', 'ref-' || k::text);
  assert (s3->>'ok')::boolean, 'R9: 3.ª sesión';
  perform pg_temp.expire_into_grace((s3->>'nonce')::uuid);
  assert public._ai_ad_prepare(k, 'android', 'ref-' || k::text)->>'reason' = 'daily_cap', 'R9: 3 reservadas (caducadas pero con margen) = tope: no se ofrece un 4.º anuncio';
  -- el tope baja DESPUÉS de enseñar los anuncios: las recompensas reservadas se honran
  update public.ai_settings set rewarded_ads_daily_cap = 1, extra_credit_max = 1;
  r := public._ai_ad_redeem((s3->>'nonce')::uuid, 'ref-' || k::text, s3->>'ad_unit', 'tx-k3', 1); if (r->>'granted')::boolean then n := n + 1; end if;
  r := public._ai_ad_redeem((s1->>'nonce')::uuid, 'ref-' || k::text, s1->>'ad_unit', 'tx-k1', 1); if (r->>'granted')::boolean then n := n + 1; end if;
  r := public._ai_ad_redeem((s2->>'nonce')::uuid, 'ref-' || k::text, s2->>'ad_unit', 'tx-k2', 1); if (r->>'granted')::boolean then n := n + 1; end if;
  assert n = 3 and pg_temp.extra(k) = 3, 'R9: las 3 recompensas reservadas se conceden aunque el tope haya bajado después (' || n || ')';
  update public.ai_settings set rewarded_ads_daily_cap = 3, extra_credit_max = 5;

  update public.ai_settings set extra_credit_max = 2;
  s1 := public._ai_ad_prepare(m, 'android', 'ref-' || m::text);
  perform pg_temp.expire_into_grace((s1->>'nonce')::uuid);
  s2 := public._ai_ad_prepare(m, 'android', 'ref-' || m::text);
  assert (s2->>'ok')::boolean, 'R9: 2.ª reserva con saldo máximo 2';
  perform pg_temp.expire_into_grace((s2->>'nonce')::uuid);
  assert public._ai_ad_prepare(m, 'android', 'ref-' || m::text)->>'reason' = 'extra_cap', 'R9: sin hueco en el saldo no se ofrece anuncio';
  r := public._ai_ad_redeem((s1->>'nonce')::uuid, 'ref-' || m::text, s1->>'ad_unit', 'tx-m1', 1);
  assert (r->>'granted')::boolean, 'R9: 1.ª reserva cobrada';
  r := public._ai_ad_redeem((s2->>'nonce')::uuid, 'ref-' || m::text, s2->>'ad_unit', 'tx-m2', 1);
  assert (r->>'granted')::boolean, 'R9: 2.ª reserva cobrada';
  assert pg_temp.extra(m) = 2, 'R9: el saldo queda en el máximo (2), sin pasarse';
  update public.ai_settings set extra_credit_max = 5;
  assert public._ai_ad_outstanding(k) = 0, 'R9: lo ya cobrado no ocupa reservas';
end $$;

-- ------------------------------------------------------------------ R10 presupuesto de IA
do $$
declare z uuid := '00000000-0000-4000-8000-0000000d1714'; p jsonb; v json;
begin
  perform pg_temp.mk(z, 'Zoé');
  insert into public.ai_counters (day, scope) values ((now() at time zone 'utc')::date, 'global') on conflict do nothing;
  update public.ai_settings set max_requests_day = 0;
  p := public._ai_ad_prepare(z, 'android', 'ref-' || z::text);
  assert p->>'reason' = 'ai_unavailable' and not exists (select 1 from public.ai_ad_sessions where user_id = z), 'R10: sin presupuesto de IA no se ofrece el anuncio';
  assert public._ai_claim(z, 'evaluate_writing', 'z-1', 10, null, null, null)->>'reason' = 'global_limit', 'R10: y la IA tampoco atiende';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1714","role":"authenticated"}', true);
  v := public.get_my_ai_credits();
  assert v->>'ad_block_reason' = 'ai_unavailable' and not (v->>'can_watch_ad')::boolean and (v->>'free_remaining')::int = 5, 'R10: la app no lo ofrece y los 5 gratuitos siguen intactos';
  perform set_config('request.jwt.claims', '', true);
  update public.ai_settings set max_requests_day = null, max_cost_month = 0;
  assert public._ai_ad_prepare(z, 'android', 'ref-' || z::text)->>'reason' = 'ai_unavailable', 'R10: tope mensual de coste agotado → no se ofrece';
  update public.ai_settings set max_cost_month = null, circuit_state = 'disabled';
  assert public._ai_ad_prepare(z, 'android', 'ref-' || z::text)->>'reason' = 'ai_unavailable', 'R10: circuito apagado → no se ofrece';
  update public.ai_settings set circuit_state = 'normal';
  assert (public._ai_ad_prepare(z, 'android', 'ref-' || z::text)->>'ok')::boolean, 'R10: con la IA disponible, sí';
end $$;

-- ------------------------------------------------------------------ R5 consumo
do $$
declare e uuid := '00000000-0000-4000-8000-0000000d1705'; c jsonb; i int;
begin
  perform pg_temp.mk(e, 'Émile');
  perform pg_temp.watch(e, 'tx-e1');
  assert (pg_temp.credits(e)->>'total_remaining')::int = 6, 'R5: 5 gratuitos + 1 extra';
  for i in 1..5 loop c := pg_temp.claim(e, 'evaluate_writing', 'e-' || i); perform pg_temp.done(c, 'ok'); end loop;
  assert (pg_temp.credits(e)->>'free_remaining')::int = 0 and pg_temp.extra(e) = 1, 'R5: primero se gastan los gratuitos; el extra intacto';
  c := pg_temp.claim(e, 'evaluate_writing', 'e-6');
  assert (c->>'ok')::boolean and pg_temp.extra(e) = 0, 'R5: el 6.º uso gasta el extra';
  perform pg_temp.done(c, 'failed', 'provider_down');
  assert pg_temp.extra(e) = 1 and (pg_temp.credits(e)->>'free_remaining')::int = 0, 'R5: un fallo técnico devuelve el extra a su origen';
  insert into public.ai_counters (day, scope) values ((now() at time zone 'utc')::date, 'global') on conflict do nothing;
  update public.ai_settings set max_requests_day = 0;
  c := pg_temp.claim(e, 'evaluate_writing', 'e-7');
  assert c->>'reason' = 'global_limit' and pg_temp.extra(e) = 1, 'R5: sin presupuesto de IA no se gasta el extra';
  update public.ai_settings set max_requests_day = null;
  update public.ai_credit_grants set expires_at = now() - interval '1 minute' where user_id = e;
  assert pg_temp.extra(e) = 0 and (pg_temp.credits(e)->>'total_remaining')::int = 0, 'R5: el crédito caducado no cuenta';
  assert (select ex from (select public._ai_credit_check(e, 'evaluate_writing', 'zz')->>'ok' ex) q) = 'false', 'R5: sin saldo la comprobación orientativa dice no';
end $$;

-- ------------------------------------------------------------------ R6 reutilización y estado para la app
update public.ai_settings set extra_credit_max = 5, rewarded_ads_daily_cap = 3;
do $$
declare f uuid := '00000000-0000-4000-8000-0000000d1706'; p1 jsonb; p2 jsonb; v json;
begin
  perform pg_temp.mk(f, 'Fanny');
  p1 := public._ai_ad_prepare(f, 'android', 'ref-' || f::text);
  p2 := public._ai_ad_prepare(f, 'android', 'ref-' || f::text);
  assert p1->>'nonce' = p2->>'nonce' and (select count(*) from public.ai_ad_sessions where user_id = f) = 1, 'R6: doble toque = mismo nonce, una sola sesión';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1706","role":"authenticated"}', true);
  v := public.get_my_ai_credits();
  assert (v->>'ads_pending')::int = 1 and (v->>'can_watch_ad')::boolean and (v->>'ads_left')::int = 3 and (v->>'ads_daily_cap')::int = 3
     and (v->>'extra_max')::int = 5 and (v->>'extra_ttl_days')::int = 7 and (v->>'enabled')::boolean and v->>'ads_age' = 'adult', 'R6: la app ve anuncios pendientes, restantes, tope, máximo, caducidad y edad';
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.expire_into_grace((p1->>'nonce')::uuid);
  p2 := public._ai_ad_prepare(f, 'android', 'ref-' || f::text);
  assert p2->>'nonce' <> p1->>'nonce', 'R6: una sesión caducada no se reutiliza (se emite otra)';
  assert (public._ai_ad_redeem((p1->>'nonce')::uuid, 'ref-' || f::text, p1->>'ad_unit', 'tx-f1', 1)->>'granted')::boolean, 'R6: callback tardío (dentro del margen) aceptado';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000d1706","role":"authenticated"}', true);
  v := public.get_my_ai_credits();
  assert (v->>'extra_remaining')::int = 1 and v->>'extra_expires_at' is not null and (v->>'ads_watched_today')::int = 1, 'R6: el saldo extra y su caducidad aparecen tras el canje';
  perform set_config('request.jwt.claims', '', true);
  update public.ai_settings set rewarded_ads_enabled = false;
  assert (public._ai_ad_redeem((p2->>'nonce')::uuid, 'ref-' || f::text, p2->>'ad_unit', 'tx-f2', 1)->>'granted')::boolean, 'R6: apagar los anuncios no quita una recompensa ya ganada';
  assert public._ai_ad_prepare(f, 'android', 'ref-' || f::text)->>'reason' = 'ads_disabled', 'R6: pero no se ofrecen más';
  update public.ai_settings set rewarded_ads_enabled = true;
end $$;

-- ------------------------------------------------------------------ R11 (v18) formato del ad_unit en el callback de Google
do $$
declare g uuid := '00000000-0000-4000-8000-0000000d1791'; h uuid := '00000000-0000-4000-8000-0000000d1792'; i uuid := '00000000-0000-4000-8000-0000000d1793';
        y uuid := '00000000-0000-4000-8000-0000000d1794';
        p jsonb; r jsonb; v text; bad text[] := array['', ' ', 'abc', '2222222222x', 'x2222222222', ' 2222222222', '2222222222 ', '02222222222', '12222222222',
          '222222222', '/2222222222', '2222222222/', '1234567890', 'ca-app-pub-9999999999999999/2222222222', 'ca-app-pub-1111111111111111/9999999999',
          'ca-app-pub-1111111111111111/2222222222 ', '22222222222222222222222', '2222222222;--'];
begin
  assert public._ai_ad_unit_matches('ca-app-pub-1111111111111111/2222222222', '2222222222'), 'R11: ID numérico correcto';
  assert public._ai_ad_unit_matches('ca-app-pub-1111111111111111/2222222222', 'ca-app-pub-1111111111111111/2222222222'), 'R11: ID completo correcto';
  assert not public._ai_ad_unit_matches('ca-app-pub-1111111111111111/2222222222', null), 'R11: recibido nulo nunca coincide';
  assert not public._ai_ad_unit_matches(null, '2222222222'), 'R11: unidad de sesión nula nunca coincide';
  -- I · ID completo (compatibilidad)
  perform pg_temp.mk(i, 'Irène'); perform pg_temp.adult(i);
  p := public._ai_ad_prepare(i, 'android', 'ref-' || i::text);
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || i::text, p->>'ad_unit', 'tx-i1', 1);
  assert (r->>'granted')::boolean, 'R11: el ID completo sigue funcionando';
  assert pg_temp.extra(i) = 1, 'R11: 1 crédito con el ID completo';
  -- H · valores incorrectos o malformados: ninguno concede ni quema la sesión; después el ID numérico correcto sí
  perform pg_temp.mk(h, 'Hugo'); perform pg_temp.adult(h);
  p := public._ai_ad_prepare(h, 'android', 'ref-' || h::text);
  foreach v in array bad loop
    r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || h::text, v, 'tx-h-' || md5(v), 1);
    assert r->>'reason' = 'ad_unit_mismatch', 'R11: rechazado «' || v || '»';
    assert not (r->>'granted')::boolean, 'R11: no concede «' || v || '»';
  end loop;
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || h::text, null, 'tx-h-null', 1);
  assert r->>'reason' = 'ad_unit_mismatch', 'R11: ad_unit nulo rechazado';
  assert pg_temp.extra(h) = 0, 'R11: sin crédito tras los rechazos';
  assert (select status from public.ai_ad_sessions where id = (p->>'nonce')::uuid) = 'issued', 'R11: la sesión legítima sigue viva';
  assert (select count(*) from public.ai_ad_callbacks where session_id = (p->>'nonce')::uuid and reason = 'ad_unit_mismatch') = array_length(bad, 1) + 1, 'R11: cada rechazo queda auditado';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || h::text, '2222222222', 'tx-h-ok', 1);
  assert (r->>'granted')::boolean, 'R11: el ID numérico correcto concede';
  assert pg_temp.extra(h) = 1, 'R11: exactamente 1 crédito con el ID numérico';
  -- G · misma transacción repetida, y otra transacción sobre la sesión ya cobrada (lo que haría el botón «Test URL» de AdMob)
  perform pg_temp.mk(g, 'Gaëlle'); perform pg_temp.adult(g);
  p := public._ai_ad_prepare(g, 'android', 'ref-' || g::text);
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || g::text, '2222222222', 'tx-g1', 1);
  assert (r->>'granted')::boolean and pg_temp.extra(g) = 1, 'R11: G concede 1';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || g::text, '2222222222', 'tx-g1', 1);
  assert (r->>'ok')::boolean and (r->>'duplicate')::boolean and not (r->>'granted')::boolean, 'R11: misma transacción repetida = duplicado';
  assert pg_temp.extra(g) = 1, 'R11: el duplicado no suma créditos';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || g::text, '2222222222', 'tx-g2', 1);
  assert r->>'reason' = 'session_used', 'R11: otra transacción sobre la misma sesión se rechaza';
  assert pg_temp.extra(g) = 1, 'R11: no cobra otra vez';
  r := public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-' || g::text, 'ca-app-pub-1111111111111111/2222222222', 'tx-g1', 1);
  assert (r->>'duplicate')::boolean and pg_temp.extra(g) = 1, 'R11: la repetición con el ID completo también es idempotente';
  assert (select count(*) from public.ai_credit_grants where user_id = g and source = 'ad_reward') = 1, 'R11: un único crédito en total';
  -- usuario, nonce, recompensa y transacción siguen validándose con el ID correcto
  perform pg_temp.mk(y, 'Yann'); perform pg_temp.adult(y);
  p := public._ai_ad_prepare(y, 'android', 'ref-yann');
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-otro', '2222222222', 'tx-y1', 1)->>'reason' = 'user_mismatch', 'R11: usuario incorrecto sigue rechazado';
  assert public._ai_ad_redeem(gen_random_uuid(), 'ref-yann', '2222222222', 'tx-y2', 1)->>'reason' = 'unknown_session', 'R11: nonce desconocido sigue rechazado';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-yann', '2222222222', 'tx-y3', 0)->>'reason' = 'bad_reward', 'R11: recompensa 0 sigue rechazada';
  assert public._ai_ad_redeem((p->>'nonce')::uuid, 'ref-yann', '2222222222', '!!', 1)->>'reason' = 'invalid_transaction', 'R11: transacción inválida sigue rechazada';
  assert pg_temp.extra(y) = 0, 'R11: ningún rechazo concedió nada';
end $$;

-- ------------------------------------------------------------------ R7 permisos
create temp table t_ad (k text primary key) on commit drop;
grant select, insert on t_ad to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000d1702","role":"authenticated"}';
do $$
declare t text; v json;
begin
  foreach t in array array['ai_ad_sessions', 'ai_ad_callbacks', 'user_ad_eligibility'] loop
    begin execute format('select 1 from public.%I limit 1', t); assert false, 'R7: ' || t || ' legible'; exception when insufficient_privilege then null; end;
    begin execute format('delete from public.%I', t); assert false, 'R7: ' || t || ' modificable'; exception when insufficient_privilege then null; end;
  end loop;
  begin insert into public.user_ad_eligibility (user_id, band) values ('00000000-0000-4000-8000-0000000d1702', 'adult'); assert false, 'R7: se declaró adulto sin pasar por el servidor'; exception when insufficient_privilege then null; end;
  begin perform public._ai_ad_prepare('00000000-0000-4000-8000-0000000d1702', 'android', 'ref-xxxxxxxx'); assert false, 'R7: preparó desde la app'; exception when insufficient_privilege then null; end;
  begin perform public._ai_ad_redeem(gen_random_uuid(), 'a', 'b', 'c', 1); assert false, 'R7: canjeó desde la app'; exception when insufficient_privilege then null; end;
  begin perform public._ai_ad_unit_matches('a', 'b'); assert false, 'R7: usó el comparador desde la app'; exception when insufficient_privilege then null; end;
  begin perform public._ai_grant_credit('00000000-0000-4000-8000-0000000d1702', 'ad_reward', 'hack', 5); assert false, 'R7: concedió créditos'; exception when insufficient_privilege then null; end;
  begin insert into public.ai_credit_grants (user_id, source, ref, amount, remaining) values ('00000000-0000-4000-8000-0000000d1702', 'ad_reward', 'x', 1, 1); assert false, 'R7: insertó un crédito'; exception when insufficient_privilege then null; end;
  begin update public.ai_settings set rewarded_ads_daily_cap = 99; assert false, 'R7: cambió los topes'; exception when insufficient_privilege then null; end;
  v := public.get_my_ai_credits();
  assert (v->>'extra_remaining')::int = 0 and (v->>'ads_watched_today')::int = 0, 'R7: B ve solo lo suyo (nada de A)';
  assert not (v::jsonb ? 'ad_unit') and not (v::jsonb ? 'user_ref') and not (v::jsonb ? 'rewarded_ad_units'), 'R7: la respuesta no filtra ad units ni seudónimos';
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.get_my_ai_credits(); assert false, 'R7: anónimo leyó el saldo'; exception when insufficient_privilege then null; end;
  begin perform public.set_my_age_band(1980); assert false, 'R7: anónimo respondió la edad'; exception when insufficient_privilege then null; end;
  begin perform public._ai_ad_prepare('00000000-0000-4000-8000-0000000d1702', 'android', 'ref-xxxxxxxx'); assert false, 'R7: anónimo preparó'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ------------------------------------------------------------------ R8
do $$
declare a uuid := '00000000-0000-4000-8000-0000000d1701';
begin
  assert exists (select 1 from public.ai_ad_sessions where user_id = a) and exists (select 1 from public.user_ad_eligibility where user_id = a), 'R8: A tiene sesiones y banda';
  insert into public.ai_ad_sessions (user_id, user_ref, ad_unit, status, expires_at, created_at)
  values (a, 'ref-aaaaaaaa', 'ca-app-pub-1111111111111111/2222222222', 'expired', now(), now() - interval '90 days');
  insert into public.ai_ad_callbacks (result, reason, received_at) values ('rejected', 'old', now() - interval '90 days');
  assert public._purge_ad_records() >= 2, 'R8: la retención borra lo de más de 60 días';
  assert not exists (select 1 from public.ai_ad_callbacks where reason = 'old'), 'R8: callback antiguo borrado';
  delete from auth.users where id = a;
  assert not exists (select 1 from public.ai_ad_sessions where user_id = a) and not exists (select 1 from public.ai_credit_grants where user_id = a)
     and not exists (select 1 from public.user_ad_eligibility where user_id = a), 'R8: borrar la cuenta borra sesiones, créditos y banda de edad';
end $$;

select 'REWARDED ADS TESTS PASSED' as result;
rollback;
