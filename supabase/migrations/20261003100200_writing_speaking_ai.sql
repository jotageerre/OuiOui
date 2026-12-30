-- =====================================================================
-- OuiOui · Migración 006: Écrire, Parler, IA, racha, Home y Perfil
--
-- Solo AÑADE (idempotente). La IA es una capa de expansión: todo lo de
-- aquí funciona sin XAI_API_KEY (entregar textos, grabar y autoevaluarse,
-- rachas, estadísticas); la evaluación con Grok se añade por Edge Functions.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. ÉCRIRE
-- ---------------------------------------------------------------------
create table if not exists public.writing_prompts (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  title       text not null,
  task_fr     text not null,                      -- consigna en francés
  task_es     text not null,                      -- la misma consigna explicada en español
  context_es  text,
  objectives  text[] not null default '{}',       -- qué debe demostrar el texto
  hint_words  text[] not null default '{}',       -- palabras orientativas
  min_words   int not null check (min_words between 10 and 400),
  max_words   int not null check (max_words between 20 and 600),
  text_type   text not null check (text_type in ('message', 'email', 'story', 'opinion', 'description', 'letter')),
  concept     text references public.learning_concepts(key) on delete set null,
  node_id     bigint references public.lesson_nodes(id) on delete set null,
  source      text not null default 'curated' check (source in ('curated', 'ai')),
  created_at  timestamptz not null default now(),
  check (max_words > min_words)
);

create table if not exists public.writing_submissions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  prompt_id   bigint not null references public.writing_prompts(id) on delete cascade,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  text        text not null check (char_length(text) between 1 and 4000),
  word_count  int not null,
  status      text not null default 'submitted' check (status in ('submitted', 'evaluated', 'failed', 'ai_unavailable')),
  node_id     bigint references public.lesson_nodes(id) on delete set null,
  previous_id uuid references public.writing_submissions(id) on delete set null, -- versión anterior (comparar)
  created_at  timestamptz not null default now()
);
create index if not exists writing_submissions_user on public.writing_submissions (user_id, created_at desc);

