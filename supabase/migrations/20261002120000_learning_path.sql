-- =====================================================================
-- OuiOui · Migración 001: ruta de aprendizaje + motor de ejercicios
--
-- Solo AÑADE estructuras. No borra ni modifica datos existentes
-- (lessons, vocabulary_items, audio_*, grammar_sections, progreso,
-- puntos e insignias siguen igual). Es idempotente: se puede ejecutar
-- más de una vez sin error.
--
-- Jerarquía:  nivel → course_sections → course_units → lesson_nodes → exercises
-- Progreso:   user_node_progress (estado y dominio por nodo)
--             practice_sessions + exercise_attempts (historial completo,
--             base para errores, repaso espaciado y analíticas)
--
-- Seguridad: la app nunca lee las respuestas correctas ni escribe
-- progreso/XP directamente. Todo pasa por funciones security definer
-- que corrigen en el servidor.
-- =====================================================================

create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- 1. CURRÍCULO
-- ---------------------------------------------------------------------
create table if not exists public.course_sections (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  position    int  not null,
  title       text not null,
  description text,
  unique (level, position)
);

create table if not exists public.course_units (
  id               bigint generated always as identity primary key,
  slug             text   not null unique,
  section_id       bigint not null references public.course_sections(id) on delete cascade,
  position         int    not null,
  title            text   not null,
  description      text,
  legacy_lesson_id bigint references public.lessons(id) on delete set null, -- lección clásica equivalente
  unique (section_id, position)
);
create index if not exists course_units_section on public.course_units (section_id);

-- Temas de gramática completos (explicación, regla, ejemplos, excepciones, errores típicos)
create table if not exists public.grammar_topics (
  id                        bigint generated always as identity primary key,
  slug                      text not null unique,
  level                     text not null check (level in ('A2', 'B1', 'B2')),
  title                     text not null,
  summary                   text not null,                                  -- explicación sencilla
  rule                      text not null,                                  -- la regla en sí
  examples                  jsonb not null default '[]' check (jsonb_typeof(examples) = 'array'),        -- [{fr, es}]
  exceptions                jsonb not null default '[]' check (jsonb_typeof(exceptions) = 'array'),      -- [text]
  common_mistakes           jsonb not null default '[]' check (jsonb_typeof(common_mistakes) = 'array'), -- [{wrong, right, note}]
  legacy_grammar_section_id bigint unique references public.grammar_sections(id) on delete set null
);

create table if not exists public.lesson_nodes (
  id               bigint generated always as identity primary key,
  slug             text   not null unique,
  unit_id          bigint not null references public.course_units(id) on delete cascade,
  position         int    not null,
  kind             text   not null check (kind in
                     ('lesson', 'practice', 'story', 'grammar', 'vocabulary', 'audio', 'review', 'exam', 'challenge')),
  title            text   not null,
  description      text,
  grammar_topic_id bigint references public.grammar_topics(id) on delete set null,
  session_size     int    not null default 8 check (session_size between 3 and 15),
  unique (unit_id, position)
);
create index if not exists lesson_nodes_unit on public.lesson_nodes (unit_id);

