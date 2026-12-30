-- =====================================================================
-- OuiOui · Iteración 15 · Fase 3 · Anuncios recompensados (AdMob) → créditos extra de IA (2026-10-31)
--
-- NADA se activa con esta migración: ai_settings.rewarded_ads_enabled sigue en false (interruptor global) y no hay ad units
-- configuradas. Reutiliza las tablas de créditos de la v15 (ai_credit_grants, _ai_grant_credit, consumo «gratuitos primero»).
--
-- Flujo seguro (el cliente NUNCA concede nada):
--   1. ads-prepare (Edge Function, con sesión) → _ai_ad_prepare: el servidor comprueba interruptor, EDAD, presupuesto de IA, tope diario y saldo
--      máximo, y emite una SESIÓN con un nonce (uuid). El cliente lo pasa a AdMob como customData; user_id de AdMob = seudónimo (user_ref).
--   2. Google llama a ads-ssv (público, sin JWT) con la verificación del lado del servidor (SSV) firmada con ECDSA. La Edge Function
--      valida la firma con las claves públicas oficiales de Google y llama a _ai_ad_redeem.
--   3. _ai_ad_redeem comprueba sesión, seudónimo, ad unit, recompensa y plazo, y concede EXACTAMENTE 1 crédito con _ai_grant_credit
--      (idempotente por transaction_id: un replay no concede dos veces).
--   4. La app lee el saldo con get_my_ai_credits() (ahora con la información de anuncios) hasta que el servidor confirme.
--
-- Reglas (configurables en ai_settings):
--   · rewarded_ads_daily_cap = 3 anuncios recompensados por usuario y día (día de credit_reset_tz).
--   · extra_credit_max = 5 créditos extra acumulables; extra_credit_ttl_days = 7 (caducan; la app informa de la fecha).
--   · Los créditos extra se gastan DESPUÉS de los 5 gratuitos diarios (v15) y se devuelven a su origen si la IA falla.
--   · ad_session_ttl_min = 15 (validez de la sesión para empezar a ver el anuncio), ad_late_grace_min = 10 (margen tras caducar en el que la
--     recompensa sigue RESERVADA) y ad_redeem_window_min = 120 (límite absoluto de un callback; Google reintenta solo 5 veces a 1 s, así que
--     un callback legítimo llega en segundos).
--   · SOLO ADULTOS (18+): los anuncios solo se ofrecen a quien ha respondido a una comprobación de edad neutral y resulta adulta. Menores y edad
--     desconocida: sin anuncios. Se decide aquí, en el servidor (_ai_ad_prepare), no en la interfaz. No se guarda la fecha de nacimiento ni el
--     año: solo la banda («adult» / «not_adult») y cuándo se comprobó. La edad NO se deduce del consentimiento UMP.
--   · GARANTÍA DE RECOMPENSA: _ai_ad_prepare cuenta como ocupadas las sesiones vigentes y las recién caducadas (margen) para el tope diario y el
--     saldo máximo, y solo hay una sesión vigente por usuario. Así, cuando se enseña un anuncio, su recompensa ya está reservada y _ai_ad_redeem
--     la concede sin volver a discutir los topes (ni siquiera con peticiones simultáneas: todo bajo el mismo candado por usuario). Tampoco se
--     ofrece un anuncio si la IA no puede atender (circuito apagado o presupuesto del día/mes agotado): el crédito no serviría de nada.
-- Las tablas nuevas no tienen políticas ni permisos para la app (RLS activada). Borrar la cuenta borra sus sesiones y su banda (cascade).
-- @expect-change: get_my_ai_credits
-- =====================================================================
begin;

alter table public.ai_settings
  add column if not exists rewarded_ads_daily_cap int not null default 3 check (rewarded_ads_daily_cap between 0 and 20),
  add column if not exists extra_credit_max int not null default 5 check (extra_credit_max between 0 and 50),
  add column if not exists extra_credit_ttl_days int not null default 7 check (extra_credit_ttl_days between 1 and 90),
  add column if not exists ad_session_ttl_min int not null default 15 check (ad_session_ttl_min between 1 and 120),
  add column if not exists ad_late_grace_min int not null default 10 check (ad_late_grace_min between 0 and 120),
  add column if not exists ad_redeem_window_min int not null default 120 check (ad_redeem_window_min between 5 and 1440),
  -- modo de pruebas: usa las ad units de PRUEBA de Google (solo para desarrollo; nunca en producción abierta)
  add column if not exists rewarded_ads_test_mode boolean not null default false,
  -- { "android": "ca-app-pub-…/…", "ios": "ca-app-pub-…/…" }: las ad units reales, solo en el servidor
  add column if not exists rewarded_ad_units jsonb not null default '{}'::jsonb check (jsonb_typeof(rewarded_ad_units) = 'object');

