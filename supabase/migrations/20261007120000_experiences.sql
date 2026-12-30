-- =====================================================================
-- OuiOui v6 · Missions, Histoires, Français réel y laboratorio de pronunciación
--
-- Todo es DECLARATIVO (contenido en tablas, generado desde supabase/content): un motor por tipo,
-- no una pantalla por misión o historia. Reutiliza lo que ya existe:
--   · pasos de ejercicios → el motor de sesiones de siempre (corrección en el servidor)
--   · Parler / Écrire / Conversation → sus pantallas y Edge Functions (con o sin IA)
--   · los resultados salen de learning_evidence (no hay métricas propias)
-- El progreso de un paso NO lo declara el cliente: el servidor detecta la actividad real
-- (sesión terminada, grabación, texto o conversación) hecha desde que empezó la misión.
-- Idempotente; no borra datos.
-- =====================================================================

-- ------------------------------------------------------------------ consignas que no salen en las listas
alter table public.writing_prompts add column if not exists listed boolean not null default true;
alter table public.speaking_prompts add column if not exists listed boolean not null default true;
alter table public.speaking_prompts add column if not exists category text;   -- laboratorio de pronunciación

create or replace function public.get_writing_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'title', public._tr(p.i18n, 'title', p.title, v_lang), 'task_fr', p.task_fr,
      'task_es', public._tr(p.i18n, 'task_es', p.task_es, v_lang),
      'context_es', public._tr(p.i18n, 'context_es', p.context_es, v_lang),
      'objectives', public._tra(p.i18n, 'objectives', p.objectives, v_lang), 'hint_words', p.hint_words, 'min_words', p.min_words,
      'max_words', p.max_words, 'text_type', p.text_type, 'node_id', p.node_id,
      'attempts', (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id),
      'best_score', (select max(e.overall_score) from public.writing_evaluations e
                     join public.writing_submissions s on s.id = e.submission_id
                     where s.user_id = v_user and s.prompt_id = p.id))
      order by p.level, p.id)
    from public.writing_prompts p
    where (p_level is null or p.level = p_level) and p.listed and public._has_lang(p.i18n, v_lang)), '[]'::json);
end; $$;

create or replace function public.get_speaking_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'kind', p.kind, 'prompt_fr', p.prompt_fr,
      'instruction_es', public._tr(p.i18n, 'instruction_es', p.instruction_es, v_lang), 'target_text', p.target_text,
      'hint_words', p.hint_words, 'model_answer', p.model_answer, 'node_id', p.node_id,
      'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
      order by p.level, p.kind, p.id)
    from public.speaking_prompts p
    where (p_level is null or p.level = p_level) and p.listed and public._has_lang(p.i18n, v_lang)), '[]'::json);
end; $$;

-- ------------------------------------------------------------------ Missions
create table if not exists public.missions (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  position    int  not null default 0,
  icon        text not null default 'map-marker-path',
  tags        text[] not null default '{}',
  skills      text[] not null default '{}',
  xp_reward   int  not null default 30 check (xp_reward between 0 and 100),
  title_fr    text not null,
  description text not null,                 -- español (base); otras lenguas en i18n
  context     text not null,
  -- Pasos declarativos: { type: exercises|speaking|writing|conversation, title, skill, exercises[]|prompt|scenario+variant }
  steps       jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 8),
  i18n        jsonb not null default '{}'::jsonb check (jsonb_typeof(i18n) = 'object'),
  created_at  timestamptz not null default now()
);

create table if not exists public.mission_progress (
  user_id      uuid   not null references public.profiles(id) on delete cascade,
  mission_id   bigint not null references public.missions(id) on delete cascade,
  status       text   not null default 'in_progress' check (status in ('in_progress', 'completed')),
  attempts     int    not null default 1,
  started_at   timestamptz not null default now(),
  completed_at timestamptz,
  first_completed_at timestamptz,
  step_results jsonb  not null default '{}'::jsonb,   -- { "<índice>": { status, ref, score } }
  results      jsonb,
  primary key (user_id, mission_id)
);

alter table public.missions enable row level security;
alter table public.mission_progress enable row level security;
drop policy if exists "legible" on public.missions;
drop policy if exists "solo el dueño" on public.mission_progress;
create policy "legible" on public.missions for select to authenticated using (true);
create policy "solo el dueño" on public.mission_progress for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.missions, public.mission_progress from anon, authenticated;
grant select on public.missions, public.mission_progress to authenticated;

