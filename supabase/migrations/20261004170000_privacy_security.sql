-- =====================================================================
-- OuiOui v4 · Privacidad, reportes de contenido y registro de seguridad
--
-- 1. Nombre de usuario validado en el servidor (2–24 caracteres, sin control ni HTML).
--    El nombre por defecto ya NO se deriva del email (antes: parte local del email,
--    visible ahora en las ligas). Se corrigen los perfiles que lo usaban.
-- 2. Estado del contenido IA: approved / generated / reported / rejected.
-- 3. «⋯ → Reportar problema»: content_reports + report_content() con límite diario.
--    El contenido generado por IA reportado deja de mostrarse; el curado se oculta
--    con 3 reportes de personas distintas, hasta revisión.
-- 4. security_events: registro mínimo (sin contraseñas, claves, audio ni textos privados).
-- 5. Retención: limpieza periódica de registros (pg_cron).
-- Idempotente y sin borrar progreso.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. NOMBRE DE USUARIO
-- ---------------------------------------------------------------------
/** Limpia un nombre: sin caracteres de control ni < > (HTML), espacios normalizados, 2–24 caracteres. */
create or replace function public._clean_username(p text)
returns text language sql immutable set search_path = '' as $$
  select case when char_length(c) between 2 and 24 then c end
  from (select btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p, ''), '<[^>]*>', '', 'g'),
                                                 '[[:cntrl:]<>"`]', '', 'g'), '\s+', ' ', 'g')) as c) x;
$$;

create or replace function public._default_username()
returns text language sql volatile set search_path = '' as $$
  select 'Alumno ' || lpad((floor(random() * 10000))::int::text, 4, '0');
$$;

-- Perfil nuevo: nombre elegido (validado) o un nombre neutro. Nunca parte del email.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(public._clean_username(new.raw_user_meta_data->>'username'), public._default_username()));
  return new;
end; $$;

-- Perfiles existentes cuyo nombre era la parte local del email (no la eligieron)
update public.profiles p
set username = public._default_username()
from auth.users u
where u.id = p.id
  and lower(p.username) = lower(split_part(u.email, '@', 1))
  and coalesce(u.raw_user_meta_data->>'username', '') = '';
-- Nombres existentes no válidos (vacíos, demasiado largos, con < >…) → limpiados o neutros
update public.profiles
set username = coalesce(public._clean_username(username), public._default_username())
where public._clean_username(username) is distinct from username;

do $$ begin
  alter table public.profiles add constraint profiles_username_check
    check (char_length(username) between 2 and 24 and username !~ '[[:cntrl:]<>"`]');
exception when duplicate_object then null; end $$;

