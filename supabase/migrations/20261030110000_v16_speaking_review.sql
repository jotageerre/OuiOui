-- =====================================================================
-- OuiOui · Iteración 15 · Fase 2 · Parler con transcripción editable + historial «Mis audios» (2026-10-30)
--
-- Flujo: grabar → transcribir (STT, no gasta usos) → revisar/editar → confirmar → evaluar (1 uso) → guardar.
--   · speaking_drafts: el borrador entre la transcripción y la confirmación. Tabla APARTE de speaking_attempts a propósito:
--     los intentos alimentan XP, rachas, estadísticas, evidencias y estructuras, y un borrador sin confirmar no debe tocar nada.
--     Al evaluar se crea el intento (como siempre) y se borra el borrador. NO se guarda audio: solo texto.
--   · speaking_attempts.stt_transcript: lo que reconoció el STT cuando el alumno lo editó. `transcript` sigue siendo el texto
--     evaluado (significado histórico intacto → los intentos antiguos se leen igual: original = transcript).
--   · get_my_audios / get_my_audio: historial y detalle (solo del usuario; RLS + auth.uid()).
--   · discard_speaking_draft: «Volver a grabar».
-- No modifica funciones existentes ni datos. Sin RPC críticas.
-- =====================================================================
begin;

create table if not exists public.speaking_drafts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  prompt_id   bigint not null references public.speaking_prompts (id) on delete cascade,
  node_id     bigint references public.lesson_nodes (id) on delete set null,
  request_id  text not null check (request_id ~ '^[A-Za-z0-9:_.-]{1,100}$'),   -- id de la grabación (idempotencia del STT)
  transcript  text not null check (char_length(transcript) between 1 and 2000), -- reconocimiento de voz, tal cual
  edited_text text check (char_length(edited_text) <= 2000),                    -- última versión del alumno si la evaluación falló
  duration_s  numeric(6, 2),
  created_at  timestamptz not null default now(),
  unique (user_id, request_id)
);
create index if not exists speaking_drafts_user on public.speaking_drafts (user_id, created_at desc);

alter table public.speaking_drafts enable row level security;
drop policy if exists "solo el dueño" on public.speaking_drafts;
create policy "solo el dueño" on public.speaking_drafts for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.speaking_drafts from anon, authenticated;
grant select on public.speaking_drafts to authenticated;   -- escribe solo la Edge Function (service_role) y discard_speaking_draft

-- Mismo freno por usuario que el resto de tablas de contenido propio (100/día); los borradores son baratos pero no infinitos
drop trigger if exists speaking_drafts_rate on public.speaking_drafts;
create trigger speaking_drafts_rate before insert on public.speaking_drafts
  for each row execute function public._row_rate_limit('100', 'user_id');

alter table public.speaking_attempts add column if not exists stt_transcript text check (char_length(stt_transcript) <= 2000);

-- ------------------------------------------------------------------ historial
create or replace function public._speaking_score(ev jsonb)
returns int language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(ev->'task_completion') = 'number' and jsonb_typeof(ev->'grammar') = 'number'
                   and jsonb_typeof(ev->'vocabulary') = 'number'
              then round(((ev->>'task_completion')::numeric + (ev->>'grammar')::numeric + (ev->>'vocabulary')::numeric) / 3)::int end;
$$;

/** «Mis audios»: intentos con respuesta libre (evaluados o solo transcritos) y borradores sin enviar. Repetir/shadowing no entran. */
create or replace function public.get_my_audios(p_limit int default 50)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(x order by x.created_at desc) from (
      select * from (
        select a.id, 'attempt'::text as kind, a.created_at, p.prompt_fr as title, p.level, a.status,
               public._speaking_score(a.evaluation) as score, a.prompt_id, a.node_id,
               left(a.transcript, 140) as excerpt, (a.stt_transcript is not null and a.stt_transcript <> a.transcript) as edited,
               n.title as origin
        from public.speaking_attempts a
        join public.speaking_prompts p on p.id = a.prompt_id
        left join public.lesson_nodes n on n.id = coalesce(a.node_id, p.node_id)
        where a.user_id = v_user and p.kind <> 'repeat' and a.status in ('evaluated', 'transcribed') and a.transcript is not null
        union all
        select d.id, 'draft', d.created_at, p.prompt_fr, p.level, 'draft', null::int, d.prompt_id, d.node_id,
               left(coalesce(d.edited_text, d.transcript), 140), (d.edited_text is not null and d.edited_text <> d.transcript),
               n.title
        from public.speaking_drafts d
        join public.speaking_prompts p on p.id = d.prompt_id
        left join public.lesson_nodes n on n.id = coalesce(d.node_id, p.node_id)
        where d.user_id = v_user
      ) u order by u.created_at desc limit least(greatest(p_limit, 1), 100)) x), '[]'::json);
