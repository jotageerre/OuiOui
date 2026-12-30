-- v18 · Corrección del canje de anuncios recompensados: el callback SSV de Google trae `ad_unit` con el ID NUMÉRICO de la unidad (p. ej. 6890358234),
-- no con el ID completo `ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX` que guarda la sesión. v17 comparaba cadenas completas y rechazaba todo callback legítimo
-- (`ad_unit_mismatch`, comprobado con un anuncio de prueba real el 2026-10-31). La validación sigue siendo ESTRICTA contra la unidad de la sesión:
--   · se acepta el ID completo idéntico, o
--   · el ID numérico (solo dígitos, 6-20) idéntico a la parte posterior a «/» de la unidad de la sesión.
-- Cualquier otro valor (nulo, vacío, con espacios, prefijos/sufijos, otro editor, otro número) sigue siendo `ad_unit_mismatch`.
-- No cambia firmas, permisos ni datos; solo la comparación. Las sesiones ya emitidas no se tocan.

create or replace function public._ai_ad_unit_matches(p_session_unit text, p_received text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    p_session_unit is not null and p_received is not null
    and (p_received = p_session_unit
         or (p_received ~ '^[0-9]{6,20}$' and p_received = split_part(p_session_unit, '/', 2))),
    false)
$$;

create or replace function public._ai_ad_redeem(p_session uuid, p_user_ref text, p_ad_unit text, p_transaction_id text, p_reward_amount int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.ai_settings; ses public.ai_ad_sessions; g jsonb; v_granted int; v_extra int; v_reason text; v_id bigint; v_reserved boolean;
begin
  select * into s from public.ai_settings where id = 1;
  if p_transaction_id is null or p_transaction_id !~ '^[A-Za-z0-9:_.-]{1,100}$' then
    insert into public.ai_ad_callbacks (session_id, result, reason) values (p_session, 'rejected', 'invalid_transaction');
    return jsonb_build_object('ok', false, 'granted', false, 'reason', 'invalid_transaction');
  end if;
  select * into ses from public.ai_ad_sessions where id = p_session for update;
  if ses.id is null then
    insert into public.ai_ad_callbacks (transaction_id, session_id, result, reason) values (p_transaction_id, p_session, 'rejected', 'unknown_session');
    return jsonb_build_object('ok', false, 'granted', false, 'reason', 'unknown_session');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-user:' || ses.user_id::text, 0));
  select * into ses from public.ai_ad_sessions where id = p_session;   -- relectura tras el candado

  -- Repetido: la misma transacción ya concedió su crédito → éxito idempotente, cero créditos nuevos
  if ses.status = 'granted' and ses.transaction_id = p_transaction_id then
    insert into public.ai_ad_callbacks (transaction_id, session_id, result) values (p_transaction_id, ses.id, 'duplicate');
    return jsonb_build_object('ok', true, 'granted', false, 'duplicate', true);
  end if;

  -- ¿La recompensa estaba RESERVADA al preparar el anuncio? (sesión vigente o recién caducada, dentro del margen)
  v_reserved := now() <= ses.expires_at + make_interval(mins => s.ad_late_grace_min);
  v_reason := case
    when ses.status = 'granted' then 'session_used'                              -- otra transacción sobre una sesión ya cobrada
    when ses.status = 'rejected' then 'session_rejected'
    when ses.user_ref <> p_user_ref then 'user_mismatch'
    when not public._ai_ad_unit_matches(ses.ad_unit, p_ad_unit) then 'ad_unit_mismatch'   -- v18: Google envía el ID NUMÉRICO
    when coalesce(p_reward_amount, 0) < 1 then 'bad_reward'
    when not v_reserved and now() > ses.created_at + make_interval(mins => s.ad_redeem_window_min) then 'too_late'
    else null end;
  -- Reservada → se concede SIN volver a discutir los topes (los garantizó _ai_ad_prepare bajo este mismo candado).
  -- Fuera del margen pero dentro del límite absoluto → solo si los topes lo permiten.
  if v_reason is null and not v_reserved then
    select count(*) into v_granted from public.ai_ad_sessions
    where user_id = ses.user_id and status = 'granted' and public._ai_credit_day(created_at) = public._ai_credit_day(ses.created_at);
    v_extra := (public._ai_extra_state(ses.user_id) ->> 'balance')::int;
    if v_granted >= s.rewarded_ads_daily_cap then v_reason := 'daily_cap';
    elsif v_extra >= s.extra_credit_max then v_reason := 'extra_cap'; end if;
  end if;
  if v_reason is not null then
    -- Solo los rechazos DEFINITIVOS (plazo y topes) cierran la sesión; uno incoherente (usuario, ad unit, recompensa) no quema la sesión legítima
    if ses.status in ('issued', 'expired') and v_reason in ('too_late', 'daily_cap', 'extra_cap') then
      update public.ai_ad_sessions set status = 'rejected' where id = ses.id;
    end if;
    insert into public.ai_ad_callbacks (transaction_id, session_id, result, reason) values (p_transaction_id, ses.id, 'rejected', v_reason);
    return jsonb_build_object('ok', false, 'granted', false, 'reason', v_reason);
  end if;

  -- Exactamente 1 crédito, idempotente por transaction_id (unique source+ref): un replay en otra sesión no concede dos veces
  g := public._ai_grant_credit(ses.user_id, 'ad_reward', p_transaction_id, 1, now() + make_interval(days => s.extra_credit_ttl_days));
  if not coalesce((g ->> 'granted')::boolean, false) then
    insert into public.ai_ad_callbacks (transaction_id, session_id, result, reason) values (p_transaction_id, ses.id, 'rejected', 'transaction_reused');
    return jsonb_build_object('ok', false, 'granted', false, 'reason', 'transaction_reused');
  end if;
  v_id := (g ->> 'grant_id')::bigint;
  update public.ai_ad_sessions set status = 'granted', transaction_id = p_transaction_id, granted_at = now(), grant_id = v_id where id = ses.id;
  insert into public.ai_ad_callbacks (transaction_id, session_id, result) values (p_transaction_id, ses.id, 'granted');
  return jsonb_build_object('ok', true, 'granted', true);
end; $$;

revoke all on function public._ai_ad_unit_matches(text, text) from public, anon, authenticated;
grant execute on function public._ai_ad_unit_matches(text, text) to service_role;
revoke all on function public._ai_ad_redeem(uuid, text, text, text, int) from public, anon, authenticated;
grant execute on function public._ai_ad_redeem(uuid, text, text, text, int) to service_role;