create or replace function public.update_username(p_username text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_name text := public._clean_username(p_username);
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if v_name is null then raise exception 'INVALID_USERNAME'; end if;
  update public.profiles set username = v_name where id = v_user;
  return json_build_object('username', v_name);
end; $$;

-- ---------------------------------------------------------------------
-- 2. ESTADO DEL CONTENIDO
-- ---------------------------------------------------------------------
alter table public.exercises drop constraint if exists exercises_status_check;
alter table public.exercises add constraint exercises_status_check
  check (status in ('approved', 'generated', 'reported', 'rejected'));
alter table public.vocabulary_cards drop constraint if exists vocabulary_cards_status_check;
alter table public.vocabulary_cards add constraint vocabulary_cards_status_check
  check (status in ('approved', 'generated', 'reported', 'rejected'));

-- ---------------------------------------------------------------------
-- 3. REPORTES
-- ---------------------------------------------------------------------
create table if not exists public.content_reports (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles(id) on delete set null,
  target_type text not null check (target_type in ('exercise', 'card', 'conversation', 'writing_eval', 'speaking_eval', 'grammar_topic')),
  target_id   text not null check (char_length(target_id) <= 64),
  reason      text not null check (reason in ('wrong_answer', 'translation', 'audio', 'offensive', 'unclear', 'ai_error', 'other')),
  comment     text check (char_length(comment) <= 300),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at  timestamptz not null default now()
);
create index if not exists content_reports_target on public.content_reports (target_type, target_id);
create unique index if not exists content_reports_once on public.content_reports (user_id, target_type, target_id);

alter table public.content_reports enable row level security;
drop policy if exists "solo el dueño" on public.content_reports;
create policy "solo el dueño" on public.content_reports for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.content_reports from anon, authenticated;
grant select on public.content_reports to authenticated;

create or replace function public.report_content(p_target_type text, p_target_id text, p_reason text, p_comment text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_comment text := nullif(btrim(regexp_replace(coalesce(p_comment, ''), '[[:cntrl:]]', ' ', 'g')), '');
  v_count   int;
  v_ex      bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_target_type not in ('exercise', 'card', 'conversation', 'writing_eval', 'speaking_eval', 'grammar_topic')
     or p_reason not in ('wrong_answer', 'translation', 'audio', 'offensive', 'unclear', 'ai_error', 'other')
     or p_target_id is null or char_length(p_target_id) > 64 or p_target_id !~ '^[0-9a-zA-Z-]+$' then
    raise exception 'INVALID_REPORT';
  end if;
  if v_comment is not null and char_length(v_comment) > 300 then v_comment := left(v_comment, 300); end if;
  if (select count(*) from public.content_reports where user_id = v_user and created_at > now() - interval '1 day') >= 20 then
    -- Se devuelve el error (en vez de lanzarlo) para que el evento de seguridad no se deshaga
    perform public._log_security_event(v_user, 'report_rate_limited', jsonb_build_object('target_type', p_target_type));
    return json_build_object('ok', false, 'error', 'RATE_LIMITED');
  end if;

  insert into public.content_reports (user_id, target_type, target_id, reason, comment)
  values (v_user, p_target_type, p_target_id, p_reason, v_comment)
  on conflict (user_id, target_type, target_id) do nothing;

  -- Ocultar: lo generado por IA con 1 reporte; lo curado con 3 personas distintas (hasta revisión)
  select count(distinct user_id) into v_count from public.content_reports
  where target_type = p_target_type and target_id = p_target_id and status = 'open';
  if p_target_type = 'exercise' and p_target_id ~ '^[0-9]+$' then
    v_ex := p_target_id::bigint;
    update public.exercises set status = 'reported'
    where id = v_ex and ((status = 'generated') or (status = 'approved' and v_count >= 3));
  elsif p_target_type = 'card' and p_target_id ~ '^[0-9]+$' then
    update public.vocabulary_cards set status = 'reported'
    where id = p_target_id::bigint and ((status = 'generated') or (status = 'approved' and v_count >= 3));
  end if;
  return json_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------------
-- 4. REGISTRO DE SEGURIDAD
-- ---------------------------------------------------------------------
create table if not exists public.security_events (
  id         bigint generated always as identity primary key,
  user_id    uuid,                 -- sin FK: el evento sobrevive al borrado de la cuenta (se anonimiza abajo)
  event      text not null check (char_length(event) <= 60),
  detail     jsonb check (detail is null or pg_column_size(detail) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists security_events_recent on public.security_events (created_at desc);
alter table public.security_events enable row level security;   -- sin políticas: solo el servidor
revoke all on public.security_events from anon, authenticated;

/** Registra un evento. `detail` solo debe llevar metadatos (tipos, contadores), nunca textos ni secretos. */
create or replace function public._log_security_event(p_user uuid, p_event text, p_detail jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.security_events (user_id, event, detail) values (p_user, left(p_event, 60), p_detail);
$$;

-- Al borrar una cuenta: sus eventos quedan sin identificar
create or replace function public._anonymize_security_events()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.security_events set user_id = null where user_id = old.id;
  return old;
end; $$;
drop trigger if exists profiles_anonymize_security on public.profiles;
create trigger profiles_anonymize_security after delete on public.profiles
  for each row execute function public._anonymize_security_events();

-- ---------------------------------------------------------------------
-- 5. RETENCIÓN (minimización de datos)
-- ---------------------------------------------------------------------
create or replace function public._purge_old_records()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.security_events where created_at < now() - interval '90 days';
  -- Registro de IA: a los 180 días se quitan usuario y parámetros (se conservan coste y estado agregables)
  update public.ai_generations set user_id = null, input = null, topic = null
  where created_at < now() - interval '180 days' and (user_id is not null or input is not null or topic is not null);
  -- Mensajes de conversación: 12 meses (el resumen de la conversación se conserva)
  delete from public.conversation_messages m using public.conversations c
  where c.id = m.conversation_id and c.created_at < now() - interval '365 days';
  delete from public.content_reports where status <> 'open' and created_at < now() - interval '365 days';
end; $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ouioui-purge-old-records';
    perform cron.schedule('ouioui-purge-old-records', '30 3 * * *', 'select public._purge_old_records()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: ejecutar public._purge_old_records() periódicamente (%).', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- PERMISOS
-- ---------------------------------------------------------------------
revoke all on function public._clean_username(text), public._default_username(), public._log_security_event(uuid, text, jsonb),
  public._anonymize_security_events(), public._purge_old_records()
  from public, anon, authenticated;
grant execute on function public._log_security_event(uuid, text, jsonb) to service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;  -- solo como trigger
revoke all on function public.update_username(text), public.report_content(text, text, text, text) from public, anon;
grant execute on function public.update_username(text), public.report_content(text, text, text, text) to authenticated;