create table if not exists public.writing_evaluations (
  submission_id   uuid primary key references public.writing_submissions(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  overall_score   smallint not null check (overall_score between 0 and 100),
  task_completion smallint not null check (task_completion between 0 and 100),
  grammar         smallint not null check (grammar between 0 and 100),
  vocabulary      smallint not null check (vocabulary between 0 and 100),
  coherence       smallint not null check (coherence between 0 and 100),
  orthography     smallint not null check (orthography between 0 and 100),
  result          jsonb not null,   -- strengths, errors, corrected_text, natural_version, priority_tips, next_exercise
  model           text not null,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. PARLER
-- ---------------------------------------------------------------------
create table if not exists public.speaking_prompts (
  id             bigint generated always as identity primary key,
  slug           text not null unique,
  level          text not null check (level in ('A2', 'B1', 'B2')),
  kind           text not null check (kind in ('repeat', 'answer', 'situation')),
  prompt_fr      text not null,         -- lo que dice/pide OuiOui
  instruction_es text not null,
  target_text    text,                  -- frase a repetir (solo 'repeat')
  hint_words     text[] not null default '{}',
  model_answer   text,                  -- ejemplo de respuesta para comparar sin IA
  concept        text references public.learning_concepts(key) on delete set null,
  node_id        bigint references public.lesson_nodes(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (kind <> 'repeat' or target_text is not null)
);

create table if not exists public.speaking_attempts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  prompt_id   bigint not null references public.speaking_prompts(id) on delete cascade,
  node_id     bigint references public.lesson_nodes(id) on delete set null,
  transcript  text check (char_length(transcript) <= 2000),
  duration_s  numeric(6, 2),
  word_match  smallint check (word_match between 0 and 100),  -- coincidencia con la frase objetivo (no es pronunciación)
  evaluation  jsonb,                                           -- feedback de lengua de Grok
  self_rating smallint check (self_rating between 1 and 3),   -- autoevaluación sin IA
  status      text not null check (status in ('self_assessed', 'transcribed', 'evaluated', 'failed')),
  created_at  timestamptz not null default now()
);
create index if not exists speaking_attempts_user on public.speaking_attempts (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- 3. IA: registro ampliado y caché de sugerencias de temas
-- ---------------------------------------------------------------------
alter table public.ai_generations drop constraint if exists ai_generations_kind_check;
alter table public.ai_generations add constraint ai_generations_kind_check check (kind in
  ('tts', 'vocabulary', 'exercises', 'story', 'dialogue', 'writing_eval', 'speaking_eval', 'stt', 'topic_suggestions', 'practice'));
alter table public.ai_generations add column if not exists input       jsonb;     -- parámetros (nunca textos personales completos)
alter table public.ai_generations add column if not exists cost_usd    numeric(12, 8);
alter table public.ai_generations add column if not exists duration_ms int;
alter table public.ai_generations add column if not exists attempt     smallint;

create table if not exists public.ai_topic_suggestions (
  id          bigint generated always as identity primary key,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  context_key text not null,           -- p. ej. slug de la unidad actual
  suggestions jsonb not null,          -- [{label_fr, label_es, emoji}]
  model       text not null,
  created_at  timestamptz not null default now(),
  unique (level, context_key)
);

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
alter table public.writing_prompts      enable row level security;
alter table public.writing_submissions  enable row level security;
alter table public.writing_evaluations  enable row level security;
alter table public.speaking_prompts     enable row level security;
alter table public.speaking_attempts    enable row level security;
alter table public.ai_topic_suggestions enable row level security;

drop policy if exists "contenido legible" on public.writing_prompts;
drop policy if exists "contenido legible" on public.speaking_prompts;
drop policy if exists "contenido legible" on public.ai_topic_suggestions;
drop policy if exists "solo el dueño" on public.writing_submissions;
drop policy if exists "solo el dueño" on public.writing_evaluations;
drop policy if exists "solo el dueño" on public.speaking_attempts;

create policy "contenido legible" on public.writing_prompts      for select to authenticated using (true);
create policy "contenido legible" on public.speaking_prompts     for select to authenticated using (true);
create policy "contenido legible" on public.ai_topic_suggestions for select to authenticated using (true);
create policy "solo el dueño" on public.writing_submissions for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.writing_evaluations for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.speaking_attempts   for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.writing_prompts, public.writing_submissions, public.writing_evaluations,
  public.speaking_prompts, public.speaking_attempts, public.ai_topic_suggestions from anon, authenticated;
grant select on public.writing_prompts, public.writing_submissions, public.writing_evaluations,
  public.speaking_prompts, public.speaking_attempts, public.ai_topic_suggestions to authenticated;

-- ---------------------------------------------------------------------
-- 5. RACHA (días con actividad en la zona horaria del usuario)
-- ---------------------------------------------------------------------
create or replace function public._activity_days(p_user uuid)
returns table (d date) language sql stable security definer set search_path = '' as $$
  with tz as (select public._user_tz(p_user) as z)
  select distinct x.d from (
    select public._local_date(created_at, tz.z) as d from public.point_events, tz where user_id = p_user
    union all select public._local_date(reviewed_at, tz.z) from public.card_review_logs, tz where user_id = p_user
    union all select public._local_date(created_at, tz.z) from public.writing_submissions, tz where user_id = p_user
    union all select public._local_date(created_at, tz.z) from public.speaking_attempts, tz where user_id = p_user
    union all select public._local_date(finished_at, tz.z) from public.practice_sessions, tz
      where user_id = p_user and finished_at is not null
  ) x;
$$;

create or replace function public._streak(p_user uuid, out current_streak int, out best_streak int)
language sql stable security definer set search_path = '' as $$
  with days as (select d from public._activity_days(p_user)),
  runs as (
    select min(d) as start_d, max(d) as end_d, count(*)::int as len
    from (select d, d - (row_number() over (order by d))::int as grp from days) x
    group by grp
  )
  select
    coalesce((select len from runs
              where end_d >= public._local_date(now(), public._user_tz(p_user)) - 1
              order by end_d desc limit 1), 0),
    coalesce((select max(len) from runs), 0);
$$;

-- ---------------------------------------------------------------------
-- 6. ÉCRIRE: API
-- ---------------------------------------------------------------------
create or replace function public._count_words(p_text text)
returns int language sql immutable set search_path = '' as $$
  select count(*)::int from regexp_split_to_table(btrim(coalesce(p_text, '')), '[\s]+') w
  where w ~ '[[:alpha:]]';
$$;

create or replace function public.get_writing_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'title', p.title, 'task_fr', p.task_fr, 'task_es', p.task_es,
      'context_es', p.context_es, 'objectives', p.objectives, 'hint_words', p.hint_words, 'min_words', p.min_words,
      'max_words', p.max_words, 'text_type', p.text_type, 'node_id', p.node_id,
      'attempts', (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id),
      'best_score', (select max(e.overall_score) from public.writing_evaluations e
                     join public.writing_submissions s on s.id = e.submission_id
                     where s.user_id = v_user and s.prompt_id = p.id))
      order by p.level, p.id)
    from public.writing_prompts p
    where p_level is null or p.level = p_level), '[]'::json);