/** Texto de un paso en la lengua de apoyo */
create or replace function public._step_title(p_step jsonb, p_lang text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(case when p_lang <> 'es' then p_step->'i18n'->p_lang->>'title' end, p_step->>'title');
$$;

/**
 * Detecta los pasos hechos desde que empezó la misión (actividad real del usuario) y, si están todos,
 * la completa: resultados por competencia desde learning_evidence, conceptos «À revoir» y XP (solo la 1.ª vez).
 */
create or replace function public._sync_mission(p_user uuid, p_mission bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m        public.missions;
  pr       public.mission_progress;
  st       jsonb;
  i        int;
  res      jsonb;
  v_ref    text;
  v_score  int;
  v_done   boolean := true;
  v_lang   text := public._support_lang(p_user);
  v_skills jsonb;
  v_review jsonb;
  v_xp     int := 0;
begin
  select * into m from public.missions where id = p_mission;
  select * into pr from public.mission_progress where user_id = p_user and mission_id = p_mission for update;
  if pr.user_id is null or pr.status = 'completed' then return; end if;
  res := pr.step_results;

  for i in 0 .. jsonb_array_length(m.steps) - 1 loop
    st := m.steps->i;
    if res ? i::text then continue; end if;
    v_ref := null; v_score := null;
    if st->>'type' = 'exercises' then
      select ps.id::text, round(100.0 * ps.correct_count / greatest(ps.total_count, 1))::int into v_ref, v_score
      from public.practice_sessions ps
      where ps.user_id = p_user and ps.kind = 'mission' and ps.focus = format('mission:%s:%s', p_mission, i)
        and ps.finished_at is not null and ps.started_at >= pr.started_at
      order by ps.finished_at desc limit 1;
    elsif st->>'type' = 'speaking' then
      select a.id::text,
             coalesce(round(((a.evaluation->>'task_completion')::numeric + coalesce((a.evaluation->>'grammar')::numeric, 0)
                             + coalesce((a.evaluation->>'vocabulary')::numeric, 0)) / 3)::int, a.word_match::int)
      into v_ref, v_score
      from public.speaking_attempts a join public.speaking_prompts sp on sp.id = a.prompt_id
      where a.user_id = p_user and sp.slug = st->>'prompt' and a.created_at >= pr.started_at
      order by a.created_at desc limit 1;
    elsif st->>'type' = 'writing' then
      select s.id::text, e.overall_score into v_ref, v_score
      from public.writing_submissions s join public.writing_prompts wp on wp.id = s.prompt_id
      left join public.writing_evaluations e on e.submission_id = s.id
      where s.user_id = p_user and wp.slug = st->>'prompt' and s.created_at >= pr.started_at
      order by s.created_at desc limit 1;
    elsif st->>'type' = 'conversation' then
      select c.id::text, round(100 * greatest(0.2, 1 - coalesce(jsonb_array_length(c.summary->'to_improve'), 0)::numeric / greatest(c.user_turns, 1)))::int
      into v_ref, v_score
      from public.conversations c join public.conversation_scenarios sc on sc.id = c.scenario_id
      where c.user_id = p_user and sc.slug = st->>'scenario' and c.created_at >= pr.started_at
        and (st->>'variant' is null or c.variant = st->>'variant') and c.summary is not null
      order by c.created_at desc limit 1;
    end if;
    if v_ref is not null then
      res := res || jsonb_build_object(i::text, jsonb_build_object('status', 'done', 'ref', v_ref, 'score', v_score));
    else
      v_done := false;
    end if;
  end loop;

  if not v_done then
    update public.mission_progress set step_results = res where user_id = p_user and mission_id = p_mission;
    return;
  end if;

  -- Resultados: evidencias generadas por las actividades de la misión
  with refs as (
    select (m.steps->(k::int))->>'type' as type, v->>'ref' as ref
    from jsonb_each(res) as e(k, v) where v->>'status' = 'done'
  ), ev as (
    select le.skill, le.outcome, le.weight, le.concept from public.learning_evidence le
    where le.user_id = p_user and (
         (le.ref_table = 'exercise_attempts' and le.ref_id in (
            select a.id::text from public.exercise_attempts a join refs r on r.type = 'exercises' and a.session_id::text = r.ref))
      or (le.ref_table = 'speaking_attempts' and le.ref_id in (select ref from refs where type = 'speaking'))
      or (le.ref_table = 'writing_evaluations' and le.ref_id in (select ref from refs where type = 'writing'))
      or (le.ref_table = 'conversations' and le.ref_id in (select ref from refs where type = 'conversation')))
  )
  select coalesce(jsonb_object_agg(skill, score), '{}'::jsonb) into v_skills
  from (select skill, round(100 * sum(outcome * weight) / sum(weight))::int as score from ev group by skill) x;

  -- «À revoir»: conceptos fallados en la misión (ejercicios, textos, grabaciones y conversación)
  with refs as (
    select (m.steps->(k::int))->>'type' as type, v->>'ref' as ref
    from jsonb_each(res) as e(k, v) where v->>'status' = 'done'
  ), c as (
    select public._exercise_concept(x) as concept from public.exercise_attempts a
    join public.exercises x on x.id = a.exercise_id join refs r on r.type = 'exercises' and a.session_id::text = r.ref
    where not a.is_correct
    union all
    select err->>'concept' from public.writing_evaluations we join refs r on r.type = 'writing' and we.submission_id::text = r.ref,
      jsonb_array_elements(coalesce(we.result->'errors', '[]'::jsonb)) err
    union all
    select err->>'concept' from public.speaking_attempts sa join refs r on r.type = 'speaking' and sa.id::text = r.ref,
      jsonb_array_elements(coalesce(sa.evaluation->'errors', '[]'::jsonb)) err
    union all
    select err->>'concept' from public.conversations co join refs r on r.type = 'conversation' and co.id::text = r.ref,
      jsonb_array_elements(coalesce(co.summary->'to_improve', '[]'::jsonb)) err
  )
  select coalesce(jsonb_agg(jsonb_build_object('concept', y.concept, 'label', y.label) order by y.n desc), '[]'::jsonb) into v_review
  from (select c.concept, public._tr(lc.i18n, 'label', lc.label, v_lang) as label, count(*) as n
        from c join public.learning_concepts lc on lc.key = c.concept
        group by c.concept, lc.label, lc.i18n order by count(*) desc limit 3) y;

  if pr.first_completed_at is null then
    v_xp := public._add_daily_xp(p_user, 'mission', m.xp_reward, 100);
  end if;
  update public.mission_progress
  set step_results = res, status = 'completed', completed_at = now(), first_completed_at = coalesce(first_completed_at, now()),
      results = jsonb_build_object('skills', v_skills, 'to_review', v_review, 'xp', v_xp)
  where user_id = p_user and mission_id = p_mission;
  perform public._settle_game(p_user);
end; $$;

create or replace function public._mission_json(p_user uuid, p_mission bigint)
returns json language sql stable security definer set search_path = '' as $$
  with me as (select public._support_lang(p_user) as lang)
  select json_build_object(
    'id', m.id, 'slug', m.slug, 'level', m.level, 'icon', m.icon, 'xp_reward', m.xp_reward, 'skills', m.skills,
    'title_fr', m.title_fr,
    'description', public._tr(m.i18n, 'description', m.description, me.lang),
    'context', public._tr(m.i18n, 'context', m.context, me.lang),
    'status', p.status, 'attempts', p.attempts, 'started_at', p.started_at, 'completed_at', p.completed_at, 'results', p.results,
    'steps', (select json_agg(json_build_object(
        'index', s.i - 1,
        'type', s.st->>'type',
        'skill', s.st->>'skill',
        'title', public._step_title(s.st, me.lang),
        'status', coalesce(p.step_results->(s.i - 1)::text->>'status', 'pending'),
        'score', (p.step_results->(s.i - 1)::text->>'score')::int,
        'exercise_count', case when s.st->>'type' = 'exercises' then jsonb_array_length(s.st->'exercises') end,
        'speaking_prompt_id', (select sp.id from public.speaking_prompts sp where sp.slug = s.st->>'prompt' and s.st->>'type' = 'speaking'),
        'writing_prompt_id', (select wp.id from public.writing_prompts wp where wp.slug = s.st->>'prompt' and s.st->>'type' = 'writing'),
        'scenario_id', (select sc.id from public.conversation_scenarios sc where sc.slug = s.st->>'scenario'),
        'variant', s.st->>'variant') order by s.i)
      from jsonb_array_elements(m.steps) with ordinality as s(st, i)))
  from public.missions m cross join me
  left join public.mission_progress p on p.mission_id = m.id and p.user_id = p_user
  where m.id = p_mission;
$$;

create or replace function public.get_missions()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
  v_tags text[];
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_tags := public._goal_tags((select learning_goal from public.profiles where id = v_user));
  return coalesce((
    select json_agg(json_build_object(
      'id', m.id, 'slug', m.slug, 'level', m.level, 'icon', m.icon, 'xp_reward', m.xp_reward, 'skills', m.skills,
      'title_fr', m.title_fr, 'description', public._tr(m.i18n, 'description', m.description, v_lang),
      'steps', jsonb_array_length(m.steps),
      'done_steps', (select count(*) from jsonb_object_keys(coalesce(p.step_results, '{}'::jsonb))),
      'status', p.status, 'completed_once', p.first_completed_at is not null,
      'recommended', m.tags && v_tags)
      order by (m.tags && v_tags) desc, m.level, m.position)
    from public.missions m
    left join public.mission_progress p on p.mission_id = m.id and p.user_id = v_user
    where public._has_lang(m.i18n, v_lang)), '[]'::json);
end; $$;

/** Abre una misión: la empieza si hace falta, detecta los pasos hechos y devuelve el detalle. */
create or replace function public.open_mission(p_mission bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.missions where id = p_mission) then raise exception 'Misión no encontrada'; end if;
  insert into public.mission_progress (user_id, mission_id) values (v_user, p_mission) on conflict do nothing;
  perform public._sync_mission(v_user, p_mission);
  return public._mission_json(v_user, p_mission);
end; $$;

/** Volver a hacer una misión completada (el XP solo se gana la primera vez). */
create or replace function public.restart_mission(p_mission bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  update public.mission_progress
  set status = 'in_progress', step_results = '{}'::jsonb, started_at = now(), completed_at = null, attempts = attempts + 1
  where user_id = v_user and mission_id = p_mission;
  return public.open_mission(p_mission);
end; $$;

/** Paso de ejercicios: una sesión normal del motor (tipo «mission») con los ejercicios del paso. */
create or replace function public.start_mission_step(p_mission bigint, p_step int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_lang    text := public._support_lang(auth.uid());
  m         public.missions;
  st        jsonb;
  v_ids     bigint[];
  v_session uuid;
  v         public.user_game_state;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into m from public.missions where id = p_mission;
  if not found or not exists (select 1 from public.mission_progress where user_id = v_user and mission_id = p_mission) then
    raise exception 'Misión no encontrada';
  end if;
  st := m.steps->p_step;
  if st is null or st->>'type' <> 'exercises' then raise exception 'Paso no válido'; end if;
  select array_agg(e.id order by array_position(array(select jsonb_array_elements_text(st->'exercises')), e.slug)) into v_ids
  from public.exercises e
  where e.slug in (select jsonb_array_elements_text(st->'exercises')) and public._has_lang(e.i18n, v_lang);
  if v_ids is null then raise exception 'Este contenido todavía no tiene ejercicios'; end if;
  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
  values (v_user, v_ids, 1, 'mission', false, format('mission:%s:%s', p_mission, p_step))
  returning id into v_session;
  v := public._game_state(v_user);
  return json_build_object(
    'session_id', v_session, 'xp_per_correct', 1, 'kind', 'mission', 'competitive', false, 'resumed', false,
    'hearts', v.hearts, 'hearts_max', public._cfg_int('hearts_max', 5),
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;

/** Saltar un paso que necesita IA cuando no está disponible (no cuenta como evidencia). */
create or replace function public.skip_mission_step(p_mission bigint, p_step int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  st     jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select steps->p_step into st from public.missions where id = p_mission;
  if st is null or st->>'type' not in ('speaking', 'writing', 'conversation') then raise exception 'Este paso no se puede saltar'; end if;
  update public.mission_progress
  set step_results = step_results || jsonb_build_object(p_step::text, jsonb_build_object('status', 'skipped'))
  where user_id = v_user and mission_id = p_mission and status = 'in_progress';
  return public.open_mission(p_mission);
end; $$;

revoke all on function public._sync_mission(uuid, bigint), public._mission_json(uuid, bigint), public._step_title(jsonb, text)
  from public, anon, authenticated;
revoke all on function public.get_missions(), public.open_mission(bigint), public.restart_mission(bigint),
  public.start_mission_step(bigint, int), public.skip_mission_step(bigint, int) from public, anon;
grant execute on function public.get_missions(), public.open_mission(bigint), public.restart_mission(bigint),
  public.start_mission_step(bigint, int), public.skip_mission_step(bigint, int) to authenticated;

-- ------------------------------------------------------------------ Histoires (ramificadas)
create table if not exists public.stories (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  position    int  not null default 0,
  icon        text not null default 'book-open-page-variant',
  title_fr    text not null,
  description text not null,
  start_node  text not null,
  -- { "<id>": { text_fr, tr:{es,en}, choices:[{to, fr, es, en}], question:{prompt:{es,en}, options:[...], answer, explanation:{es,en}, skill}, end, ending:{es,en} } }
  nodes       jsonb not null check (jsonb_typeof(nodes) = 'object'),
  xp_reward   int  not null default 10 check (xp_reward between 0 and 50),
  i18n        jsonb not null default '{}'::jsonb check (jsonb_typeof(i18n) = 'object')
);
create table if not exists public.story_progress (
  user_id      uuid   not null references public.profiles(id) on delete cascade,
  story_id     bigint not null references public.stories(id) on delete cascade,
  current_node text   not null,
  path         text[] not null default '{}',
  answered     text[] not null default '{}',
  started_at   timestamptz not null default now(),
  completed_at timestamptz,
  first_completed_at timestamptz,
  primary key (user_id, story_id)
);
alter table public.stories enable row level security;
alter table public.story_progress enable row level security;
drop policy if exists "legible" on public.stories;
drop policy if exists "solo el dueño" on public.story_progress;
create policy "legible" on public.stories for select to authenticated using (true);
create policy "solo el dueño" on public.story_progress for select to authenticated using ((select auth.uid()) = user_id);
-- La tabla de historias contiene las soluciones: el cliente solo la lee a través de get_story (sin respuestas)
revoke all on public.stories, public.story_progress from anon, authenticated;
grant select on public.story_progress to authenticated;

create or replace function public._story_node_json(p_node jsonb, p_lang text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'text_fr', p_node->>'text_fr',
    'translation', coalesce(p_node->'tr'->>p_lang, p_node->'tr'->>'es'),
    'tts', coalesce((p_node->>'tts')::boolean, true),
    'end', coalesce((p_node->>'end')::boolean, false),
    'ending', coalesce(p_node->'ending'->>p_lang, p_node->'ending'->>'es'),
    'choices', (select jsonb_agg(jsonb_build_object('fr', c->>'fr', 'label', coalesce(c->>p_lang, c->>'es')) order by o)
                from jsonb_array_elements(p_node->'choices') with ordinality as x(c, o)),
    -- La solución nunca sale del servidor
    'question', case when p_node ? 'question' then jsonb_build_object(
        'prompt', coalesce(p_node->'question'->'prompt'->>p_lang, p_node->'question'->'prompt'->>'es'),
        'options', coalesce(p_node->'question'->'options_i18n'->p_lang, p_node->'question'->'options'),
        'skill', p_node->'question'->>'skill') end));
$$;

create or replace function public.get_stories()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', s.id, 'slug', s.slug, 'level', s.level, 'icon', s.icon, 'title_fr', s.title_fr,
      'description', public._tr(s.i18n, 'description', s.description, v_lang), 'xp_reward', s.xp_reward,
      'started', p.user_id is not null, 'completed_once', p.first_completed_at is not null) order by s.level, s.position)
    from public.stories s left join public.story_progress p on p.story_id = s.id and p.user_id = v_user
    where public._has_lang(s.i18n, v_lang)), '[]'::json);
end; $$;

/** Historia con el nodo actual del alumno (la empieza si hace falta; p_restart vuelve al principio). */
create or replace function public.get_story(p_story bigint, p_restart boolean default false)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
  s      public.stories;
  p      public.story_progress;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into s from public.stories where id = p_story;
  if not found then raise exception 'Historia no encontrada'; end if;
  insert into public.story_progress (user_id, story_id, current_node) values (v_user, p_story, s.start_node) on conflict do nothing;
  if p_restart then
    update public.story_progress set current_node = s.start_node, path = '{}', answered = '{}', started_at = now(), completed_at = null
    where user_id = v_user and story_id = p_story;
  end if;
  select * into p from public.story_progress where user_id = v_user and story_id = p_story;
  return json_build_object(
    'id', s.id, 'title_fr', s.title_fr, 'level', s.level, 'xp_reward', s.xp_reward,
    'description', public._tr(s.i18n, 'description', s.description, v_lang),
    'node_id', p.current_node, 'node', public._story_node_json(s.nodes->p.current_node, v_lang),
    'answered', p.current_node = any (p.answered), 'steps', cardinality(p.path), 'completed_once', p.first_completed_at is not null);
end; $$;

/** Elegir una opción: el servidor comprueba que la transición existe y avanza. */
create or replace function public.story_choose(p_story bigint, p_choice int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  s      public.stories;
  p      public.story_progress;
  v_to   text;
  v_xp   int := 0;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into s from public.stories where id = p_story;
  select * into p from public.story_progress where user_id = v_user and story_id = p_story for update;
  if s.id is null or p.user_id is null then raise exception 'Historia no encontrada'; end if;
  -- Si el nodo tiene pregunta, hay que responderla antes de seguir
  if s.nodes->p.current_node ? 'question' and not (p.current_node = any (p.answered)) then raise exception 'Responde primero la pregunta'; end if;
  v_to := s.nodes->p.current_node->'choices'->p_choice->>'to';
  if v_to is null or not (s.nodes ? v_to) then raise exception 'Opción no válida'; end if;
  update public.story_progress set current_node = v_to, path = path || p.current_node where user_id = v_user and story_id = p_story;
  if coalesce((s.nodes->v_to->>'end')::boolean, false) then
    if p.first_completed_at is null then v_xp := public._add_daily_xp(v_user, 'story', s.xp_reward, 30); end if;
    update public.story_progress set completed_at = now(), first_completed_at = coalesce(first_completed_at, now())
    where user_id = v_user and story_id = p_story;
    perform public._settle_game(v_user);
  end if;
  return (public.get_story(p_story)::jsonb || jsonb_build_object('xp', v_xp))::json;
end; $$;

/** Pregunta de comprensión dentro de la historia: se corrige en el servidor y deja evidencia. */
create or replace function public.story_answer(p_story bigint, p_index int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
  s      public.stories;
  p      public.story_progress;
  q      jsonb;
  v_ok   boolean;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into s from public.stories where id = p_story;
  select * into p from public.story_progress where user_id = v_user and story_id = p_story for update;
  if s.id is null or p.user_id is null then raise exception 'Historia no encontrada'; end if;
  q := s.nodes->p.current_node->'question';
  if q is null then raise exception 'No hay pregunta'; end if;
  if p.current_node = any (p.answered) then raise exception 'Ya respondida'; end if;
  v_ok := p_index = (q->>'answer')::int;
  update public.story_progress set answered = answered || p.current_node where user_id = v_user and story_id = p_story;
  insert into public.learning_evidence (user_id, source, skill, outcome, ref_table, ref_id)
  values (v_user, 'story', coalesce(q->>'skill', 'reading'), case when v_ok then 1 else 0 end, 'story_progress',
          format('%s:%s:%s:%s', v_user, p_story, p.current_node, extract(epoch from p.started_at)::bigint))
  on conflict do nothing;
  return json_build_object('correct', v_ok, 'answer', (q->>'answer')::int,
    'explanation', coalesce(q->'explanation'->>v_lang, q->'explanation'->>'es'));
end; $$;
revoke all on function public._story_node_json(jsonb, text) from public, anon, authenticated;
revoke all on function public.get_stories(), public.get_story(bigint, boolean), public.story_choose(bigint, int),
  public.story_answer(bigint, int) from public, anon;
grant execute on function public.get_stories(), public.get_story(bigint, boolean), public.story_choose(bigint, int),
  public.story_answer(bigint, int) to authenticated;

-- ------------------------------------------------------------------ Français réel
create table if not exists public.real_content (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  kind        text not null check (kind in ('news', 'text', 'situation', 'dialogue', 'culture')),
  position    int  not null default 0,
  title_fr    text not null,
  summary     text not null,            -- español (base); i18n.en
  body_fr     text not null,
  tts         boolean not null default true,
  vocabulary  jsonb not null default '[]'::jsonb,   -- [{ fr, es, en }]
  exercises   text[] not null default '{}',         -- slugs de exercises (preguntas)
  skills      text[] not null default '{}',
  i18n        jsonb not null default '{}'::jsonb check (jsonb_typeof(i18n) = 'object'),
  published_at timestamptz not null default now()
);
alter table public.real_content enable row level security;
drop policy if exists "legible" on public.real_content;
create policy "legible" on public.real_content for select to authenticated using (true);
revoke all on public.real_content from anon, authenticated;
grant select on public.real_content to authenticated;

create or replace function public.get_real_content(p_id bigint default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', r.id, 'slug', r.slug, 'level', r.level, 'kind', r.kind, 'title_fr', r.title_fr,
      'summary', public._tr(r.i18n, 'summary', r.summary, v_lang),
      'body_fr', case when p_id is not null then r.body_fr end, 'tts', r.tts, 'skills', r.skills,
      'vocabulary', case when p_id is not null then (select json_agg(json_build_object('fr', v->>'fr', 'meaning', coalesce(v->>v_lang, v->>'es')))
                                                      from jsonb_array_elements(r.vocabulary) v) end,
      'questions', cardinality(r.exercises),
      'done', exists (select 1 from public.practice_sessions ps where ps.user_id = v_user and ps.kind = 'content'
                      and ps.focus = 'content:' || r.id and ps.finished_at is not null))
      order by r.level, r.position)
    from public.real_content r
    where (p_id is null or r.id = p_id) and public._has_lang(r.i18n, v_lang)), '[]'::json);
