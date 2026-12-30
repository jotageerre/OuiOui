-- =====================================================================
-- OuiOui · Iteración 13 · AI Gateway: control de consumo, cuotas y protección (2026-10-10)
--
-- Todo server-side. La app NO lee ni escribe nada de esto directamente (RLS sin políticas + sin grants):
--   · ai_model_allowlist  modelos permitidos (+ presupuesto diario del proveedor por modelo)
--   · ai_features         registro de funciones de IA: modelo, límites, timeout, reintentos, interruptor
--   · ai_policy_limits    sobrescrituras por política de cuota ('default' para todos; preparado para otras)
--   · ai_settings         presupuesto global, umbrales, circuito, protección anti-abuso
--   · ai_pricing          tarifas con fecha (coste = NULL si no hay tarifa: las cuotas no dependen del coste)
--   · ai_usage_events     uso por petición: SOLO metadata (nunca prompt, respuesta, texto, transcripción ni audio)
--   · ai_counters / ai_user_counters  contadores diarios (UTC) para decidir sin sumar tablas grandes
--   · ai_user_state       política y estado anti-abuso por usuario (normal / suspicious / temp_blocked)
--   · ai_threshold_events cuándo se cruzan WARNING / CRITICAL / STOP
-- Funciones (solo service_role, las llaman las Edge Functions): _ai_claim (reserva ATÓMICA), _ai_finalize
-- (reconcilia el uso real), _ai_reap_stale (reservas colgadas, cron cada 5 min).
-- Para el alumno: get_my_ai_allowance() → usos restantes hoy de SUS funciones (nada de otros ni de configuración).
-- Separado de product_events (analítica anónima): aquí user_id es necesario para la cuota y es privado.
-- Borrado de cuenta: todo en CASCADE. Exportación: el alumno recibe su propia metadata (export_my_data).
-- No toca ninguna RPC central. No borra datos existentes.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 1. configuración
create table if not exists public.ai_model_allowlist (
  provider              text not null check (provider in ('groq', 'xai')),
  model                 text not null check (char_length(model) between 1 and 80),
  kind                  text not null check (kind in ('llm', 'stt', 'tts')),
  -- presupuesto diario propio del modelo (límites del proveedor con margen); null = sin límite de modelo
  max_requests_day      int check (max_requests_day >= 0),
  max_tokens_day        bigint check (max_tokens_day >= 0),
  max_audio_seconds_day int check (max_audio_seconds_day >= 0),
  note                  text,
  primary key (provider, model),
  unique (provider, model, kind)
);

create table if not exists public.ai_features (
  feature                text primary key check (feature ~ '^[a-z_]{3,40}$'),
  kind                   text not null check (kind in ('llm', 'stt', 'tts')),
  provider               text not null,
  model                  text not null,
  enabled                boolean not null default true,
  essential              boolean not null default false,   -- en DEGRADED / CRITICAL solo siguen las esenciales
  max_input_chars        int check (max_input_chars > 0),  -- texto del alumno (o bytes de audio en STT)
  max_context_chars      int check (max_context_chars > 0),-- presupuesto del contexto (historial) enviado
  max_output_tokens      int check (max_output_tokens > 0),
  max_audio_seconds      int check (max_audio_seconds > 0),
  timeout_ms             int not null check (timeout_ms between 1000 and 120000),
  max_retries            smallint not null default 0 check (max_retries between 0 and 2),
  per_minute             int not null check (per_minute >= 0),
  per_day                int not null check (per_day >= 0),
  expected_tokens        int not null default 0 check (expected_tokens >= 0),        -- reserva previa
  expected_audio_seconds numeric not null default 0 check (expected_audio_seconds >= 0),
  updated_at             timestamptz not null default now(),
  foreign key (provider, model, kind) references public.ai_model_allowlist (provider, model, kind)
);

create table if not exists public.ai_policy_limits (
  policy     text not null check (policy ~ '^[a-z_]{3,30}$'),
  feature    text not null references public.ai_features (feature) on delete cascade,
  enabled    boolean,           -- null = lo de ai_features
  per_minute int check (per_minute >= 0),
  per_day    int check (per_day >= 0),
  primary key (policy, feature)
);

create table if not exists public.ai_settings (
  id                        smallint primary key default 1 check (id = 1),
  circuit_state             text not null default 'normal' check (circuit_state in ('normal', 'degraded', 'disabled')),
  max_requests_day          int check (max_requests_day >= 0),
  max_tokens_day            bigint check (max_tokens_day >= 0),
  max_audio_seconds_day     int check (max_audio_seconds_day >= 0),
  max_cost_day              numeric check (max_cost_day >= 0),     -- opcional (moneda de ai_pricing)
  max_cost_month            numeric check (max_cost_month >= 0),   -- opcional
  max_tokens_per_user_day   int check (max_tokens_per_user_day >= 0),
  max_audio_per_user_day    int check (max_audio_per_user_day >= 0),
  warning_pct               numeric not null default 70 check (warning_pct between 1 and 100),
  critical_pct              numeric not null default 90 check (critical_pct between 1 and 100),
  stop_pct                  numeric not null default 100 check (stop_pct between 1 and 100),
  breaker_failures          int not null default 5 check (breaker_failures >= 1),
  breaker_window_s          int not null default 120 check (breaker_window_s >= 10),
  breaker_cooldown_s        int not null default 120 check (breaker_cooldown_s >= 10),
  breaker_open_until        timestamptz,
  max_concurrent_per_user   int not null default 3 check (max_concurrent_per_user >= 1),
  abuse_strikes             int not null default 20 check (abuse_strikes >= 2),
  abuse_window_s            int not null default 600 check (abuse_window_s >= 60),
  abuse_block_s             int not null default 900 check (abuse_block_s >= 60),
  stale_reservation_s       int not null default 300 check (stale_reservation_s >= 60),
  updated_at                timestamptz not null default now(),
  check (warning_pct <= critical_pct and critical_pct <= stop_pct)
);

