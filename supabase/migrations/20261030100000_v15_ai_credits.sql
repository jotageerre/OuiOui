-- =====================================================================
-- OuiOui · Iteración 15 · Fase 1 · Créditos de IA compartidos + proveedor Anthropic (2026-10-30)
--
-- Amplía el AI Gateway de la v13 (no crea un segundo sistema de cuotas):
--   · 5 usos gratuitos de IA al día POR ALUMNO, compartidos entre todas las funciones (no 5 por función).
--   · «Uso» = una acción explícita del alumno que se evalúa/genera (ai_features.credit_cost = 1). Las llamadas internas
--     (transcripción, resumen final, sugerencias de tema, TTS, turnos 2..n de una conversación) cuestan 0 y siguen
--     sujetas a los límites de seguridad de la v13 (por minuto, por día, tokens, audio, concurrencia, presupuesto global).
--   · La reserva del crédito va DENTRO de _ai_claim (mismo candado por usuario → las ráfagas no superan el cupo) y la
--     devolución DENTRO de _ai_finalize (cualquier fallo, liberación o reserva colgada devuelve el crédito).
--   · Idempotencia por operación (op_key): reintentar la misma operación no vuelve a descontar.
--   · Créditos extra (ai_credit_grants): preparados para anuncios recompensados (fase 3). Se consumen DESPUÉS de los
--     gratuitos; nadie puede concederlos desde la app (sin permisos; solo service_role vía _ai_grant_credit).
--   · Reinicio diario según ai_settings.credit_reset_tz (por defecto Europe/Madrid) y hora de renovación devuelta
--     por el servidor (get_my_ai_credits → resets_at).
--   · Interruptor ai_settings.credits_enabled (apagado al migrar): permite desplegar primero las Edge Functions y
--     activar después; también es el rollback inmediato.
--   · Proveedor Anthropic en la allowlist (claude-haiku-5-5) con su tarifa. NINGUNA función se mueve de proveedor aquí:
--     el cambio se hace con supabase/templates/ai-provider-anthropic.sql cuando exista ANTHROPIC_API_KEY.
-- No toca datos de alumnos. No borra nada. RLS activada sin políticas en las tablas nuevas.
-- @expect-change: _ai_claim
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 1. proveedor Anthropic (solo allowlist + tarifa)
alter table public.ai_model_allowlist drop constraint if exists ai_model_allowlist_provider_check;
alter table public.ai_model_allowlist add constraint ai_model_allowlist_provider_check check (provider in ('groq', 'xai', 'anthropic'));

insert into public.ai_model_allowlist (provider, model, kind, max_requests_day, max_tokens_day, max_audio_seconds_day, note) values
  ('anthropic', 'claude-haiku-5-5', 'llm', null, null, null,
   'Anthropic Messages API · Haiku 5.5 · sin tope propio: manda el presupuesto global de ai_settings (subirlo antes de cambiar de proveedor)')
on conflict (provider, model) do nothing;

-- Tarifa pública (≤ 100K tokens de prompt; por encima es 0,50 / 2,50). Verificar en la consola antes de decidir con dinero.
insert into public.ai_pricing (provider, model, input_per_m, output_per_m, audio_per_hour, min_audio_seconds, chars_per_m, effective_from, source) values
  ('anthropic', 'claude-haiku-5-5', 0.10, 0.50, null, 0, null, '2026-10-30', 'platform.claude.com pricing (≤100K tokens de prompt; verificar)')
on conflict do nothing;

-- ------------------------------------------------------------------ 2. configuración de créditos
alter table public.ai_settings
  add column if not exists credits_enabled     boolean not null default false,
  add column if not exists daily_free_credits  int not null default 5 check (daily_free_credits between 0 and 100),
  add column if not exists credit_reset_tz     text not null default 'Europe/Madrid',
  add column if not exists rewarded_ads_enabled boolean not null default false;   -- solo informativo para la app; fase 3

