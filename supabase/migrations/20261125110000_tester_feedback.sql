-- =====================================================================
-- OuiOui · Reportes de los testers (test cerrado)
-- Tabla + RPC con validación, saneado y límite diario. Solo METADATOS técnicos y un comentario escrito por la persona:
-- nunca grabaciones, textos de respuestas ni datos personales (la app no los envía y el servidor limita el formato).
-- Aditiva: no toca tablas existentes. Reversión: ver docs/beta-readiness-report.md.
-- =====================================================================
create table if not exists public.tester_feedback (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  category    text not null check (category in ('technical', 'translation', 'conjugation', 'grammar', 'image', 'audio', 'speech', 'ai_evaluation', 'suggestion')),
  screen      text check (screen is null or screen ~ '^[A-Za-z0-9/_\[\]-]{1,60}$'),
  item_id     text check (item_id is null or item_id ~ '^[A-Za-z0-9:_.-]{1,80}$'),
  level       text check (level is null or level in ('A2', 'B1', 'B2', 'C1')),
  comment     text check (comment is null or char_length(comment) <= 600),
  app_version text check (app_version is null or char_length(app_version) <= 24),
  platform    text check (platform is null or platform in ('android', 'ios', 'web')),
  os_version  text check (os_version is null or char_length(os_version) <= 24),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at  timestamptz not null default now()
);
create index if not exists tester_feedback_user_time on public.tester_feedback (user_id, created_at desc);
create index if not exists tester_feedback_status on public.tester_feedback (status, created_at desc);

alter table public.tester_feedback enable row level security;
drop policy if exists "feedback: lectura propia" on public.tester_feedback;
create policy "feedback: lectura propia" on public.tester_feedback for select to authenticated using (user_id = (select auth.uid()));
revoke all on table public.tester_feedback from public, anon, authenticated;
grant select on table public.tester_feedback to authenticated;   -- escribir SOLO mediante la RPC

create or replace function public.submit_tester_feedback(
  p_category text, p_screen text default null, p_item_id text default null, p_level text default null,
  p_comment text default null, p_app_version text default null, p_platform text default null, p_os_version text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_comment text := nullif(btrim(regexp_replace(coalesce(p_comment, ''), '[[:cntrl:]]', ' ', 'g')), '');
  v_id bigint;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_category not in ('technical', 'translation', 'conjugation', 'grammar', 'image', 'audio', 'speech', 'ai_evaluation', 'suggestion') then
    raise exception 'invalid_category';
  end if;
  -- límite diario por persona (anti-abuso)
  perform pg_advisory_xact_lock(hashtextextended('tester_feedback:' || v_user::text, 0));
  if (select count(*) from public.tester_feedback where user_id = v_user and created_at > now() - interval '1 day') >= 30 then
    return json_build_object('ok', false, 'error', 'RATE_LIMITED');
  end if;
  insert into public.tester_feedback (user_id, category, screen, item_id, level, comment, app_version, platform, os_version)
  values (v_user, p_category,
          case when p_screen ~ '^[A-Za-z0-9/_\[\]-]{1,60}$' then p_screen end,
          case when p_item_id ~ '^[A-Za-z0-9:_.-]{1,80}$' then p_item_id end,
          case when p_level in ('A2', 'B1', 'B2', 'C1') then p_level end,
          left(v_comment, 600), left(p_app_version, 24),
          case when p_platform in ('android', 'ios', 'web') then p_platform end, left(p_os_version, 24))
  returning id into v_id;
  return json_build_object('ok', true, 'id', v_id);
end; $$;
revoke all on function public.submit_tester_feedback(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_tester_feedback(text, text, text, text, text, text, text, text) to authenticated;