end; $$;

/** Detalle completo de un intento o borrador del propio usuario (null si no existe o es de otra persona). */
create or replace function public.get_my_audio(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); r json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select json_build_object(
      'id', a.id, 'kind', 'attempt', 'created_at', a.created_at, 'status', a.status, 'prompt_id', a.prompt_id, 'node_id', a.node_id,
      'title', p.prompt_fr, 'instruction', p.instruction_es, 'level', p.level, 'origin', n.title,
      'duration_s', a.duration_s, 'original', coalesce(a.stt_transcript, a.transcript), 'final', a.transcript,
      'edited', (a.stt_transcript is not null and a.stt_transcript <> a.transcript),
      'score', public._speaking_score(a.evaluation), 'evaluation', a.evaluation)
    into r
  from public.speaking_attempts a
  join public.speaking_prompts p on p.id = a.prompt_id
  left join public.lesson_nodes n on n.id = coalesce(a.node_id, p.node_id)
  where a.id = p_id and a.user_id = v_user;
  if r is not null then return r; end if;
  select json_build_object(
      'id', d.id, 'kind', 'draft', 'created_at', d.created_at, 'status', 'draft', 'prompt_id', d.prompt_id, 'node_id', d.node_id,
      'title', p.prompt_fr, 'instruction', p.instruction_es, 'level', p.level, 'origin', n.title,
      'duration_s', d.duration_s, 'original', d.transcript, 'final', coalesce(d.edited_text, d.transcript),
      'edited', (d.edited_text is not null and d.edited_text <> d.transcript), 'score', null, 'evaluation', null)
    into r
  from public.speaking_drafts d
  join public.speaking_prompts p on p.id = d.prompt_id
  left join public.lesson_nodes n on n.id = coalesce(d.node_id, p.node_id)
  where d.id = p_id and d.user_id = v_user;
  return r;
end; $$;

/** «Volver a grabar» / descartar: borra el borrador propio. */
create or replace function public.discard_speaking_draft(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_n int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  delete from public.speaking_drafts where id = p_id and user_id = v_user;
  get diagnostics v_n = row_count;
  return v_n > 0;
end; $$;

-- ------------------------------------------------------------------ retención de borradores (14 días, de verdad)
/** Borra los borradores sin enviar con más de p_days días (de todos los usuarios). Cron diario; la Edge Function limpia además los del usuario al transcribir. */
create or replace function public._purge_speaking_drafts(p_days int default 14)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from public.speaking_drafts where created_at < now() - make_interval(days => greatest(p_days, 1));
  get diagnostics v_n = row_count;
  return v_n;
end; $$;
revoke all on function public._purge_speaking_drafts(int) from public, anon, authenticated;
grant execute on function public._purge_speaking_drafts(int) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ouioui-purge-speaking-drafts';
    perform cron.schedule('ouioui-purge-speaking-drafts', '40 3 * * *', 'select public._purge_speaking_drafts()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: ejecutar public._purge_speaking_drafts() cada día (%).', sqlerrm;
end $$;

revoke all on function public._speaking_score(jsonb) from public, anon, authenticated;
revoke all on function public.get_my_audios(int), public.get_my_audio(uuid), public.discard_speaking_draft(uuid) from public, anon;
grant execute on function public.get_my_audios(int), public.get_my_audio(uuid), public.discard_speaking_draft(uuid) to authenticated;
-- _speaking_score la usan las funciones security definer (dueño), no la app

commit;