-- Una zona horaria inválida rompería TODAS las reservas: se valida al escribirla
create or replace function public._ai_settings_validate()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.credit_reset_tz) then
    raise exception 'Zona horaria no válida: %', new.credit_reset_tz;
  end if;
  return new;
end; $$;
drop trigger if exists ai_settings_validate on public.ai_settings;
create trigger ai_settings_validate before insert or update on public.ai_settings
  for each row execute function public._ai_settings_validate();

alter table public.ai_features add column if not exists credit_cost smallint not null default 0 check (credit_cost between 0 and 1);
update public.ai_features set credit_cost = 1 where feature in
  ('evaluate_writing', 'delf_writing', 'carnet_correction', 'evaluate_speaking', 'delf_speaking',
   'conversation_turn', 'scenario_conversation', 'practice_generation', 'deck_generation');
-- credit_cost = 0: speech_transcription, conversation_summary, topic_suggestion, tts_generation (internas o con caché)

alter table public.ai_usage_events add column if not exists credit_op text check (credit_op ~ '^[A-Za-z0-9:_.-]{1,100}$');
alter table public.ai_usage_events add column if not exists credit_charged boolean not null default false;

-- ------------------------------------------------------------------ 3. saldo
create table if not exists public.ai_credit_days (
  user_id   uuid not null references auth.users (id) on delete cascade,
  day       date not null,                                   -- día según credit_reset_tz
  free_used int not null default 0 check (free_used >= 0),
  primary key (user_id, day)
);

create table if not exists public.ai_credit_grants (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  source     text not null check (source in ('ad_reward', 'promo', 'admin')),
  ref        text not null check (ref ~ '^[A-Za-z0-9:_.-]{1,100}$'),   -- p. ej. id de transacción SSV: anti-replay
  amount     int not null check (amount between 1 and 100),
  remaining  int not null check (remaining >= 0),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (source, ref),
  check (remaining <= amount)
);
create index if not exists ai_credit_grants_open on public.ai_credit_grants (user_id) where remaining > 0;

create table if not exists public.ai_credit_spends (
  user_id     uuid not null references auth.users (id) on delete cascade,
  op_key      text not null check (op_key ~ '^[A-Za-z0-9:_.-]{1,100}$'),
  feature     text not null references public.ai_features (feature),
  day         date not null,
  source      text not null check (source in ('free', 'extra')),
  grant_id    bigint references public.ai_credit_grants (id) on delete set null,
  status      text not null check (status in ('charged', 'refunded')),
  created_at  timestamptz not null default now(),
  refunded_at timestamptz,
  primary key (user_id, op_key)
);