-- ---------------------------------------------------------------------
-- 2. MOTOR DE EJERCICIOS
-- Estructura común para todos los tipos. Formato de `answer`:
--   {"index": n}            → opción correcta (options[n])
--   {"text": "..."}         → respuesta escrita (+ accepted_answers)
--   {"pairs": [[a, b], …]}  → emparejar
-- ---------------------------------------------------------------------
create table if not exists public.exercises (
  id               bigint generated always as identity primary key,
  slug             text   not null unique,
  node_id          bigint references public.lesson_nodes(id) on delete cascade,
  grammar_topic_id bigint references public.grammar_topics(id) on delete set null,
  type             text   not null check (type in (
                     'MULTIPLE_CHOICE', 'FILL_BLANK', 'TRANSLATION_FR_ES', 'TRANSLATION_ES_FR',
                     'LISTEN_MULTIPLE_CHOICE', 'LISTEN_TRANSCRIBE', 'ORDER_WORDS', 'MATCH_PAIRS',
                     'CONJUGATION', 'ERROR_CORRECTION', 'READING_COMPREHENSION', 'DICTATION', 'PRONUNCIATION')),
  level            text   not null check (level in ('A2', 'B1', 'B2')),
  skill            text   not null check (skill in
                     ('vocabulary', 'grammar', 'listening', 'reading', 'translation', 'writing', 'speaking')),
  prompt           text   not null,
  instructions     text,
  content          jsonb  not null default '{}' check (jsonb_typeof(content) = 'object'),
  options          jsonb  not null default '[]' check (jsonb_typeof(options) = 'array'),
  answer           jsonb  not null check (jsonb_typeof(answer) = 'object'
                     and (answer ? 'index' or answer ? 'text' or answer ? 'pairs')),
  accepted_answers text[] not null default '{}',
  explanation      text   not null,                       -- siempre se explica el porqué
  difficulty       smallint not null default 2 check (difficulty between 1 and 5),
  audio_url        text,
  status           text   not null default 'approved' check (status in ('approved', 'generated', 'reported')),
  source           text   not null default 'curated' check (source in ('curated', 'ai')),
  metadata         jsonb  not null default '{}',
  created_at       timestamptz not null default now(),
  check (node_id is not null or grammar_topic_id is not null),
  check (not (answer ? 'index') or ((answer->>'index')::int between 0 and jsonb_array_length(options) - 1))
);
create index if not exists exercises_node  on public.exercises (node_id);
create index if not exists exercises_topic on public.exercises (grammar_topic_id);

-- ---------------------------------------------------------------------
-- 3. PROGRESO DEL USUARIO
-- ---------------------------------------------------------------------
create table if not exists public.user_node_progress (
  user_id            uuid   not null references public.profiles(id) on delete cascade,
  node_id            bigint not null references public.lesson_nodes(id) on delete cascade,
  status             text   not null check (status in ('in_progress', 'completed', 'perfect')),
  best_score         int    not null default 0,
  best_total         int    not null default 0,
  mastery            smallint not null default 0 check (mastery between 0 and 100),
  attempts           int    not null default 0,
  first_completed_at timestamptz,
  last_attempt_at    timestamptz not null default now(),
  primary key (user_id, node_id)
);

create table if not exists public.practice_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid   not null references public.profiles(id) on delete cascade,
  node_id          bigint references public.lesson_nodes(id) on delete set null,
  grammar_topic_id bigint references public.grammar_topics(id) on delete set null,
  exercise_ids     bigint[] not null,
  xp_per_correct   int    not null default 0,   -- fijado al empezar (anti-farmeo)
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  correct_count    int,
  total_count      int,
  xp_awarded       int
);
create index if not exists practice_sessions_user on public.practice_sessions (user_id, started_at desc);

-- Cada respuesta enviada: historial de errores y analíticas de aprendizaje
create table if not exists public.exercise_attempts (
  id          bigint generated always as identity primary key,
  session_id  uuid   not null references public.practice_sessions(id) on delete cascade,
  user_id     uuid   not null references public.profiles(id) on delete cascade,
  exercise_id bigint not null references public.exercises(id) on delete cascade,
  answer      jsonb  not null,
  is_correct  boolean not null,
  created_at  timestamptz not null default now(),
  unique (session_id, exercise_id)
);
create index if not exists exercise_attempts_user     on public.exercise_attempts (user_id, created_at desc);
create index if not exists exercise_attempts_exercise on public.exercise_attempts (user_id, exercise_id);

-- ---------------------------------------------------------------------
-- 4. RLS
-- Contenido estructural: legible con sesión. `exercises` NO es legible
-- (contiene las respuestas); se sirve sin ellas mediante start_session().
-- Progreso: solo su dueño, y solo lectura.
-- ---------------------------------------------------------------------
alter table public.course_sections    enable row level security;
alter table public.course_units       enable row level security;
alter table public.grammar_topics     enable row level security;
alter table public.lesson_nodes       enable row level security;
alter table public.exercises          enable row level security;
alter table public.user_node_progress enable row level security;
alter table public.practice_sessions  enable row level security;
alter table public.exercise_attempts  enable row level security;

drop policy if exists "contenido legible" on public.course_sections;
drop policy if exists "contenido legible" on public.course_units;
drop policy if exists "contenido legible" on public.grammar_topics;
drop policy if exists "contenido legible" on public.lesson_nodes;
drop policy if exists "solo el dueño" on public.user_node_progress;
drop policy if exists "solo el dueño" on public.practice_sessions;
drop policy if exists "solo el dueño" on public.exercise_attempts;