create table if not exists public.ai_pricing (
  provider          text not null,
  model             text not null,
  input_per_m       numeric check (input_per_m >= 0),    -- por millón de tokens de entrada
  output_per_m      numeric check (output_per_m >= 0),
  audio_per_hour    numeric check (audio_per_hour >= 0),
  min_audio_seconds numeric not null default 0,
  chars_per_m       numeric check (chars_per_m >= 0),    -- TTS
  currency          text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  effective_from    timestamptz not null,
  source            text,
  primary key (provider, model, effective_from),
  foreign key (provider, model) references public.ai_model_allowlist (provider, model)
);

-- ------------------------------------------------------------------ 2. uso (solo metadata)
create table if not exists public.ai_user_state (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  policy        text not null default 'default',
  abuse_state   text not null default 'normal' check (abuse_state in ('normal', 'suspicious', 'temp_blocked')),
  blocked_until timestamptz,
  updated_at    timestamptz not null default now()
);

create table if not exists public.ai_usage_events (
  id                      bigint generated always as identity primary key,
  user_id                 uuid not null references auth.users (id) on delete cascade,
  feature                 text not null references public.ai_features (feature),
  provider                text not null,
  model                   text not null,
  request_id              text not null check (request_id ~ '^[A-Za-z0-9:_.-]{1,100}$'),
  status                  text not null check (status in ('reserved', 'ok', 'failed', 'released', 'rejected', 'expired')),
  reject_reason           text,
  reserved_tokens         int not null default 0,
  reserved_audio_seconds  numeric not null default 0,
  input_tokens            int,
  output_tokens           int,
  total_tokens            int,
  audio_seconds           numeric,
  estimated_cost          numeric,
  latency_ms              int,       -- total del gateway
  provider_latency_ms     int,       -- solo el proveedor
  claim_ms                int,       -- coste de la comprobación de cuota (medido en la Edge Function)
  attempts                smallint not null default 0,
  provider_error_category text check (provider_error_category in
    ('provider_busy', 'provider_down', 'timeout', 'invalid_output', 'bad_request', 'auth', 'no_credit', 'not_configured', 'stale', 'internal')),
  input_size              int,       -- longitud del texto del alumno o bytes del audio (nunca el contenido)
  counted_day             date not null default (now() at time zone 'utc')::date,
  created_at              timestamptz not null default now(),
  finalized_at            timestamptz,
  unique (user_id, feature, request_id)
);
create index if not exists ai_usage_user_time on public.ai_usage_events (user_id, created_at desc);
create index if not exists ai_usage_user_feature_time on public.ai_usage_events (user_id, feature, created_at desc);
create index if not exists ai_usage_reserved on public.ai_usage_events (created_at) where status = 'reserved';
create index if not exists ai_usage_failed on public.ai_usage_events (finalized_at) where status = 'failed';
create index if not exists ai_usage_time on public.ai_usage_events (created_at desc);

create table if not exists public.ai_counters (
  day           date not null,
  scope         text not null,          -- 'global' o 'model:<provider>/<model>'
  requests      int not null default 0,
  tokens        bigint not null default 0,
  audio_seconds numeric not null default 0,
  cost          numeric not null default 0,
  primary key (day, scope)
);

create table if not exists public.ai_user_counters (
  user_id       uuid not null references auth.users (id) on delete cascade,
  feature       text not null references public.ai_features (feature),
  day           date not null,
  requests      int not null default 0,
  tokens        bigint not null default 0,
  audio_seconds numeric not null default 0,
  primary key (user_id, feature, day)
);
create index if not exists ai_user_counters_day on public.ai_user_counters (user_id, day);

create table if not exists public.ai_threshold_events (
  day        date not null,
  scope      text not null,
  dimension  text not null,
  level      text not null check (level in ('warning', 'critical', 'stop')),
  pct        numeric not null,
  created_at timestamptz not null default now(),
  primary key (day, scope, dimension, level)
);