end; $$;

create or replace function public.start_content_session(p_id bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_lang    text := public._support_lang(auth.uid());
  r         public.real_content;
  v_ids     bigint[];
  v_session uuid;
  v         public.user_game_state;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into r from public.real_content where id = p_id;
  if not found then raise exception 'Contenido no encontrado'; end if;
  select array_agg(e.id order by array_position(r.exercises, e.slug)) into v_ids
  from public.exercises e where e.slug = any (r.exercises) and public._has_lang(e.i18n, v_lang);
  if v_ids is null then raise exception 'Este contenido todavía no tiene ejercicios'; end if;
  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
  values (v_user, v_ids, 1, 'content', false, 'content:' || p_id)
  returning id into v_session;
  v := public._game_state(v_user);
  return json_build_object(
    'session_id', v_session, 'xp_per_correct', 1, 'kind', 'content', 'competitive', false, 'resumed', false,
    'hearts', v.hearts, 'hearts_max', public._cfg_int('hearts_max', 5),
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;
revoke all on function public.get_real_content(bigint), public.start_content_session(bigint) from public, anon;
grant execute on function public.get_real_content(bigint), public.start_content_session(bigint) to authenticated;

-- ------------------------------------------------------------------ Laboratorio de pronunciación
/**
 * Frases para escuchar y repetir, por categoría. El resultado de cada intento es word_match: el porcentaje
 * de palabras de la frase que el reconocimiento de voz entendió (dato real; no es un análisis fonético).
 */
create or replace function public.get_pronunciation_lab()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object('category', c.category, 'items', c.items) order by c.ord)
    from (select p.category,
                 min(array_position(array['u_ou', 'e_e', 'nasales', 'r', 'liaison', 'frases'], p.category)) as ord,
                 json_agg(json_build_object(
                   'id', p.id, 'level', p.level, 'target_text', p.target_text,
                   'instruction', public._tr(p.i18n, 'instruction_es', p.instruction_es, v_lang),
                   'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id),
                   'best', (select max(a.word_match) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
                   order by p.level, p.id) as items
          from public.speaking_prompts p
          where p.category is not null and p.kind = 'repeat' and public._has_lang(p.i18n, v_lang)
          group by p.category) c), '[]'::json);
end; $$;
revoke all on function public.get_pronunciation_lab() from public, anon;
grant execute on function public.get_pronunciation_lab() to authenticated;