create policy "contenido legible" on public.course_sections for select to authenticated using (true);
create policy "contenido legible" on public.course_units    for select to authenticated using (true);
create policy "contenido legible" on public.grammar_topics  for select to authenticated using (true);
create policy "contenido legible" on public.lesson_nodes    for select to authenticated using (true);
create policy "solo el dueño" on public.user_node_progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.practice_sessions  for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.exercise_attempts  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.course_sections, public.course_units, public.grammar_topics, public.lesson_nodes,
  public.exercises, public.user_node_progress, public.practice_sessions, public.exercise_attempts from anon, authenticated;
grant select on public.course_sections, public.course_units, public.grammar_topics, public.lesson_nodes,
  public.user_node_progress, public.practice_sessions, public.exercise_attempts to authenticated;

-- ---------------------------------------------------------------------
-- 5. FUNCIONES INTERNAS (no ejecutables desde la app)
-- ---------------------------------------------------------------------

-- Normaliza una respuesta escrita: minúsculas, apóstrofos unificados,
-- sin puntuación y con espacios simples. Conserva los acentos.
create or replace function public._normalize_answer(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(lower(translate(coalesce(p, ''), '’‘´`', '''''''''')), '[^[:alnum:][:space:]]+', ' ', 'g'),
    '\s+', ' ', 'g'));
$$;

-- Corrige una respuesta: 'correct', 'accent' (bien salvo acentos) o 'wrong'
create or replace function public._grade(p_ex public.exercises, p_answer jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_given text;
  v_cand  text;
begin
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' then
    return 'wrong';
  end if;

  if p_ex.answer ? 'index' then
    if jsonb_typeof(p_answer->'index') <> 'number' then return 'wrong'; end if;
    return case when (p_answer->>'index')::int = (p_ex.answer->>'index')::int then 'correct' else 'wrong' end;
  end if;

  if p_ex.answer ? 'pairs' then
    if jsonb_typeof(p_answer->'pairs') <> 'array' then return 'wrong'; end if;
    -- Compara los pares como conjuntos (el orden en que se emparejan da igual)
    return case when
      (select array_agg(v order by v) from (
         select public._normalize_answer(x->>0) || '=' || public._normalize_answer(x->>1) as v
         from jsonb_array_elements(p_answer->'pairs') x) a)
      = (select array_agg(v order by v) from (
         select public._normalize_answer(x->>0) || '=' || public._normalize_answer(x->>1) as v
         from jsonb_array_elements(p_ex.answer->'pairs') x) b)
      then 'correct' else 'wrong' end;
  end if;

  v_given := public._normalize_answer(p_answer->>'text');
  if v_given = '' then return 'wrong'; end if;
  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    if public._normalize_answer(v_cand) = v_given then return 'correct'; end if;
  end loop;
  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    if extensions.unaccent(public._normalize_answer(v_cand)) = extensions.unaccent(v_given) then return 'accent'; end if;
  end loop;
  return 'wrong';
end; $$;

-- Texto que se muestra como "solución correcta"
create or replace function public._correct_display(p_ex public.exercises)
returns text language sql stable set search_path = '' as $$
  select case
    when p_ex.answer ? 'index' then p_ex.options->>((p_ex.answer->>'index')::int)
    when p_ex.answer ? 'pairs' then
      (select string_agg((x->>0) || ' = ' || (x->>1), ' · ') from jsonb_array_elements(p_ex.answer->'pairs') x)
    else p_ex.answer->>'text'
  end;
$$;

-- Ejercicio tal y como lo recibe la app: SIN respuesta ni explicación
create or replace function public._public_exercise(p_ex public.exercises)
returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'id', p_ex.id, 'type', p_ex.type, 'level', p_ex.level, 'skill', p_ex.skill,
    'prompt', p_ex.prompt, 'instructions', p_ex.instructions, 'content', p_ex.content,
    'options', p_ex.options, 'difficulty', p_ex.difficulty, 'audio_url', p_ex.audio_url);
$$;

-- Nodos de un nivel en orden de ruta con su estado para un usuario.
-- Desbloqueo lineal: un nodo está disponible si es el primero o el anterior está completado.
create or replace function public._path_nodes(p_user uuid, p_level text)
returns table (node_id bigint, unit_id bigint, rn bigint, status text, mastery smallint)
language sql stable security definer set search_path = '' as $$
  with ordered as (
    select n.id, n.unit_id, p.status as prog, coalesce(p.mastery, 0)::smallint as mastery,
           row_number() over w as rn,
           lag(p.status) over w as prev
    from public.lesson_nodes n
    join public.course_units u on u.id = n.unit_id
    join public.course_sections s on s.id = u.section_id
    left join public.user_node_progress p on p.node_id = n.id and p.user_id = p_user
    where s.level = p_level
    window w as (order by s.position, u.position, n.position)
  )
  select id, unit_id, rn,
    case
      when prog in ('completed', 'perfect') then prog
      when rn = 1 or prev in ('completed', 'perfect') or prog = 'in_progress' then coalesce(prog, 'available')
      else 'locked'
    end,
    mastery
  from ordered;
$$;

-- Desbloquea las insignias alcanzadas y devuelve solo las nuevas.
-- "sections" cuenta secciones clásicas + nodos de ruta completados.
create or replace function public._award_achievements(p_user uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_new json;
begin
  with stats as (
    select
      (select total_points from public.profiles where id = p_user) as points,
      (select count(*) from public.lesson_progress where user_id = p_user)
        + (select count(*) from public.user_node_progress where user_id = p_user and status in ('completed', 'perfect')) as sections,
      (select coalesce(sum(points), 0) from public.point_events
        where user_id = p_user and created_at >= date_trunc('week', now())) as weekly_points
  ), unlocked as (
    insert into public.user_achievements (user_id, achievement_id)
    select p_user, a.id
    from public.achievements a, stats s
    where case a.kind
            when 'points'   then s.points
            when 'sections' then s.sections
            else s.weekly_points
          end >= a.threshold
    on conflict do nothing
    returning achievement_id
  )
  select coalesce(json_agg(a), '[]'::json) into v_new
  from public.achievements a
  join unlocked u on u.achievement_id = a.id;
  return v_new;
end; $$;

-- ---------------------------------------------------------------------
-- 6. API PARA LA APP (supabase.rpc)
-- ---------------------------------------------------------------------

-- Ruta completa de un nivel: secciones → unidades → nodos con estado
create or replace function public.get_level_path(p_level text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_result json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_level not in ('A2', 'B1', 'B2') then raise exception 'Nivel no válido'; end if;

  with pn as (select * from public._path_nodes(v_user, p_level))
  select json_build_object(
    'level', p_level,
    'next_node_id', (select node_id from pn where status in ('available', 'in_progress') order by rn limit 1),
    'completed', (select count(*) from pn where status in ('completed', 'perfect')),
    'total', (select count(*) from pn),
    'sections', coalesce((
      select json_agg(json_build_object(
        'id', s.id, 'title', s.title, 'description', s.description, 'position', s.position,
        'units', coalesce((
          select json_agg(json_build_object(
            'id', u.id, 'title', u.title, 'description', u.description, 'position', u.position,
            'nodes', coalesce((
              select json_agg(json_build_object(
                'id', n.id, 'kind', n.kind, 'title', n.title, 'description', n.description,
                'position', n.position, 'grammar_topic_id', n.grammar_topic_id,
                'status', pn.status, 'mastery', pn.mastery) order by n.position)
              from public.lesson_nodes n join pn on pn.node_id = n.id
              where n.unit_id = u.id), '[]'::json)
          ) order by u.position)
          from public.course_units u where u.section_id = s.id), '[]'::json)
      ) order by s.position)
      from public.course_sections s where s.level = p_level), '[]'::json)
  ) into v_result;

  return v_result;
end; $$;

-- Resumen para Home: progreso por nivel y siguiente nodo recomendado de cada uno
create or replace function public.get_home_summary()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_agg(json_build_object(
      'level', l.level,
      'total', (select count(*) from public._path_nodes(v_user, l.level)),
      'completed', (select count(*) from public._path_nodes(v_user, l.level) where status in ('completed', 'perfect')),
      'next', (
        select json_build_object('node_id', n.id, 'node_title', n.title, 'kind', n.kind,
                                 'grammar_topic_id', n.grammar_topic_id,
                                 'unit_title', u.title, 'unit_position', u.position, 'section_title', s.title)
        from public._path_nodes(v_user, l.level) pn
        join public.lesson_nodes n on n.id = pn.node_id
        join public.course_units u on u.id = n.unit_id
        join public.course_sections s on s.id = u.section_id
        where pn.status in ('available', 'in_progress')
        order by pn.rn limit 1),
      'last_activity', (
        select max(ps.started_at) from public.practice_sessions ps
        join public.lesson_nodes n on n.id = ps.node_id
        join public.course_units u on u.id = n.unit_id
        join public.course_sections s on s.id = u.section_id
        where ps.user_id = v_user and s.level = l.level)
    ) order by l.level)
    from (values ('A2'), ('B1'), ('B2')) as l(level)
  );
end; $$;

-- Empieza una sesión de un nodo de la ruta o de práctica libre de un tema gramatical.
-- Elige los ejercicios en el servidor y los devuelve sin respuestas.
create or replace function public.start_session(p_node_id bigint default null, p_topic_id bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_node     public.lesson_nodes;
  v_level    text;
  v_status   text;
  v_size     int := 8;
  v_ids      bigint[];
  v_done     boolean;
  v_today    boolean;
  v_xp       int;
  v_session  uuid;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if (p_node_id is null) = (p_topic_id is null) then raise exception 'Indica un nodo o un tema'; end if;

  if p_node_id is not null then
    select * into v_node from public.lesson_nodes where id = p_node_id;
    if not found then raise exception 'Nodo no encontrado'; end if;

    select s.level into v_level
    from public.course_units u join public.course_sections s on s.id = u.section_id
    where u.id = v_node.unit_id;

    select pn.status into v_status from public._path_nodes(v_user, v_level) pn where pn.node_id = p_node_id;
    if v_status = 'locked' then raise exception 'Este nodo todavía está bloqueado'; end if;

    v_size := v_node.session_size;
    select array_agg(id) into v_ids from (
      select e.id from public.exercises e
      where e.node_id = p_node_id and e.status = 'approved'
      order by random() limit v_size) t;

    -- Repasos/exámenes/retos sin ejercicios propios: mezcla los nodos anteriores de la unidad
    if v_ids is null and v_node.kind in ('review', 'exam', 'challenge') then
      select array_agg(id) into v_ids from (
        select e.id from public.exercises e
        join public.lesson_nodes n on n.id = e.node_id
        where n.unit_id = v_node.unit_id and n.position < v_node.position and e.status = 'approved'
        order by random() limit v_size) t;
    end if;

    v_done := v_status in ('completed', 'perfect');
    select exists (
      select 1 from public.practice_sessions
      where user_id = v_user and node_id = p_node_id and xp_awarded > 0 and finished_at::date = current_date
    ) into v_today;
  else
    if not exists (select 1 from public.grammar_topics where id = p_topic_id) then
      raise exception 'Tema no encontrado';
    end if;
    select array_agg(id) into v_ids from (
      select e.id from public.exercises e
      where e.grammar_topic_id = p_topic_id and e.status = 'approved'
      order by random() limit v_size) t;

    v_done := exists (select 1 from public.practice_sessions
                      where user_id = v_user and grammar_topic_id = p_topic_id and finished_at is not null);
    select exists (
      select 1 from public.practice_sessions
      where user_id = v_user and grammar_topic_id = p_topic_id and xp_awarded > 0 and finished_at::date = current_date
    ) into v_today;
  end if;

  if v_ids is null then raise exception 'Este contenido todavía no tiene ejercicios'; end if;

  -- XP por acierto: 2 la primera vez, 1 al repetir, 0 si ya se recompensó hoy
  v_xp := case when not v_done then 2 when v_today then 0 else 1 end;

  insert into public.practice_sessions (user_id, node_id, grammar_topic_id, exercise_ids, xp_per_correct)
  values (v_user, p_node_id, p_topic_id, v_ids, v_xp)
  returning id into v_session;

  if p_node_id is not null then
    insert into public.user_node_progress (user_id, node_id, status)
    values (v_user, p_node_id, 'in_progress')
    on conflict (user_id, node_id) do update set last_attempt_at = now();
  end if;

  return json_build_object(
    'session_id', v_session,
    'xp_per_correct', v_xp,
    'exercises', (
      select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
      from public.exercises e where e.id = any (v_ids))
  );
end; $$;

-- Corrige una respuesta en el servidor y devuelve el feedback pedagógico
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_grade   text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;

  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;
  if not (p_exercise_id = any (v_session.exercise_ids)) then raise exception 'El ejercicio no pertenece a la sesión'; end if;

  select * into v_ex from public.exercises where id = p_exercise_id;
  v_grade := public._grade(v_ex, p_answer);

  insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
  values (p_session_id, v_user, p_exercise_id, p_answer, v_grade <> 'wrong')
  on conflict (session_id, exercise_id) do nothing;
  if not found then raise exception 'Este ejercicio ya se respondió'; end if;

  return json_build_object(
    'correct', v_grade <> 'wrong',
    'accent_warning', v_grade = 'accent',
    'correct_answer', public._correct_display(v_ex),
    'explanation', v_ex.explanation,
    'xp', case when v_grade <> 'wrong' then v_session.xp_per_correct else 0 end
  );
end; $$;

-- Cierra la sesión: calcula nota, XP (con reglas anti-farmeo), estado del nodo e insignias
create or replace function public.finish_session(p_session_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_session  public.practice_sessions;
  v_total    int;
  v_answered int;
  v_correct  int;
  v_passed   boolean;
  v_perfect  boolean;
  v_prev     public.user_node_progress;
  v_xp       int;
  v_status   text;
  v_mastery  int := 0;
  v_points   int;
  v_level    text;
  v_next     bigint;
  v_topic    bigint;
  v_legacy   bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;

  select * into v_session from public.practice_sessions
  where id = p_session_id and user_id = v_user for update;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;

  v_total := cardinality(v_session.exercise_ids);
  select count(*), count(*) filter (where is_correct) into v_answered, v_correct
  from public.exercise_attempts where session_id = p_session_id;
  if v_answered < v_total then raise exception 'Faltan ejercicios por responder'; end if;

  v_passed  := v_correct * 100 >= v_total * 60;   -- aprobado con un 60 %
  v_perfect := v_correct = v_total;
  v_xp      := v_correct * v_session.xp_per_correct;

  if v_session.node_id is not null then
    select * into v_prev from public.user_node_progress where user_id = v_user and node_id = v_session.node_id;

    -- Bonus solo la primera vez: +10 al completar, +5 por la primera sesión perfecta
    if v_passed and v_prev.first_completed_at is null then v_xp := v_xp + 10; end if;
    if v_perfect and coalesce(v_prev.status, '') <> 'perfect' and v_session.xp_per_correct > 0 then v_xp := v_xp + 5; end if;

    v_mastery := greatest(coalesce(v_prev.mastery, 0), round(100.0 * v_correct / v_total)::int);
    v_status := case
      when v_prev.status = 'perfect' or v_perfect then 'perfect'
      when v_prev.status = 'completed' or v_passed then 'completed'
      else 'in_progress' end;

    insert into public.user_node_progress as p
      (user_id, node_id, status, best_score, best_total, mastery, attempts, first_completed_at, last_attempt_at)
    values (v_user, v_session.node_id, v_status, v_correct, v_total, v_mastery, 1,
            case when v_passed then now() end, now())
    on conflict (user_id, node_id) do update set
      status             = excluded.status,
      best_score         = greatest(p.best_score, excluded.best_score),
      best_total         = case when excluded.best_score >= p.best_score then excluded.best_total else p.best_total end,
      mastery            = excluded.mastery,
      attempts           = p.attempts + 1,
      first_completed_at = coalesce(p.first_completed_at, excluded.first_completed_at),
      last_attempt_at    = now();

    select n.grammar_topic_id, s.level into v_topic, v_level
    from public.lesson_nodes n
    join public.course_units u on u.id = n.unit_id
    join public.course_sections s on s.id = u.section_id
    where n.id = v_session.node_id;

    select pn.node_id into v_next from public._path_nodes(v_user, v_level) pn
    where pn.status in ('available', 'in_progress') order by pn.rn limit 1;
  else
    v_topic := v_session.grammar_topic_id;
  end if;

  v_xp := least(v_xp, 100);

  update public.practice_sessions
  set finished_at = now(), correct_count = v_correct, total_count = v_total, xp_awarded = v_xp
  where id = p_session_id;

  if v_xp > 0 then
    insert into public.point_events (user_id, lesson_id, source, points)
    values (v_user, null, case when v_session.node_id is not null then 'node' else 'practice' end, v_xp);
    update public.profiles set total_points = total_points + v_xp where id = v_user;
  end if;

  -- Gramática de las lecciones clásicas: aprobar la práctica marca su pestaña como hecha
  if v_passed and v_topic is not null then
    select gs.lesson_id into v_legacy
    from public.grammar_topics t join public.grammar_sections gs on gs.id = t.legacy_grammar_section_id
    where t.id = v_topic;
    if v_legacy is not null then
      insert into public.lesson_progress (user_id, lesson_id, section, score)
      values (v_user, v_legacy, 'grammar', 1)
      on conflict (user_id, lesson_id, section) do nothing;
    end if;
  end if;

  select total_points into v_points from public.profiles where id = v_user;

  return json_build_object(
    'correct', v_correct,
    'total', v_total,
    'passed', v_passed,
    'perfect', v_perfect,
    'xp_awarded', v_xp,
    'total_points', v_points,
    'status', v_status,
    'mastery', v_mastery,
    'next_node_id', v_next,
    'new_achievements', public._award_achievements(v_user)
  );
end; $$;

-- complete_section() de las lecciones clásicas: mismo comportamiento que antes,
-- pero las insignias usan el cálculo común (incluye nodos de ruta).
create or replace function public.complete_section(p_lesson_id bigint, p_section text, p_correct int, p_total int)
returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_score  int  := least(greatest(p_correct, 0), greatest(p_total, 0));
  v_prev   int;
  v_points int;
  v_total  int;
begin
  if v_user is null then
    raise exception 'No autenticado';
  end if;

  select score into v_prev
  from public.lesson_progress
  where user_id = v_user and lesson_id = p_lesson_id and section = p_section;

  v_points := greatest(v_score - coalesce(v_prev, 0), 0) * 10;

  insert into public.lesson_progress (user_id, lesson_id, section, score)
  values (v_user, p_lesson_id, p_section, v_score)
  on conflict (user_id, lesson_id, section)
  do update set score = greatest(public.lesson_progress.score, excluded.score), completed_at = now();

  if v_points > 0 then
    insert into public.point_events (user_id, lesson_id, source, points)
    values (v_user, p_lesson_id, p_section, v_points);
    update public.profiles set total_points = total_points + v_points where id = v_user;
  end if;

  select total_points into v_total from public.profiles where id = v_user;

  return json_build_object(
    'points_awarded',   v_points,
    'total_points',     v_total,
    'new_achievements', public._award_achievements(v_user)
  );
end; $$;

-- ---------------------------------------------------------------------
-- 7. PERMISOS DE EJECUCIÓN
-- ---------------------------------------------------------------------
revoke execute on function public._normalize_answer(text)                         from public, anon, authenticated;
revoke execute on function public._grade(public.exercises, jsonb)                  from public, anon, authenticated;
revoke execute on function public._correct_display(public.exercises)               from public, anon, authenticated;
revoke execute on function public._public_exercise(public.exercises)               from public, anon, authenticated;
revoke execute on function public._path_nodes(uuid, text)                          from public, anon, authenticated;
revoke execute on function public._award_achievements(uuid)                        from public, anon, authenticated;

revoke execute on function public.get_level_path(text)                             from public, anon;
revoke execute on function public.get_home_summary()                               from public, anon;
revoke execute on function public.start_session(bigint, bigint)                    from public, anon;
revoke execute on function public.submit_answer(uuid, bigint, jsonb)               from public, anon;
revoke execute on function public.finish_session(uuid)                             from public, anon;
revoke execute on function public.complete_section(bigint, text, int, int)         from public, anon;

grant execute on function public.get_level_path(text)                to authenticated;
grant execute on function public.get_home_summary()                  to authenticated;
grant execute on function public.start_session(bigint, bigint)       to authenticated;
grant execute on function public.submit_answer(uuid, bigint, jsonb)  to authenticated;
grant execute on function public.finish_session(uuid)                to authenticated;
grant execute on function public.complete_section(bigint, text, int, int) to authenticated;