end; $$;

-- Guarda un texto. Cuenta palabras en el servidor y completa el nodo de la ruta si procede.
create or replace function public.submit_writing(p_prompt_id bigint, p_text text, p_node_id bigint default null,
                                                 p_previous_id uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_prompt public.writing_prompts;
  v_words  int;
  v_id     uuid;
  v_node   json;
  v_xp     int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_prompt from public.writing_prompts where id = p_prompt_id;
  if not found then raise exception 'Consigna no encontrada'; end if;
  if char_length(btrim(coalesce(p_text, ''))) = 0 then raise exception 'El texto está vacío'; end if;
  if char_length(p_text) > 4000 then raise exception 'El texto es demasiado largo'; end if;
  if p_previous_id is not null and not exists (
    select 1 from public.writing_submissions where id = p_previous_id and user_id = v_user and prompt_id = p_prompt_id) then
    raise exception 'Versión anterior no encontrada';
  end if;

  v_words := public._count_words(p_text);

  insert into public.writing_submissions (user_id, prompt_id, level, text, word_count, node_id, previous_id)
  values (v_user, p_prompt_id, v_prompt.level, btrim(p_text), v_words,
          case when p_node_id = v_prompt.node_id then p_node_id end, p_previous_id)
  returning id into v_id;

  v_xp := public._add_daily_xp(v_user, 'writing', 5, 20);

  -- El nodo de la ruta se completa con la entrega (mínimo de palabras), no depende de la IA
  if p_node_id is not null and p_node_id = v_prompt.node_id and v_words >= v_prompt.min_words then
    v_node := public._complete_activity_node(v_user, p_node_id, 70);
  end if;

  return json_build_object('submission_id', v_id, 'word_count', v_words,
                           'meets_min', v_words >= v_prompt.min_words, 'xp', v_xp, 'node', v_node);
end; $$;

create or replace function public.get_writing_submission(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'id', s.id, 'text', s.text, 'word_count', s.word_count, 'status', s.status, 'level', s.level,
      'created_at', s.created_at, 'previous_id', s.previous_id, 'node_id', s.node_id,
      'prompt', json_build_object('id', p.id, 'title', p.title, 'task_fr', p.task_fr, 'task_es', p.task_es,
                                  'min_words', p.min_words, 'max_words', p.max_words, 'hint_words', p.hint_words,
                                  'objectives', p.objectives, 'context_es', p.context_es, 'level', p.level,
                                  'text_type', p.text_type, 'node_id', p.node_id),
      'evaluation', (select json_build_object(
          'overall_score', e.overall_score, 'task_completion', e.task_completion, 'grammar', e.grammar,
          'vocabulary', e.vocabulary, 'coherence', e.coherence, 'orthography', e.orthography,
          'result', e.result, 'model', e.model, 'created_at', e.created_at)
        from public.writing_evaluations e where e.submission_id = s.id),
      'previous', (select json_build_object('id', ps.id, 'text', ps.text, 'created_at', ps.created_at,
          'overall_score', (select overall_score from public.writing_evaluations where submission_id = ps.id))
        from public.writing_submissions ps where ps.id = s.previous_id and ps.user_id = v_user))
    from public.writing_submissions s join public.writing_prompts p on p.id = s.prompt_id
    where s.id = p_id and s.user_id = v_user);
end; $$;

create or replace function public.get_writing_history(p_limit int default 30)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(x order by x.created_at desc) from (
      select s.id, s.created_at, s.word_count, s.status, s.level, p.title, p.id as prompt_id,
             e.overall_score, left(s.text, 140) as excerpt
      from public.writing_submissions s
      join public.writing_prompts p on p.id = s.prompt_id
      left join public.writing_evaluations e on e.submission_id = s.id
      where s.user_id = v_user
      order by s.created_at desc
      limit least(greatest(p_limit, 1), 100)) x), '[]'::json);
end; $$;