do $$
declare t text;
begin
  foreach t in array array['ai_credit_days', 'ai_credit_grants', 'ai_credit_spends'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create or replace function public._ai_credit_day(p_at timestamptz default now())
returns date language sql stable security definer set search_path = '' as $$
  select (p_at at time zone (select credit_reset_tz from public.ai_settings where id = 1))::date;
$$;

create or replace function public._ai_credit_resets_at(p_at timestamptz default now())
returns timestamptz language sql stable security definer set search_path = '' as $$
  select ((public._ai_credit_day(p_at) + 1)::timestamp at time zone (select credit_reset_tz from public.ai_settings where id = 1));
$$;

/** Saldo del usuario (nada de tokens, costes ni proveedores). Lo usan get_my_ai_credits y _ai_claim. */
create or replace function public._ai_credit_state(p_user uuid, p_at timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.ai_settings; v_used int; v_extra int; v_free int;
begin
  select * into s from public.ai_settings where id = 1;
  v_used := coalesce((select max(free_used) from public.ai_credit_days where user_id = p_user and day = public._ai_credit_day(p_at)), 0);
  v_extra := coalesce((select sum(remaining) from public.ai_credit_grants
                       where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > p_at)), 0);
  v_free := greatest(0, s.daily_free_credits - v_used);
  return jsonb_build_object('enabled', s.credits_enabled, 'daily_limit', s.daily_free_credits,
    'free_used', least(v_used, s.daily_free_credits), 'free_remaining', v_free, 'extra_remaining', v_extra,
    'total_remaining', v_free + v_extra, 'resets_at', public._ai_credit_resets_at(p_at), 'ads_enabled', s.rewarded_ads_enabled);
end; $$;

/** Saldo del alumno que llama (la app lo muestra: «Usos gratuitos de IA hoy: 3/5»). */
create or replace function public.get_my_ai_credits()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  return public._ai_credit_state(auth.uid())::json;
end; $$;

/**
 * Comprobación ORIENTATIVA para las Edge Functions (no reserva nada; manda _ai_claim): ¿quedan créditos para empezar
 * esta operación? Evita transcribir un audio, o abrir una conversación, que no podrá evaluarse.
 */
create or replace function public._ai_credit_check(p_user uuid, p_feature text, p_op_key text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.ai_features; st jsonb; v_paid boolean;
begin
  select * into f from public.ai_features where feature = p_feature;
  st := public._ai_credit_state(p_user);
  if f.feature is null or f.credit_cost = 0 or not (st->>'enabled')::boolean then
    return st || jsonb_build_object('required', false, 'ok', true);
  end if;
  v_paid := p_op_key is not null and exists (select 1 from public.ai_credit_spends
    where user_id = p_user and op_key = p_op_key and status = 'charged');
  return st || jsonb_build_object('required', true, 'ok', v_paid or (st->>'total_remaining')::int >= f.credit_cost);
end; $$;

/**
 * FASE 3 (anuncios recompensados): concede créditos extra. Idempotente por (source, ref) → un replay de la misma
 * verificación NO concede dos veces. Solo service_role; la Edge Function de verificación SSV será la única que la llame.
 */
create or replace function public._ai_grant_credit(p_user uuid, p_source text, p_ref text, p_amount int default 1, p_expires timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.ai_credit_grants (user_id, source, ref, amount, remaining, expires_at)
  values (p_user, p_source, p_ref, p_amount, p_amount, p_expires)
  on conflict (source, ref) do nothing
  returning id into v_id;
  return jsonb_build_object('ok', true, 'granted', v_id is not null, 'grant_id', v_id);
end; $$;

/** Devuelve el crédito de la operación si la llamada que lo cobró no terminó bien (fallo, liberada o colgada). */
create or replace function public._ai_credit_refund(p_usage_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare e public.ai_usage_events; sp public.ai_credit_spends;
begin
  select * into e from public.ai_usage_events where id = p_usage_id;
  if e.id is null or not e.credit_charged or e.credit_op is null then return false; end if;
  select * into sp from public.ai_credit_spends where user_id = e.user_id and op_key = e.credit_op for update;
  if sp.op_key is null or sp.status <> 'charged' then return false; end if;
  update public.ai_credit_spends set status = 'refunded', refunded_at = now() where user_id = sp.user_id and op_key = sp.op_key;
  if sp.source = 'free' then
    update public.ai_credit_days set free_used = greatest(0, free_used - 1) where user_id = sp.user_id and day = sp.day;
  elsif sp.grant_id is not null then
    update public.ai_credit_grants set remaining = least(amount, remaining + 1) where id = sp.grant_id;
  end if;
  return true;
end; $$;

-- ------------------------------------------------------------------ 4. reconciliación: núcleo (v13) + envoltorio con devolución
alter function public._ai_finalize(bigint, text, int, int, numeric, int, int, int, text, int) rename to _ai_finalize_core;

create or replace function public._ai_finalize(p_usage_id bigint, p_status text, p_input_tokens int, p_output_tokens int,
                                               p_audio_seconds numeric, p_latency_ms int, p_provider_latency_ms int,
                                               p_attempts int, p_error_category text, p_claim_ms int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public._ai_finalize_core(p_usage_id, p_status, p_input_tokens, p_output_tokens, p_audio_seconds, p_latency_ms,
                                p_provider_latency_ms, p_attempts, p_error_category, p_claim_ms);
  -- Solo si ESTA llamada cerró la reserva (no si ya estaba cerrada) y no terminó bien: el alumno no pierde el uso
  if coalesce((r->>'ok')::boolean, false) and p_status <> 'ok' then
    perform public._ai_credit_refund(p_usage_id);
  end if;
  return r;
end; $$;

-- ------------------------------------------------------------------ 5. reserva ATÓMICA (v13 + puerta de créditos)
drop function if exists public._ai_claim(uuid, text, text, int, int, numeric);

/**
 * Decide y reserva en una sola transacción. Un candado por usuario serializa sus peticiones (ráfagas concurrentes
 * del mismo alumno no pueden leer «quedan 3» a la vez) y los contadores globales se bloquean con FOR UPDATE.
 * p_op_key identifica la OPERACIÓN del alumno a efectos de crédito (por defecto, el request_id): varias llamadas con
 * la misma operación (p. ej. los turnos de una conversación) cobran UN solo crédito, el de la primera que se reserva.
 * Devuelve { ok:true, usage_id, provider, model, timeout_ms, max_retries, max_output_tokens, ... } o
 * { ok:false, reason, retry_after_s }. Razones: unknown_feature, unauthorized, invalid_request, in_progress, duplicate,
 * abuse_blocked, feature_disabled, circuit_disabled, breaker_open, degraded, input_too_large, too_many_concurrent,
 * user_rate, user_daily, user_tokens_daily, user_audio_daily, credits_exhausted, global_degraded, global_limit.
 */
create or replace function public._ai_claim(p_user uuid, p_feature text, p_request_id text, p_input_size int default null,
                                            p_expected_tokens int default null, p_expected_audio numeric default null,
                                            p_op_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  f public.ai_features; s public.ai_settings; m public.ai_model_allowlist; pl public.ai_policy_limits; st public.ai_user_state;
  e public.ai_usage_events; g public.ai_counters; mc public.ai_counters; sp public.ai_credit_spends; cd public.ai_credit_days;
  v_day date := (now() at time zone 'utc')::date;
  v_scope text; v_enabled boolean; v_per_min int; v_per_day int; v_n int; v_oldest timestamptz;
  v_tokens int; v_audio numeric; v_cost numeric; v_month_cost numeric; v_user_tokens bigint; v_user_audio numeric;
  v_pct numeric := 0; v_p numeric; v_dim text := null; v_dim_scope text := null; v_level text := 'normal'; v_id bigint; d record;
  v_op text := null; v_charge boolean := false; v_cs jsonb; v_cday date; v_src text; v_grant bigint;
begin
  if p_request_id is null or p_request_id !~ '^[A-Za-z0-9:_.-]{1,100}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;
  select * into f from public.ai_features where feature = p_feature;
  if f.feature is null then return jsonb_build_object('ok', false, 'reason', 'unknown_feature'); end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai-user:' || p_user::text, 0));
  select * into s from public.ai_settings where id = 1;

  -- Reservas colgadas de este usuario (la Edge Function murió): se cierran antes de contar
  for d in select id from public.ai_usage_events where user_id = p_user and status = 'reserved'
             and created_at < now() - make_interval(secs => s.stale_reservation_s) loop
    perform public._ai_finalize(d.id, 'failed', null, null, null, null, null, 0, 'stale');
  end loop;

  -- Idempotencia: misma petición (usuario + función + request_id)
  select * into e from public.ai_usage_events where user_id = p_user and feature = p_feature and request_id = p_request_id;
  if e.id is not null and e.status = 'ok' then
    return jsonb_build_object('ok', false, 'reason', 'duplicate', 'usage_id', e.id);
  end if;
  if e.id is not null and e.status = 'reserved' then
    return jsonb_build_object('ok', false, 'reason', 'in_progress', 'retry_after_s', 5);
  end if;

  select * into st from public.ai_user_state where user_id = p_user;
  if st.blocked_until is not null and st.blocked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'abuse_blocked',
                              'retry_after_s', ceil(extract(epoch from st.blocked_until - now()))::int);
  end if;
  select * into pl from public.ai_policy_limits where policy = coalesce(st.policy, 'default') and feature = p_feature;
  v_enabled := coalesce(pl.enabled, f.enabled);
  v_per_min := coalesce(pl.per_minute, f.per_minute);
  v_per_day := coalesce(pl.per_day, f.per_day);

  -- Interruptores y circuito
  if not v_enabled then return public._ai_reject(p_user, f, p_request_id, 'feature_disabled', p_input_size); end if;
  if s.circuit_state = 'disabled' then return public._ai_reject(p_user, f, p_request_id, 'circuit_disabled', p_input_size); end if;
  if s.breaker_open_until is not null and s.breaker_open_until > now() then
    return public._ai_reject(p_user, f, p_request_id, 'breaker_open', p_input_size,
                             ceil(extract(epoch from s.breaker_open_until - now()))::int);
  end if;
  if s.circuit_state = 'degraded' and not f.essential then
    return public._ai_reject(p_user, f, p_request_id, 'degraded', p_input_size);
  end if;

  -- Tamaño de entrada (nunca se trunca en silencio)
  if f.max_input_chars is not null and coalesce(p_input_size, 0) > f.max_input_chars then
    return public._ai_reject(p_user, f, p_request_id, 'input_too_large', p_input_size);
  end if;

  -- Concurrencia del usuario (todas las funciones)
  select count(*) into v_n from public.ai_usage_events where user_id = p_user and status = 'reserved';
  if v_n >= s.max_concurrent_per_user then
    return public._ai_reject(p_user, f, p_request_id, 'too_many_concurrent', p_input_size, 5);
  end if;

  -- Ritmo por minuto (usuario + función)
  select count(*), min(created_at) into v_n, v_oldest from public.ai_usage_events
  where user_id = p_user and feature = p_feature and status in ('reserved', 'ok', 'failed') and created_at > now() - interval '60 seconds';
  if v_n >= v_per_min then
    return public._ai_reject(p_user, f, p_request_id, 'user_rate', p_input_size,
                             greatest(1, ceil(60 - extract(epoch from now() - v_oldest)))::int);
  end if;

  -- Cupo diario (usuario + función) y totales diarios del usuario
  select coalesce(sum(requests) filter (where feature = p_feature), 0), coalesce(sum(tokens), 0), coalesce(sum(audio_seconds), 0)
    into v_n, v_user_tokens, v_user_audio
  from public.ai_user_counters where user_id = p_user and day = v_day;
  if v_n >= v_per_day then return public._ai_reject(p_user, f, p_request_id, 'user_daily', p_input_size); end if;
  v_tokens := coalesce(p_expected_tokens, f.expected_tokens);
  v_audio := coalesce(p_expected_audio, f.expected_audio_seconds);
  if s.max_tokens_per_user_day is not null and v_tokens > 0 and v_user_tokens + v_tokens > s.max_tokens_per_user_day then
    return public._ai_reject(p_user, f, p_request_id, 'user_tokens_daily', p_input_size);
  end if;
  if s.max_audio_per_user_day is not null and v_audio > 0 and v_user_audio + v_audio > s.max_audio_per_user_day then
    return public._ai_reject(p_user, f, p_request_id, 'user_audio_daily', p_input_size);
  end if;

  -- Créditos de IA compartidos (lectura; el cobro es más abajo, tras las comprobaciones globales). La operación ya
  -- pagada (p. ej. los turnos siguientes de una conversación) no vuelve a pagarse.
  if s.credits_enabled and f.credit_cost > 0 then
    v_op := coalesce(nullif(p_op_key, ''), p_request_id);
    if v_op !~ '^[A-Za-z0-9:_.-]{1,100}$' then return jsonb_build_object('ok', false, 'reason', 'invalid_request'); end if;
    select * into sp from public.ai_credit_spends where user_id = p_user and op_key = v_op;
    if sp.op_key is null or sp.status <> 'charged' then
      v_cs := public._ai_credit_state(p_user);
      if (v_cs->>'total_remaining')::int < f.credit_cost then
        return public._ai_reject(p_user, f, p_request_id, 'credits_exhausted', p_input_size,
          greatest(1, ceil(extract(epoch from (v_cs->>'resets_at')::timestamptz - now()))::int));
      end if;
      v_charge := true;
    end if;
  end if;

  -- Presupuesto global y del modelo (filas bloqueadas: decisión atómica)
  v_scope := 'model:' || f.provider || '/' || f.model;
  insert into public.ai_counters (day, scope) values (v_day, 'global'), (v_day, v_scope) on conflict do nothing;
  select * into g from public.ai_counters where day = v_day and scope = 'global' for update;
  select * into mc from public.ai_counters where day = v_day and scope = v_scope for update;
  select * into m from public.ai_model_allowlist where provider = f.provider and model = f.model;
  v_cost := public._ai_cost(f.provider, f.model, (v_tokens * 0.6)::int, (v_tokens * 0.4)::int, v_audio, null);
  select coalesce(sum(cost), 0) into v_month_cost from public.ai_counters
  where scope = 'global' and day >= date_trunc('month', v_day)::date;

  for d in
    select * from (values
      ('requests_day',      'global', (g.requests + 1)::numeric,          s.max_requests_day::numeric),
      ('tokens_day',        'global', (g.tokens + v_tokens)::numeric,     s.max_tokens_day::numeric),
      ('audio_day',         'global', g.audio_seconds + v_audio,          s.max_audio_seconds_day::numeric),
      ('cost_day',          'global', g.cost + coalesce(v_cost, 0),       s.max_cost_day),
      ('cost_month',        'global', v_month_cost + coalesce(v_cost, 0), s.max_cost_month),
      ('requests_day',      v_scope,  (mc.requests + 1)::numeric,         m.max_requests_day::numeric),
      ('tokens_day',        v_scope,  (mc.tokens + v_tokens)::numeric,    m.max_tokens_day::numeric),
      ('audio_day',         v_scope,  mc.audio_seconds + v_audio,         m.max_audio_seconds_day::numeric)
    ) x(dim, scope, used, cap)
    where cap is not null
      -- una dimensión que esta petición no consume (tokens en STT, audio en LLM) no bloquea por sí sola
      and not (dim like 'tokens%' and v_tokens = 0) and not (dim like 'audio%' and v_audio = 0)
      and not (dim like 'cost%' and v_cost is null)
  loop
    v_p := case when d.cap = 0 then 1000 else d.used * 100 / d.cap end;
    if v_p > v_pct then v_pct := v_p; v_dim := d.dim; v_dim_scope := d.scope; end if;
  end loop;
  v_level := case when v_pct > s.stop_pct then 'stop' when v_pct >= s.critical_pct then 'critical'
                  when v_pct >= s.warning_pct then 'warning' else 'normal' end;
  if v_level <> 'normal' then
    insert into public.ai_threshold_events (day, scope, dimension, level, pct)
    values (v_day, v_dim_scope, v_dim, v_level, round(least(v_pct, 999), 1))
    on conflict do nothing;
  end if;
  if v_level = 'stop' then return public._ai_reject(p_user, f, p_request_id, 'global_limit', p_input_size); end if;
  if v_level = 'critical' and not f.essential then
    return public._ai_reject(p_user, f, p_request_id, 'global_degraded', p_input_size);
  end if;

  -- Cobro del crédito (primero los gratuitos del día, después los extra). Ya no puede haber rechazos después de aquí.
  if v_charge then
    v_cday := public._ai_credit_day();
    insert into public.ai_credit_days (user_id, day) values (p_user, v_cday) on conflict do nothing;
    select * into cd from public.ai_credit_days where user_id = p_user and day = v_cday for update;
    if cd.free_used < s.daily_free_credits then
      update public.ai_credit_days set free_used = free_used + 1 where user_id = p_user and day = v_cday;
      v_src := 'free';
    else
      select id into v_grant from public.ai_credit_grants
      where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now())
      order by expires_at nulls last, id limit 1 for update;
      if v_grant is null then
        return public._ai_reject(p_user, f, p_request_id, 'credits_exhausted', p_input_size, null);
      end if;
      update public.ai_credit_grants set remaining = remaining - 1 where id = v_grant;
      v_src := 'extra';
    end if;
    insert into public.ai_credit_spends (user_id, op_key, feature, day, source, grant_id, status)
    values (p_user, v_op, p_feature, v_cday, v_src, v_grant, 'charged')
    on conflict (user_id, op_key) do update
      set feature = excluded.feature, day = excluded.day, source = excluded.source, grant_id = excluded.grant_id,
          status = 'charged', created_at = now(), refunded_at = null;
  end if;

  -- Reserva
  update public.ai_counters set requests = requests + 1, tokens = tokens + v_tokens, audio_seconds = audio_seconds + v_audio
  where day = v_day and scope in ('global', v_scope);
  insert into public.ai_user_counters (user_id, feature, day, requests, tokens, audio_seconds)
  values (p_user, p_feature, v_day, 1, v_tokens, v_audio)
  on conflict (user_id, feature, day) do update
    set requests = public.ai_user_counters.requests + 1, tokens = public.ai_user_counters.tokens + v_tokens,
        audio_seconds = public.ai_user_counters.audio_seconds + v_audio;
  insert into public.ai_usage_events (user_id, feature, provider, model, request_id, status, reserved_tokens, reserved_audio_seconds,
                                      input_size, counted_day, credit_op, credit_charged)
  values (p_user, p_feature, f.provider, f.model, p_request_id, 'reserved', v_tokens, v_audio, p_input_size, v_day, v_op, v_charge)
  on conflict (user_id, feature, request_id) do update
    set status = 'reserved', provider = excluded.provider, model = excluded.model, reject_reason = null,
        reserved_tokens = excluded.reserved_tokens, reserved_audio_seconds = excluded.reserved_audio_seconds,
        input_tokens = null, output_tokens = null, total_tokens = null, audio_seconds = null, estimated_cost = null,
        latency_ms = null, provider_latency_ms = null, attempts = 0, provider_error_category = null,
        input_size = excluded.input_size, counted_day = excluded.counted_day, created_at = now(), finalized_at = null,
        credit_op = excluded.credit_op, credit_charged = excluded.credit_charged
  returning id into v_id;

  return jsonb_build_object('ok', true, 'usage_id', v_id, 'provider', f.provider, 'model', f.model, 'kind', f.kind,
    'timeout_ms', f.timeout_ms, 'max_retries', f.max_retries, 'max_output_tokens', f.max_output_tokens,
    'max_input_chars', f.max_input_chars, 'max_context_chars', f.max_context_chars, 'max_audio_seconds', f.max_audio_seconds,
    'essential', f.essential, 'budget_level', v_level);
end; $$;

-- ------------------------------------------------------------------ 6. permisos
revoke all on function public._ai_claim(uuid, text, text, int, int, numeric, text),
  public._ai_finalize(bigint, text, int, int, numeric, int, int, int, text, int),
  public._ai_finalize_core(bigint, text, int, int, numeric, int, int, int, text, int),
  public._ai_credit_day(timestamptz), public._ai_credit_resets_at(timestamptz), public._ai_credit_state(uuid, timestamptz),
  public._ai_credit_check(uuid, text, text), public._ai_grant_credit(uuid, text, text, int, timestamptz),
  public._ai_credit_refund(bigint), public._ai_settings_validate() from public, anon, authenticated;
grant execute on function public._ai_claim(uuid, text, text, int, int, numeric, text),
  public._ai_finalize(bigint, text, int, int, numeric, int, int, int, text, int),
  public._ai_credit_check(uuid, text, text), public._ai_grant_credit(uuid, text, text, int, timestamptz) to service_role;
revoke all on function public.get_my_ai_credits() from public, anon;
grant execute on function public.get_my_ai_credits() to authenticated;

commit;