create table if not exists public.ai_ad_sessions (
  id             uuid primary key default gen_random_uuid(),   -- el nonce que viaja como customData
  user_id        uuid not null references auth.users (id) on delete cascade,
  user_ref       text not null check (char_length(user_ref) between 8 and 128),   -- seudónimo enviado a AdMob como user_id
  ad_unit        text not null check (char_length(ad_unit) between 10 and 80),
  status         text not null default 'issued' check (status in ('issued', 'granted', 'expired', 'rejected')),
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  transaction_id text unique check (transaction_id ~ '^[A-Za-z0-9:_.-]{1,100}$'),
  granted_at     timestamptz,
  grant_id       bigint references public.ai_credit_grants (id) on delete set null
);
create index if not exists ai_ad_sessions_user_day on public.ai_ad_sessions (user_id, created_at desc);

-- Auditoría de callbacks (sin datos personales): qué transacción llegó y qué se decidió
create table if not exists public.ai_ad_callbacks (
  id             bigint generated always as identity primary key,
  received_at    timestamptz not null default now(),
  transaction_id text,
  session_id     uuid,
  result         text not null check (result in ('granted', 'duplicate', 'rejected')),
  reason         text
);
create index if not exists ai_ad_callbacks_time on public.ai_ad_callbacks (received_at desc);