-- ---------------------------------------------------------------------
-- 7. PARLER: API (sin IA: grabar, escuchar el modelo y autoevaluarse)
-- ---------------------------------------------------------------------
create or replace function public.get_speaking_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'kind', p.kind, 'prompt_fr', p.prompt_fr,
      'instruction_es', p.instruction_es, 'target_text', p.target_text, 'hint_words', p.hint_words,
      'model_answer', p.model_answer, 'node_id', p.node_id,
      'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
      order by p.level, p.kind, p.id)
    from public.speaking_prompts p
    where p_level is null or p.level = p_level), '[]'::json);
end; $$;

create or replace function public.record_speaking_attempt(p_prompt_id bigint, p_self_rating int, p_node_id bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_prompt public.speaking_prompts;
  v_id     uuid;
  v_xp     int;
  v_node   json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_self_rating not between 1 and 3 then raise exception 'Autoevaluación no válida'; end if;
  select * into v_prompt from public.speaking_prompts where id = p_prompt_id;
  if not found then raise exception 'Ejercicio no encontrado'; end if;

  insert into public.speaking_attempts (user_id, prompt_id, node_id, self_rating, status)
  values (v_user, p_prompt_id, case when p_node_id = v_prompt.node_id then p_node_id end, p_self_rating, 'self_assessed')
  returning id into v_id;

  v_xp := public._add_daily_xp(v_user, 'speaking', 2, 20);
  if p_node_id is not null and p_node_id = v_prompt.node_id then
    v_node := public._complete_activity_node(v_user, p_node_id, 60);
  end if;
  return json_build_object('attempt_id', v_id, 'xp', v_xp, 'node', v_node);
end; $$;

-- ---------------------------------------------------------------------
-- 8. ERRORES Y REPASO RECOMENDADO
-- ---------------------------------------------------------------------
create or replace function public.get_errors_overview()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'concept', e.concept, 'label', c.label, 'category', c.category, 'error_type', e.error_type,
      'count', e.count, 'last_source', e.last_source, 'last_seen_at', e.last_seen_at, 'sample', e.sample,
      'topic_id', t.id, 'topic_title', t.title,
      'mastery', (select m.mastery from public.user_skill_mastery m where m.user_id = v_user and m.concept = e.concept))
      order by e.last_seen_at desc)
    from public.user_errors e
    join public.learning_concepts c on c.key = e.concept
    left join public.grammar_topics t on t.slug = c.topic_slug
    where e.user_id = v_user), '[]'::json);
end; $$;

-- Conceptos débiles con tema practicable (para "Te recomendamos repasar…")
create or replace function public._weak_concepts(p_user uuid, p_limit int default 3)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select c.key as concept, c.label, t.id as topic_id, t.title as topic_title, sum(e.count)::int as errors,
           (select m.mastery from public.user_skill_mastery m where m.user_id = p_user and m.concept = c.key) as mastery
    from public.user_errors e
    join public.learning_concepts c on c.key = e.concept
    join public.grammar_topics t on t.slug = c.topic_slug
    where e.user_id = p_user and e.last_seen_at > now() - interval '30 days'
    group by c.key, c.label, t.id, t.title
    order by sum(e.count) desc, max(e.last_seen_at) desc
    limit p_limit) x;
$$;

create or replace function public.get_review_summary()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return json_build_object(
    'counts', public.get_review_counts(),
    'weak_concepts', public._weak_concepts(v_user, 3),
    'daily_new_cards', (select daily_new_cards from public.profiles where id = v_user));
end; $$;

-- ---------------------------------------------------------------------
-- 9. HOME Y PERFIL
-- ---------------------------------------------------------------------
create or replace function public.get_home()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_streak record;
  v_levels json;
  v_level  text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_streak from public._streak(v_user);
  v_levels := public.get_home_summary();
  -- Nivel actual: el elegido, si no el último practicado, si no A2
  v_level := coalesce(
    (select current_level from public.profiles where id = v_user),
    (select x->>'level' from json_array_elements(v_levels) x
     where x->>'last_activity' is not null order by x->>'last_activity' desc limit 1),
    'A2');

  return json_build_object(
    'username', (select username from public.profiles where id = v_user),
    'xp', (select total_points from public.profiles where id = v_user),
    'streak', v_streak.current_streak,
    'best_streak', v_streak.best_streak,
    'current_level', v_level,
    'levels', v_levels,
    'review', public.get_review_counts(),
    'writing', (select json_build_object('id', p.id, 'title', p.title, 'level', p.level)
                from public.writing_prompts p
                where p.level = v_level
                  and not exists (select 1 from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id
                                  and s.created_at > now() - interval '7 days')
                order by (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id), p.id
                limit 1),
    'speaking', (select json_build_object('id', p.id, 'prompt_fr', p.prompt_fr, 'kind', p.kind, 'level', p.level)
                 from public.speaking_prompts p
                 where p.level = v_level
                   and not exists (select 1 from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id
                                   and a.created_at > now() - interval '3 days')
                 order by (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id), p.id
                 limit 1),
    'weak_concepts', public._weak_concepts(v_user, 2));