-- Nadie desde la app: ni leer ni escribir (solo service_role y funciones security definer)
do $$
declare t text;
begin
  foreach t in array array['ai_model_allowlist', 'ai_features', 'ai_policy_limits', 'ai_settings', 'ai_pricing', 'ai_user_state',
                           'ai_usage_events', 'ai_counters', 'ai_user_counters', 'ai_threshold_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ 3. valores iniciales (INITIAL SAFETY LIMIT)
-- Presupuesto por modelo = límites del plan GRATUITO de Groq (docs oficiales, 10/10/2026) con un 10 % de margen.
-- Si la cuenta pasa a Developer, se suben aquí (sin build).
insert into public.ai_model_allowlist (provider, model, kind, max_requests_day, max_tokens_day, max_audio_seconds_day, note) values
  ('groq', 'openai/gpt-oss-120b',     'llm', 900,  180000, null,  'Groq free: 30 RPM · 1K RPD · 8K TPM · 200K TPD'),
  ('groq', 'openai/gpt-oss-20b',      'llm', 900,  180000, null,  'Groq free: mismos límites que 120b; JSON estricto'),
  ('groq', 'whisper-large-v3',        'stt', 1800, null,   25920, 'Groq free: 20 RPM · 2K RPD · 7.2K s/h · 28.8K s/día'),
  ('groq', 'whisper-large-v3-turbo',  'stt', 1800, null,   25920, 'Groq free: mismos límites que large-v3'),
  ('xai',  'tts:ara',                 'tts', 500,  null,   null,  'xAI TTS (sin XAI_API_KEY → no configurado)')
on conflict (provider, model) do nothing;

-- Tarifas: las mismas que usaba el código (variables por defecto de llm.ts), con fecha. Fuente a verificar en la
-- consola de Groq antes de usarlas para decisiones de dinero. gpt-oss-20b sin tarifa → coste NULL (a propósito).
insert into public.ai_pricing (provider, model, input_per_m, output_per_m, audio_per_hour, min_audio_seconds, chars_per_m, effective_from, source) values
  ('groq', 'openai/gpt-oss-120b',    0.15, 0.60, null,  0,  null, '2026-10-03', 'groq.com/pricing (valores ya usados por llm.ts; verificar)'),
  ('groq', 'whisper-large-v3',       null, null, 0.111, 10, null, '2026-10-03', 'groq.com/pricing (mínimo facturable 10 s; verificar)'),
  ('groq', 'whisper-large-v3-turbo', null, null, 0.04,  10, null, '2026-10-10', 'precio público citado por terceros; verificar'),
  ('xai',  'tts:ara',                null, null, null,  0,  15,   '2026-10-02', 'precio TTS ya usado por generate-audio; verificar')
on conflict do nothing;

-- Límites por función: ver docs/ai-cost-baseline.md (baseline medido) y docs/ai-usage-audit.md.
insert into public.ai_features (feature, kind, provider, model, essential, max_input_chars, max_context_chars, max_output_tokens,
                                max_audio_seconds, timeout_ms, max_retries, per_minute, per_day, expected_tokens, expected_audio_seconds) values
  ('evaluate_writing',      'llm', 'groq', 'openai/gpt-oss-120b',    true,  4000, null,  6000, null, 40000, 1, 3,   8,   3500, 0),
  ('delf_writing',          'llm', 'groq', 'openai/gpt-oss-120b',    true,  4000, null,  6000, null, 40000, 1, 2,   3,   4500, 0),
  ('carnet_correction',     'llm', 'groq', 'openai/gpt-oss-120b',    false, 500,  null,  4000, null, 30000, 1, 4,   10,  3000, 0),
  ('speech_transcription',  'stt', 'groq', 'whisper-large-v3',       true,  4194304, null, null, 180, 30000, 0, 10,  60,  0,    15),
  ('evaluate_speaking',     'llm', 'groq', 'openai/gpt-oss-120b',    true,  2000, null,  3000, null, 30000, 0, 4,   15,  2500, 0),
  ('delf_speaking',         'llm', 'groq', 'openai/gpt-oss-120b',    true,  2000, null,  3000, null, 40000, 1, 2,   3,   3000, 0),
  ('conversation_turn',     'llm', 'groq', 'openai/gpt-oss-120b',    true,  400,  6000,  500,  null, 20000, 1, 8,   40,  1200, 0),
  ('scenario_conversation', 'llm', 'groq', 'openai/gpt-oss-120b',    true,  400,  7000,  500,  null, 20000, 1, 8,   30,  1500, 0),
  ('conversation_summary',  'llm', 'groq', 'openai/gpt-oss-120b',    true,  null, 9000,  2500, null, 35000, 1, 2,   6,   3500, 0),
  ('practice_generation',   'llm', 'groq', 'openai/gpt-oss-120b',    false, null, null,  5000, null, 40000, 1, 2,   5,   4500, 0),
  ('deck_generation',       'llm', 'groq', 'openai/gpt-oss-120b',    false, 60,   null,  5000, null, 40000, 1, 2,   5,   5000, 0),
  ('topic_suggestion',      'llm', 'groq', 'openai/gpt-oss-120b',    false, null, null,  900,  null, 20000, 0, 2,   5,   1200, 0),
  ('tts_generation',        'tts', 'xai',  'tts:ara',                false, 2000, null,  null, null, 30000, 0, 20,  100, 0,    0)
on conflict (feature) do nothing;

insert into public.ai_settings (id, max_requests_day, max_tokens_day, max_audio_seconds_day, max_cost_day, max_cost_month,
                                max_tokens_per_user_day, max_audio_per_user_day)
values (1, 2500, 180000, 25920, null, null, 40000, 1800)
on conflict (id) do nothing;

-- ------------------------------------------------------------------ 4. coste (NULL si no hay tarifa)
create or replace function public._ai_cost(p_provider text, p_model text, p_in int, p_out int, p_audio numeric, p_chars int)
returns numeric language sql stable security definer set search_path = '' as $$
  select case
    when p.provider is null then null
    when coalesce(p_in, 0) + coalesce(p_out, 0) > 0 and p.input_per_m is not null and p.output_per_m is not null
      then (coalesce(p_in, 0) * p.input_per_m + coalesce(p_out, 0) * p.output_per_m) / 1e6
    when coalesce(p_audio, 0) > 0 and p.audio_per_hour is not null
      then greatest(p_audio, p.min_audio_seconds) / 3600 * p.audio_per_hour
    when coalesce(p_chars, 0) > 0 and p.chars_per_m is not null
      then p_chars * p.chars_per_m / 1e6
    else null end
  from (select 1) one
  left join lateral (select * from public.ai_pricing x where x.provider = p_provider and x.model = p_model and x.effective_from <= now()
                     order by x.effective_from desc limit 1) p on true;
$$;

-- ------------------------------------------------------------------ 5. rechazo (registra metadata y vigila abusos)
create or replace function public._ai_reject(p_user uuid, f public.ai_features, p_request_id text, p_reason text, p_size int,
                                             p_retry_after int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.ai_settings; v_rejects int;
begin
  insert into public.ai_usage_events (user_id, feature, provider, model, request_id, status, reject_reason, input_size, finalized_at)
  values (p_user, f.feature, f.provider, f.model, p_request_id, 'rejected', p_reason, p_size, now())
  on conflict (user_id, feature, request_id) do update
    set status = 'rejected', reject_reason = excluded.reject_reason, created_at = now(), finalized_at = now()
    where public.ai_usage_events.status in ('rejected', 'failed', 'released', 'expired');
  -- Abuso por metadata: muchas peticiones rechazadas por ritmo/concurrencia en poco tiempo → bloqueo temporal
  if p_reason in ('user_rate', 'too_many_concurrent', 'input_too_large') then
    select * into s from public.ai_settings where id = 1;
    select count(*) into v_rejects from public.ai_usage_events
    where user_id = p_user and status = 'rejected' and reject_reason in ('user_rate', 'too_many_concurrent', 'input_too_large')
      and created_at > now() - make_interval(secs => s.abuse_window_s);
    if v_rejects >= s.abuse_strikes then
      insert into public.ai_user_state (user_id, abuse_state, blocked_until) values (p_user, 'temp_blocked', now() + make_interval(secs => s.abuse_block_s))
      on conflict (user_id) do update set abuse_state = 'temp_blocked', blocked_until = excluded.blocked_until, updated_at = now();
      perform public._log_security_event(p_user, 'ai_temp_blocked', jsonb_build_object('rejects', v_rejects, 'feature', f.feature));
    elsif v_rejects >= s.abuse_strikes / 2 then
      insert into public.ai_user_state (user_id, abuse_state) values (p_user, 'suspicious')
      on conflict (user_id) do update set abuse_state = 'suspicious', updated_at = now()
        where public.ai_user_state.abuse_state = 'normal';
    end if;
  end if;
  return jsonb_build_object('ok', false, 'reason', p_reason, 'retry_after_s', p_retry_after);
end; $$;

-- ------------------------------------------------------------------ 6. reserva ATÓMICA
/**
 * Decide y reserva en una sola transacción. Un candado por usuario serializa sus peticiones (ráfagas concurrentes
 * del mismo alumno no pueden leer «quedan 3» a la vez) y los contadores globales se bloquean con FOR UPDATE.
 * Devuelve { ok:true, usage_id, provider, model, timeout_ms, max_retries, max_output_tokens, ... } o
 * { ok:false, reason, retry_after_s }. Razones: unknown_feature, unauthorized, invalid_request, in_progress, duplicate,
 * abuse_blocked, feature_disabled, circuit_disabled, breaker_open, degraded, input_too_large, too_many_concurrent,
 * user_rate, user_daily, user_tokens_daily, user_audio_daily, global_degraded, global_limit.
 */
create or replace function public._ai_claim(p_user uuid, p_feature text, p_request_id text, p_input_size int default null,
                                            p_expected_tokens int default null, p_expected_audio numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  f public.ai_features; s public.ai_settings; m public.ai_model_allowlist; pl public.ai_policy_limits; st public.ai_user_state;
  e public.ai_usage_events; g public.ai_counters; mc public.ai_counters;
  v_day date := (now() at time zone 'utc')::date;
  v_scope text; v_enabled boolean; v_per_min int; v_per_day int; v_n int; v_oldest timestamptz;
  v_tokens int; v_audio numeric; v_cost numeric; v_month_cost numeric; v_user_tokens bigint; v_user_audio numeric;
  v_pct numeric := 0; v_p numeric; v_dim text := null; v_dim_scope text := null; v_level text := 'normal'; v_id bigint; d record;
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

  -- Reserva
  update public.ai_counters set requests = requests + 1, tokens = tokens + v_tokens, audio_seconds = audio_seconds + v_audio
  where day = v_day and scope in ('global', v_scope);
  insert into public.ai_user_counters (user_id, feature, day, requests, tokens, audio_seconds)
  values (p_user, p_feature, v_day, 1, v_tokens, v_audio)
  on conflict (user_id, feature, day) do update
    set requests = public.ai_user_counters.requests + 1, tokens = public.ai_user_counters.tokens + v_tokens,
        audio_seconds = public.ai_user_counters.audio_seconds + v_audio;
  insert into public.ai_usage_events (user_id, feature, provider, model, request_id, status, reserved_tokens, reserved_audio_seconds,
                                      input_size, counted_day)
  values (p_user, p_feature, f.provider, f.model, p_request_id, 'reserved', v_tokens, v_audio, p_input_size, v_day)
  on conflict (user_id, feature, request_id) do update
    set status = 'reserved', provider = excluded.provider, model = excluded.model, reject_reason = null,
        reserved_tokens = excluded.reserved_tokens, reserved_audio_seconds = excluded.reserved_audio_seconds,
        input_tokens = null, output_tokens = null, total_tokens = null, audio_seconds = null, estimated_cost = null,
        latency_ms = null, provider_latency_ms = null, attempts = 0, provider_error_category = null,
        input_size = excluded.input_size, counted_day = excluded.counted_day, created_at = now(), finalized_at = null
  returning id into v_id;

  return jsonb_build_object('ok', true, 'usage_id', v_id, 'provider', f.provider, 'model', f.model, 'kind', f.kind,
    'timeout_ms', f.timeout_ms, 'max_retries', f.max_retries, 'max_output_tokens', f.max_output_tokens,
    'max_input_chars', f.max_input_chars, 'max_context_chars', f.max_context_chars, 'max_audio_seconds', f.max_audio_seconds,
    'essential', f.essential, 'budget_level', v_level);
end; $$;

-- ------------------------------------------------------------------ 7. reconciliación
/**
 * Cierra una reserva con el uso REAL. p_status: 'ok' | 'failed' (se llamó al proveedor) | 'released' (no se llegó
 * a llamar: se devuelve todo). Idempotente: una reserva ya cerrada no se toca. Un fallo del proveedor (saturado,
 * caído, timeout, colgada) no gasta el cupo diario del alumno, pero sí cuenta en el global (el proveedor lo vio).
 */
create or replace function public._ai_finalize(p_usage_id bigint, p_status text, p_input_tokens int, p_output_tokens int,
                                               p_audio_seconds numeric, p_latency_ms int, p_provider_latency_ms int,
                                               p_attempts int, p_error_category text, p_claim_ms int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e public.ai_usage_events; s public.ai_settings; v_scope text;
  v_tokens int; v_audio numeric; v_cost numeric; v_req int; v_user_req int; v_fails int;
begin
  if p_status not in ('ok', 'failed', 'released') then raise exception 'Estado no válido'; end if;
  select * into e from public.ai_usage_events where id = p_usage_id for update;
  if e.id is null or e.status <> 'reserved' then return jsonb_build_object('ok', false, 'reason', 'not_reserved'); end if;
  v_scope := 'model:' || e.provider || '/' || e.model;

  v_tokens := case when p_status = 'released' then 0
                   else coalesce(p_input_tokens, 0) + coalesce(p_output_tokens, 0) end;
  v_audio := case when p_status = 'released' then 0 else coalesce(p_audio_seconds, 0) end;
  v_cost := case when p_status = 'released' then null
                 else public._ai_cost(e.provider, e.model, p_input_tokens, p_output_tokens, p_audio_seconds, null) end;
  v_req := case when p_status = 'released' then -1 else 0 end;
  v_user_req := case when p_status = 'released' or p_error_category in ('provider_busy', 'provider_down', 'timeout', 'stale', 'internal', 'not_configured')
                     then -1 else 0 end;

  -- Mismo orden de bloqueo que _ai_claim (global → modelo) para no crear interbloqueos
  perform 1 from public.ai_counters where day = e.counted_day and scope = 'global' for update;
  perform 1 from public.ai_counters where day = e.counted_day and scope = v_scope for update;
  update public.ai_counters
    set requests = greatest(0, requests + v_req), tokens = greatest(0, tokens + v_tokens - e.reserved_tokens),
        audio_seconds = greatest(0, audio_seconds + v_audio - e.reserved_audio_seconds), cost = cost + coalesce(v_cost, 0)
  where day = e.counted_day and scope in ('global', v_scope);
  update public.ai_user_counters
    set requests = greatest(0, requests + v_user_req), tokens = greatest(0, tokens + v_tokens - e.reserved_tokens),
        audio_seconds = greatest(0, audio_seconds + v_audio - e.reserved_audio_seconds)
  where user_id = e.user_id and feature = e.feature and day = e.counted_day;

  update public.ai_usage_events
    set status = p_status,
        input_tokens = p_input_tokens, output_tokens = p_output_tokens,
        total_tokens = case when p_input_tokens is null and p_output_tokens is null then null else coalesce(p_input_tokens, 0) + coalesce(p_output_tokens, 0) end,
        audio_seconds = p_audio_seconds, estimated_cost = v_cost, latency_ms = p_latency_ms, provider_latency_ms = p_provider_latency_ms,
        claim_ms = coalesce(p_claim_ms, claim_ms), attempts = coalesce(p_attempts, 0)::smallint,
        provider_error_category = case when p_status = 'ok' then null else p_error_category end, finalized_at = now()
  where id = e.id;

  -- Circuito automático: demasiados fallos del proveedor (caído / sin respuesta) en poco tiempo → abierto un rato
  if p_status = 'failed' and p_error_category in ('provider_down', 'timeout') then
    select * into s from public.ai_settings where id = 1;
    select count(*) into v_fails from public.ai_usage_events
    where status = 'failed' and provider_error_category in ('provider_down', 'timeout')
      and finalized_at > now() - make_interval(secs => s.breaker_window_s);
    if v_fails >= s.breaker_failures then
      update public.ai_settings set breaker_open_until = greatest(coalesce(breaker_open_until, now()), now() + make_interval(secs => s.breaker_cooldown_s)),
                                    updated_at = now() where id = 1;
    end if;
  end if;

  -- Abuso por metadata: audio siempre al máximo (≥ 95 %) muchas veces en una hora → marcado (sin bloquear)
  if p_status = 'ok' and coalesce(p_audio_seconds, 0) > 0 then
    if (select count(*) from public.ai_usage_events u join public.ai_features f on f.feature = u.feature
        where u.user_id = e.user_id and u.status = 'ok' and u.created_at > now() - interval '1 hour'
          and f.max_audio_seconds is not null and u.audio_seconds >= f.max_audio_seconds * 0.95) >= 10 then
      insert into public.ai_user_state (user_id, abuse_state) values (e.user_id, 'suspicious')
      on conflict (user_id) do update set abuse_state = 'suspicious', updated_at = now() where public.ai_user_state.abuse_state = 'normal';
    end if;
  end if;
  return jsonb_build_object('ok', true, 'estimated_cost', v_cost);
end; $$;

/** Reservas colgadas de todos los usuarios (cron): se cierran como fallo 'stale' y se devuelve lo reservado. */
create or replace function public._ai_reap_stale()
returns int language plpgsql security definer set search_path = '' as $$
declare d record; v_n int := 0; v_stale int;
begin
  select stale_reservation_s into v_stale from public.ai_settings where id = 1;
  for d in select id from public.ai_usage_events where status = 'reserved' and created_at < now() - make_interval(secs => v_stale) loop
    perform public._ai_finalize(d.id, 'failed', null, null, null, null, null, 0, 'stale');
    v_n := v_n + 1;
  end loop;
  -- Bloqueos temporales vencidos vuelven a «suspicious» (nunca hay bloqueo permanente automático)
  update public.ai_user_state set abuse_state = 'suspicious', blocked_until = null, updated_at = now()
  where abuse_state = 'temp_blocked' and blocked_until < now();
  return v_n;
end; $$;

-- ------------------------------------------------------------------ 8. para el alumno: usos restantes HOY
/** Solo las funciones visibles del alumno que llama: cupo diario, usados y si están disponibles ahora. */
create or replace function public.get_my_ai_allowance()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_day date := (now() at time zone 'utc')::date; s public.ai_settings; v_policy text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into s from public.ai_settings where id = 1;
  select policy into v_policy from public.ai_user_state where user_id = v_user;
  return (select coalesce(json_agg(json_build_object(
            'feature', f.feature,
            'limit', coalesce(pl.per_day, f.per_day),
            'used', coalesce(c.requests, 0),
            'remaining', greatest(0, coalesce(pl.per_day, f.per_day) - coalesce(c.requests, 0)),
            'available', coalesce(pl.enabled, f.enabled) and s.circuit_state <> 'disabled'
                         and (s.circuit_state = 'normal' or f.essential)
                         and coalesce(s.breaker_open_until, now() - interval '1 second') < now())
          order by f.feature), '[]')
          from public.ai_features f
          left join public.ai_policy_limits pl on pl.feature = f.feature and pl.policy = coalesce(v_policy, 'default')
          left join public.ai_user_counters c on c.user_id = v_user and c.feature = f.feature and c.day = v_day
          where f.feature in ('evaluate_writing', 'carnet_correction', 'speech_transcription', 'evaluate_speaking',
                              'conversation_turn', 'scenario_conversation', 'deck_generation', 'practice_generation'));
end; $$;

-- ------------------------------------------------------------------ 9. informes internos (solo service_role)
create or replace view public.ai_usage_report_daily with (security_invoker = true) as
select counted_day as day, feature, provider, model,
       count(*) filter (where status in ('ok', 'failed', 'expired')) as requests,
       count(*) filter (where status = 'ok') as ok,
       count(*) filter (where status in ('failed', 'expired')) as failures,
       count(*) filter (where provider_error_category = 'provider_busy') as provider_429,
       count(*) filter (where provider_error_category = 'timeout') as timeouts,
       count(*) filter (where status = 'rejected') as rejected,
       count(*) filter (where status = 'rejected' and reject_reason in ('user_rate', 'user_daily', 'user_tokens_daily', 'user_audio_daily', 'too_many_concurrent', 'abuse_blocked')) as user_limited,
       count(*) filter (where status = 'rejected' and reject_reason in ('global_limit', 'global_degraded')) as global_limited,
       coalesce(sum(input_tokens), 0) as input_tokens, coalesce(sum(output_tokens), 0) as output_tokens,
       coalesce(sum(total_tokens), 0) as total_tokens, round(coalesce(sum(audio_seconds), 0), 1) as audio_seconds,
       sum(estimated_cost) as estimated_cost,
       round(avg(provider_latency_ms) filter (where status = 'ok')) as avg_provider_ms,
       round(avg(latency_ms - provider_latency_ms) filter (where status = 'ok')) as avg_gateway_overhead_ms,
       round(avg(claim_ms)) as avg_claim_ms
from public.ai_usage_events group by 1, 2, 3, 4;

create or replace view public.ai_usage_report_top_users with (security_invoker = true) as
select counted_day as day, user_id, count(*) filter (where status in ('ok', 'failed')) as requests,
       coalesce(sum(total_tokens), 0) as tokens, round(coalesce(sum(audio_seconds), 0), 1) as audio_seconds,
       sum(estimated_cost) as estimated_cost, count(*) filter (where status = 'rejected') as rejected
from public.ai_usage_events group by 1, 2;

revoke all on public.ai_usage_report_daily, public.ai_usage_report_top_users from anon, authenticated;

-- ------------------------------------------------------------------ 10. idempotencia de Parler (request_id)
alter table public.speaking_attempts add column if not exists request_id text check (request_id ~ '^[A-Za-z0-9:_.-]{1,100}$');
create unique index if not exists speaking_attempts_request on public.speaking_attempts (user_id, request_id) where request_id is not null;

-- ------------------------------------------------------------------ 11. analítica anónima: 2 eventos genéricos
alter table public.product_events drop constraint if exists product_events_event_check;
alter table public.product_events add constraint product_events_event_check check (event in (
  'app_opened', 'screen_viewed', 'route_not_found', 'home_loaded',
  'lesson_started', 'lesson_completed', 'lesson_abandoned', 'review_started', 'review_completed',
  'delf_started', 'delf_completed', 'scenario_started', 'scenario_completed',
  'writing_submitted', 'speaking_submitted', 'data_exported',
  'auth_error', 'network_error', 'app_error', 'ai_limit_shown', 'ai_unavailable_shown'));

-- ------------------------------------------------------------------ 12. permisos
revoke all on function public._ai_cost(text, text, int, int, numeric, int), public._ai_reject(uuid, public.ai_features, text, text, int, int),
  public._ai_claim(uuid, text, text, int, int, numeric), public._ai_finalize(bigint, text, int, int, numeric, int, int, int, text, int),
  public._ai_reap_stale() from public, anon, authenticated;
grant execute on function public._ai_claim(uuid, text, text, int, int, numeric),
  public._ai_finalize(bigint, text, int, int, numeric, int, int, int, text, int), public._ai_reap_stale() to service_role;
revoke all on function public.get_my_ai_allowance() from public, anon;
grant execute on function public.get_my_ai_allowance() to authenticated;

-- ------------------------------------------------------------------ 13. cron: reservas colgadas cada 5 minutos
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ouioui-ai-reap-stale';
    perform cron.schedule('ouioui-ai-reap-stale', '*/5 * * * *', 'select public._ai_reap_stale()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: ejecutar public._ai_reap_stale() periódicamente (%).', sqlerrm;
end $$;

-- ------------------------------------------------------------------ 14. retención (v12 + uso de IA)
-- ai_usage_events (con user_id): 90 días · contadores por usuario: 35 días · contadores globales y umbrales: 13 meses
create or replace function public._purge_old_records()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.security_events where created_at < now() - interval '90 days';
  update public.ai_generations set user_id = null, input = null, topic = null
  where created_at < now() - interval '180 days' and (user_id is not null or input is not null or topic is not null);
  delete from public.conversation_messages m using public.conversations c
  where c.id = m.conversation_id and c.created_at < now() - interval '365 days';
  delete from public.content_reports where status <> 'open' and created_at < now() - interval '365 days';
  delete from public.product_events where created_at < now() - interval '13 months';
  delete from public.product_event_quota where hour < now() - interval '2 days';
  delete from public.ai_usage_events where created_at < now() - interval '90 days' and status <> 'reserved';
  delete from public.ai_user_counters where day < (now() at time zone 'utc')::date - 35;
  delete from public.ai_counters where day < (now() at time zone 'utc')::date - interval '13 months';
  delete from public.ai_threshold_events where day < (now() at time zone 'utc')::date - interval '13 months';
end; $$;
revoke all on function public._purge_old_records() from public, anon, authenticated;

-- ------------------------------------------------------------------ 15. exportar mis datos (v12 + ai_usage)
create or replace function public.export_my_data()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return json_build_object(
    'format', 'ouioui-export-1',
    'exported_at', now(),
    'account', (select json_build_object('email', u.email, 'created_at', u.created_at) from auth.users u where u.id = v_user),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p where p.id = v_user),
    'game', (select to_jsonb(g) - 'user_id' from public.user_game_state g where g.user_id = v_user),
    'path_progress', (select coalesce(json_agg(json_build_object('node', n.slug, 'status', x.status, 'best_score', x.best_score,
                        'mastery', x.mastery, 'attempts', x.attempts, 'first_completed_at', x.first_completed_at)), '[]')
                      from public.user_node_progress x join public.lesson_nodes n on n.id = x.node_id where x.user_id = v_user),
    'learning_evidence', (select coalesce(json_agg(json_build_object('at', e.occurred_at, 'source', e.source, 'skill', e.skill,
                            'concept', e.concept, 'outcome', e.outcome, 'weight', e.weight) order by e.occurred_at), '[]')
                          from public.learning_evidence e where e.user_id = v_user),
    'mistakes', (select coalesce(json_agg(to_jsonb(x) - 'user_id'), '[]') from public.user_errors x where x.user_id = v_user),
    'concept_mastery', (select coalesce(json_agg(to_jsonb(x) - 'user_id'), '[]') from public.user_skill_mastery x where x.user_id = v_user),
    'vocabulary_reviews', (select coalesce(json_agg(json_build_object('word', c.french, 'state', to_jsonb(s) - 'user_id' - 'card_id')), '[]')
                           from public.user_card_state s join public.vocabulary_cards c on c.id = s.card_id where s.user_id = v_user),
    'personal_vocabulary', (select coalesce(json_agg(json_build_object('french', c.french, 'meaning', c.spanish, 'example', c.example_fr,
                              'created_at', c.created_at)), '[]') from public.vocabulary_cards c where c.owner_id = v_user),
    'favorites', (select coalesce(json_agg(json_build_object('kind', f.kind, 'text', f.text_fr, 'detail', f.detail, 'source', f.source,
                    'created_at', f.created_at)), '[]') from public.favorites f where f.user_id = v_user),
    'notebook', (select coalesce(json_agg(json_build_object('text', n.text_fr, 'translation', n.translation, 'note', n.note,
                   'created_at', n.created_at, 'updated_at', n.updated_at,
                   'corrections', (select coalesce(json_agg(json_build_object('original', c.original_text, 'suggestion', c.suggestion,
                                     'decision', c.decision, 'decided_at', c.decided_at)), '[]')
                                   from public.notebook_corrections c where c.entry_id = n.id))), '[]')
                 from public.notebook_entries n where n.user_id = v_user),
    'writing', (select coalesce(json_agg(json_build_object('prompt', w.slug, 'text', s.text, 'words', s.word_count, 'created_at', s.created_at,
                  'score', ev.overall_score, 'corrected_text', ev.result->>'corrected_text')), '[]')
                from public.writing_submissions s join public.writing_prompts w on w.id = s.prompt_id
                left join public.writing_evaluations ev on ev.submission_id = s.id where s.user_id = v_user),
    'speaking', (select coalesce(json_agg(json_build_object('prompt', p.slug, 'transcript', a.transcript, 'duration_s', a.duration_s,
                   'created_at', a.created_at, 'feedback', a.evaluation->>'task_feedback_es')), '[]')
                 from public.speaking_attempts a join public.speaking_prompts p on p.id = a.prompt_id where a.user_id = v_user),
    'conversations', (select coalesce(json_agg(json_build_object('created_at', c.created_at, 'summary', c.summary,
                        'messages', (select coalesce(json_agg(json_build_object('role', m.role, 'text', m.content, 'at', m.created_at) order by m.created_at), '[]')
                                     from public.conversation_messages m where m.conversation_id = c.id))), '[]')
                      from public.conversations c where c.user_id = v_user),
    'delf', (select coalesce(json_agg(json_build_object('exam', e.slug, 'mode', a.mode, 'status', a.status, 'started_at', a.started_at,
               'finished_at', a.finished_at, 'result', a.result)), '[]')
             from public.delf_attempts a join public.delf_exams e on e.id = a.exam_id where a.user_id = v_user),
    'missions', (select coalesce(json_agg(json_build_object('mission', m.slug, 'status', x.status, 'context', x.context,
                   'completed_at', x.completed_at)), '[]')
                 from public.mission_progress x join public.missions m on m.id = x.mission_id where x.user_id = v_user),
    'weekly_plans', (select coalesce(json_agg(json_build_object('week_start', w.week_start, 'items', w.items)), '[]')
                     from public.weekly_plans w where w.user_id = v_user),
    'achievements', (select coalesce(json_agg(json_build_object('achievement', a.title, 'at', ua.unlocked_at)), '[]')
                     from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id where ua.user_id = v_user),
    -- v13: metadata de uso de IA del propio alumno (sin textos, sin configuración, sin precios ni datos de otros)
    'ai_usage', (select coalesce(json_agg(json_build_object('feature', u.feature, 'status', u.status, 'at', u.created_at,
                   'input_tokens', u.input_tokens, 'output_tokens', u.output_tokens, 'audio_seconds', u.audio_seconds)
                   order by u.created_at), '[]')
                 from public.ai_usage_events u where u.user_id = v_user and u.status in ('ok', 'failed', 'rejected')));
end; $$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

commit;