-- Comprobación de edad neutral: SOLO la banda. Sin fecha ni año de nacimiento. La escribe únicamente set_my_age_band (la app no accede a la tabla).
create table if not exists public.user_ad_eligibility (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  band       text not null check (band in ('adult', 'not_adult')),
  checked_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['ai_ad_sessions', 'ai_ad_callbacks', 'user_ad_eligibility'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ saldo extra y utilidades
/** Créditos extra vigentes del usuario y el primero en caducar. */
create or replace function public._ai_extra_state(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('balance', coalesce(sum(remaining), 0)::int, 'expires_at', min(expires_at))
  from public.ai_credit_grants where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now());
$$;

/** ¿Puede la IA atender ahora? false si el circuito está apagado o se agotó el presupuesto global (peticiones, tokens, coste del día o del mes). */
create or replace function public._ai_ad_budget_exhausted()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare s public.ai_settings; g public.ai_counters; v_month numeric;
begin
  select * into s from public.ai_settings where id = 1;
  if s.circuit_state = 'disabled' then return true; end if;
  select * into g from public.ai_counters where day = (now() at time zone 'utc')::date and scope = 'global';
  if g.day is not null and ((s.max_requests_day is not null and g.requests >= s.max_requests_day)
                         or (s.max_tokens_day is not null and g.tokens >= s.max_tokens_day)
                         or (s.max_cost_day is not null and g.cost >= s.max_cost_day)) then
    return true;
  end if;
  if s.max_cost_month is not null then
    select coalesce(sum(cost), 0) into v_month from public.ai_counters where scope = 'global' and day >= date_trunc('month', now())::date;
    if v_month >= s.max_cost_month then return true; end if;
  end if;
  return false;
end; $$;

/** Sesiones OCUPADAS: vigentes + recién caducadas (todavía dentro del margen en el que su recompensa sigue reservada). */
create or replace function public._ai_ad_outstanding(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.ai_ad_sessions s, public.ai_settings c
  where c.id = 1 and s.user_id = p_user and s.status in ('issued', 'expired') and s.expires_at > now() - make_interval(mins => c.ad_late_grace_min);
$$;

-- ------------------------------------------------------------------ comprobación de edad neutral
/**
 * La app envía el año de nacimiento SOLO para esta llamada; el servidor guarda únicamente la banda. Adulto = cumple 18 con certeza (nació hasta 19
 * años antes del año actual; quien cumple 18 este año cuenta como no adulto: prudencia en vez de suposiciones). No se puede reintentar para cambiar
 * la respuesta: «no adulto» se conserva 365 días y «adulto» no se rebaja.
 */
create or replace function public.set_my_age_band(p_birth_year int)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_year int := extract(year from now() at time zone 'utc')::int; e public.user_ad_eligibility; v_band text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_birth_year is null or p_birth_year < 1900 or p_birth_year > v_year then raise exception 'Año no válido'; end if;
  select * into e from public.user_ad_eligibility where user_id = v_user;
  if e.user_id is not null and (e.band = 'adult' or e.checked_at > now() - interval '365 days') then
    return json_build_object('band', e.band, 'changed', false);
  end if;
  v_band := case when p_birth_year <= v_year - 19 then 'adult' else 'not_adult' end;
  insert into public.user_ad_eligibility (user_id, band) values (v_user, v_band)
  on conflict (user_id) do update set band = excluded.band, checked_at = now();
  return json_build_object('band', v_band, 'changed', true);
end; $$;

-- ------------------------------------------------------------------ 1 · preparar (emite la sesión)
create or replace function public._ai_ad_prepare(p_user uuid, p_platform text, p_user_ref text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.ai_settings; ses public.ai_ad_sessions; v_unit text; v_day date; v_granted int; v_out int; v_extra int; v_band text;
begin
  if p_platform not in ('android', 'ios') or p_user_ref is null or char_length(p_user_ref) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai-user:' || p_user::text, 0));   -- el mismo candado que _ai_claim
  select * into s from public.ai_settings where id = 1;
  if not s.rewarded_ads_enabled then return jsonb_build_object('ok', false, 'reason', 'ads_disabled'); end if;

  -- SOLO ADULTOS: menores y edad desconocida no reciben anuncios (decisión del servidor, no de la interfaz)
  select band into v_band from public.user_ad_eligibility where user_id = p_user;
  if v_band is null then return jsonb_build_object('ok', false, 'reason', 'age_unknown'); end if;
  if v_band <> 'adult' then return jsonb_build_object('ok', false, 'reason', 'age_not_adult'); end if;

  v_unit := case when s.rewarded_ads_test_mode
                 then case p_platform when 'android' then 'ca-app-pub-3940256099942544/5224354917' else 'ca-app-pub-3940256099942544/1712485313' end
                 else s.rewarded_ad_units ->> p_platform end;
  if v_unit is null or v_unit = '' then return jsonb_build_object('ok', false, 'reason', 'not_configured'); end if;
  -- Un crédito de IA no sirve si la IA no puede atender: no se ofrece el anuncio
  if public._ai_ad_budget_exhausted() then return jsonb_build_object('ok', false, 'reason', 'ai_unavailable'); end if;

  update public.ai_ad_sessions set status = 'expired' where user_id = p_user and status = 'issued' and expires_at < now();
  v_day := public._ai_credit_day();
  select count(*) into v_granted from public.ai_ad_sessions where user_id = p_user and status = 'granted' and public._ai_credit_day(created_at) = v_day;
  v_extra := (public._ai_extra_state(p_user) ->> 'balance')::int;

  -- Una sesión vigente se reutiliza (doble toque, reintento tras cerrar el anuncio): mismo nonce; su recompensa ya está reservada
  select * into ses from public.ai_ad_sessions where user_id = p_user and status = 'issued' and expires_at > now() order by created_at desc limit 1;
  if ses.id is null then
    v_out := public._ai_ad_outstanding(p_user);                 -- recién caducadas aún reservadas
    if v_granted + v_out >= s.rewarded_ads_daily_cap then
      return jsonb_build_object('ok', false, 'reason', 'daily_cap', 'ads_left', 0);
    end if;
    if v_extra + v_out >= s.extra_credit_max then
      return jsonb_build_object('ok', false, 'reason', 'extra_cap', 'ads_left', greatest(0, s.rewarded_ads_daily_cap - v_granted - v_out));
    end if;
    insert into public.ai_ad_sessions (user_id, user_ref, ad_unit, expires_at)
    values (p_user, p_user_ref, v_unit, now() + make_interval(mins => s.ad_session_ttl_min)) returning * into ses;
  end if;
  -- ads_left = anuncios que quedan contando el que se va a ver ahora (la sesión vigente ya está reservada)
  return jsonb_build_object('ok', true, 'nonce', ses.id, 'user_ref', ses.user_ref, 'ad_unit', ses.ad_unit, 'expires_at', ses.expires_at,
                            'ads_left', greatest(0, s.rewarded_ads_daily_cap - v_granted - (public._ai_ad_outstanding(p_user) - 1)));
end; $$;

-- ------------------------------------------------------------------ 2 · canjear (callback SSV ya verificado por la Edge Function)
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
    when ses.ad_unit <> p_ad_unit then 'ad_unit_mismatch'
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

-- ------------------------------------------------------------------ 3 · saldo para la app (get_my_ai_credits + anuncios)
create or replace function public.get_my_ai_credits()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); s public.ai_settings; st jsonb; ex jsonb; v_day date; v_granted int; v_pending int; v_out int; v_left int;
  v_can boolean; v_reason text; v_band text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into s from public.ai_settings where id = 1;
  st := public._ai_credit_state(v_user);
  ex := public._ai_extra_state(v_user);
  v_day := public._ai_credit_day();
  select count(*) filter (where status = 'granted' and public._ai_credit_day(created_at) = v_day),
         count(*) filter (where status = 'issued' and expires_at > now())
    into v_granted, v_pending from public.ai_ad_sessions where user_id = v_user;
  v_out := public._ai_ad_outstanding(v_user) - v_pending;      -- recién caducadas todavía reservadas
  select band into v_band from public.user_ad_eligibility where user_id = v_user;
  v_left := greatest(0, s.rewarded_ads_daily_cap - v_granted - v_out);
  v_reason := case when not s.rewarded_ads_enabled then 'ads_disabled'
                   when v_band is null then 'age_unknown'
                   when v_band <> 'adult' then 'age_not_adult'
                   when public._ai_ad_budget_exhausted() then 'ai_unavailable'
                   when v_pending > 0 then null
                   when v_granted + v_out >= s.rewarded_ads_daily_cap then 'daily_cap'
                   when (ex ->> 'balance')::int + v_out >= s.extra_credit_max then 'extra_cap' end;
  v_can := v_reason is null;
  return (st || jsonb_build_object(
    'ads_daily_cap', s.rewarded_ads_daily_cap, 'ads_watched_today', v_granted, 'ads_left', v_left, 'ads_pending', v_pending,
    'extra_max', s.extra_credit_max, 'extra_ttl_days', s.extra_credit_ttl_days, 'extra_expires_at', ex -> 'expires_at',
    'ads_age', coalesce(v_band, 'unknown'), 'can_watch_ad', v_can, 'ad_block_reason', v_reason))::json;
end; $$;

-- ------------------------------------------------------------------ retención (60 días)
create or replace function public._purge_ad_records(p_days int default 60)
returns int language plpgsql security definer set search_path = '' as $$
declare v_a int; v_b int;
begin
  delete from public.ai_ad_callbacks where received_at < now() - make_interval(days => greatest(p_days, 7));
  get diagnostics v_a = row_count;
  delete from public.ai_ad_sessions where created_at < now() - make_interval(days => greatest(p_days, 7));
  get diagnostics v_b = row_count;
  return v_a + v_b;
end; $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ouioui-purge-ad-records';
    perform cron.schedule('ouioui-purge-ad-records', '50 3 * * *', 'select public._purge_ad_records()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: ejecutar public._purge_ad_records() cada día (%).', sqlerrm;
end $$;

-- ------------------------------------------------------------------ permisos
revoke all on function public._ai_extra_state(uuid), public._ai_ad_budget_exhausted(), public._ai_ad_outstanding(uuid),
  public._ai_ad_prepare(uuid, text, text), public._ai_ad_redeem(uuid, text, text, text, int), public._purge_ad_records(int)
  from public, anon, authenticated;
grant execute on function public._ai_ad_prepare(uuid, text, text), public._ai_ad_redeem(uuid, text, text, text, int),
  public._purge_ad_records(int) to service_role;
revoke all on function public.get_my_ai_credits(), public.set_my_age_band(int) from public, anon;
grant execute on function public.get_my_ai_credits(), public.set_my_age_band(int) to authenticated;

commit;