end; $$;

create or replace function public.get_profile_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_streak record;
  v_tz     text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_streak from public._streak(v_user);
  v_tz := public._user_tz(v_user);
  return json_build_object(
    'username', p.username, 'xp', p.total_points, 'current_level', p.current_level,
    'daily_new_cards', p.daily_new_cards, 'show_ipa', p.show_ipa, 'timezone', p.timezone,
    'member_since', p.created_at,
    'streak', v_streak.current_streak, 'best_streak', v_streak.best_streak,
    'weekly_xp', (select coalesce(sum(points), 0) from public.point_events
                  where user_id = v_user and created_at >= date_trunc('week', now())),
    'words_learned', (select count(*) from public.user_card_state where user_id = v_user and reps > 0),
    'words_mastered', (select count(*) from public.user_card_state where user_id = v_user and state = 2 and stability >= 21),
    'reviews', (select count(*) from public.card_review_logs where user_id = v_user),
    'writings', (select count(*) from public.writing_submissions where user_id = v_user),
    'speaking_attempts', (select count(*) from public.speaking_attempts where user_id = v_user),
    'nodes_completed', (select count(*) from public.user_node_progress where user_id = v_user and status in ('completed', 'perfect')),
    'accuracy', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where is_correct) / count(*)) end
                 from public.exercise_attempts where user_id = v_user),
    -- Tiempo aproximado: sesiones (máx. 30 min cada una) + repasos + escritos (≈5 min) + intentos orales (≈1 min)
    'study_minutes', round((
        coalesce((select sum(least(extract(epoch from (finished_at - started_at)), 1800)) from public.practice_sessions
                  where user_id = v_user and finished_at is not null), 0)
      + coalesce((select sum(coalesce(duration_ms, 8000)) / 1000.0 from public.card_review_logs where user_id = v_user), 0)
      + (select count(*) from public.writing_submissions where user_id = v_user) * 300
      + (select count(*) from public.speaking_attempts where user_id = v_user) * 60) / 60.0),
    'badges', (select count(*) from public.user_achievements where user_id = v_user))
  from public.profiles p where p.id = v_user;
end; $$;

-- ---------------------------------------------------------------------
-- 10. PERMISOS
-- ---------------------------------------------------------------------
revoke execute on function public._activity_days(uuid)        from public, anon, authenticated;
revoke execute on function public._streak(uuid)               from public, anon, authenticated;
revoke execute on function public._count_words(text)          from public, anon, authenticated;
revoke execute on function public._weak_concepts(uuid, int)   from public, anon, authenticated;
grant execute on function public._count_words(text) to service_role;
grant execute on function public._add_daily_xp(uuid, text, int, int) to service_role;

revoke execute on function public.get_writing_prompts(text)                      from public, anon;
revoke execute on function public.submit_writing(bigint, text, bigint, uuid)     from public, anon;
revoke execute on function public.get_writing_submission(uuid)                   from public, anon;
revoke execute on function public.get_writing_history(int)                       from public, anon;
revoke execute on function public.get_speaking_prompts(text)                     from public, anon;
revoke execute on function public.record_speaking_attempt(bigint, int, bigint)   from public, anon;
revoke execute on function public.get_errors_overview()                          from public, anon;
revoke execute on function public.get_review_summary()                           from public, anon;
revoke execute on function public.get_home()                                     from public, anon;
revoke execute on function public.get_profile_stats()                            from public, anon;
grant execute on function public.get_writing_prompts(text)                       to authenticated;
grant execute on function public.submit_writing(bigint, text, bigint, uuid)      to authenticated;
grant execute on function public.get_writing_submission(uuid)                    to authenticated;
grant execute on function public.get_writing_history(int)                        to authenticated;
grant execute on function public.get_speaking_prompts(text)                      to authenticated;
grant execute on function public.record_speaking_attempt(bigint, int, bigint)    to authenticated;
grant execute on function public.get_errors_overview()                           to authenticated;
grant execute on function public.get_review_summary()                            to authenticated;
grant execute on function public.get_home()                                      to authenticated;
grant execute on function public.get_profile_stats()                             to authenticated;
