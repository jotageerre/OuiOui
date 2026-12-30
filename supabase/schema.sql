-- =====================================================================
-- OuiOui · Esquema de base de datos
-- Ejecutar completo en: Supabase Dashboard → SQL Editor → New query
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. USUARIOS
-- Supabase Auth guarda email y contraseña en auth.users.
-- "profiles" guarda los datos de la app (nombre y puntos totales).
-- ---------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  username     text not null,
  total_points int  not null default 0,
  created_at   timestamptz not null default now()
);

-- Crea el perfil automáticamente cuando alguien se registra
create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)));
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. CONTENIDO (lecciones, vocabulario, audio, gramática)
-- ---------------------------------------------------------------------
create table public.lessons (
  id          bigint generated always as identity primary key,
  level       text not null check (level in ('A2', 'B1', 'B2')),
  title       text not null,
  description text,
  position    int  not null default 0          -- orden dentro del nivel
);

-- Palabras de una lección; los ejercicios de tarjetas se generan a partir de aquí
create table public.vocabulary_items (
  id             bigint generated always as identity primary key,
  lesson_id      bigint not null references public.lessons(id) on delete cascade,
  word_fr        text not null,
  translation_es text not null,
  example_fr     text
);

-- Un audio (subido a Supabase Storage) por ejercicio de comprensión
create table public.audio_exercises (
  id         bigint generated always as identity primary key,
  lesson_id  bigint not null references public.lessons(id) on delete cascade,
  title      text not null,
  audio_url  text not null,
  transcript text
);

-- Preguntas de opción múltiple de cada audio
create table public.audio_questions (
  id                bigint generated always as identity primary key,
  audio_exercise_id bigint not null references public.audio_exercises(id) on delete cascade,
  question          text   not null,
  options           text[] not null check (array_length(options, 1) between 2 and 6),
  correct_index     int    not null,
  check (correct_index >= 0 and correct_index < array_length(options, 1))
);

-- Explicaciones de gramática con ejemplos [{ "fr": "...", "es": "..." }]
create table public.grammar_sections (
  id          bigint generated always as identity primary key,
  lesson_id   bigint not null references public.lessons(id) on delete cascade,
  title       text  not null,
  explanation text  not null,
  examples    jsonb not null default '[]',
  position    int   not null default 0
);

-- ---------------------------------------------------------------------
-- 3. PROGRESO Y LOGROS
-- ---------------------------------------------------------------------
-- Mejor resultado del usuario en cada sección de cada lección
create table public.lesson_progress (
  user_id      uuid   not null references public.profiles(id) on delete cascade,
  lesson_id    bigint not null references public.lessons(id) on delete cascade,
  section      text   not null check (section in ('vocabulary', 'audio', 'grammar')),
  score        int    not null default 0,         -- respuestas correctas
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id, section)
);

-- Historial de puntos ganados (sirve para el progreso semanal)
create table public.point_events (
  id         bigint generated always as identity primary key,
  user_id    uuid   not null references public.profiles(id) on delete cascade,
  lesson_id  bigint references public.lessons(id) on delete set null,
  source     text   not null,
  points     int    not null check (points between 0 and 100),
  created_at timestamptz not null default now()
);
create index point_events_user_date on public.point_events (user_id, created_at);

-- Catálogo de insignias. kind indica qué se mide:
--   points        → puntos totales
--   sections      → secciones completadas
--   weekly_points → puntos de la semana actual (lunes a domingo)
create table public.achievements (
  id          text primary key,
  title       text not null,
  description text not null,
  icon        text not null,                       -- emoji
  kind        text not null check (kind in ('points', 'sections', 'weekly_points')),
  threshold   int  not null
);

-- Insignias que ha desbloqueado cada usuario
create table public.user_achievements (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete cascade,
  unlocked_at    timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

-- ---------------------------------------------------------------------
-- 4. SEGURIDAD (Row Level Security)
-- El contenido lo puede leer cualquier usuario con sesión.
-- Los datos personales solo los lee su dueño.
-- Nadie escribe progreso directamente: se hace con complete_section().
-- ---------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.lessons           enable row level security;
alter table public.vocabulary_items  enable row level security;
alter table public.audio_exercises   enable row level security;
alter table public.audio_questions   enable row level security;
alter table public.grammar_sections  enable row level security;
alter table public.lesson_progress   enable row level security;
alter table public.point_events      enable row level security;
alter table public.achievements      enable row level security;
alter table public.user_achievements enable row level security;

create policy "contenido legible" on public.lessons          for select to authenticated using (true);
create policy "contenido legible" on public.vocabulary_items for select to authenticated using (true);
create policy "contenido legible" on public.audio_exercises  for select to authenticated using (true);
create policy "contenido legible" on public.audio_questions  for select to authenticated using (true);
create policy "contenido legible" on public.grammar_sections for select to authenticated using (true);
create policy "contenido legible" on public.achievements     for select to authenticated using (true);

create policy "solo el dueño" on public.profiles          for select to authenticated using ((select auth.uid()) = id);
create policy "solo el dueño" on public.lesson_progress   for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.point_events      for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.user_achievements for select to authenticated using ((select auth.uid()) = user_id);

grant select on public.profiles, public.lessons, public.vocabulary_items, public.audio_exercises,
  public.audio_questions, public.grammar_sections, public.lesson_progress, public.point_events,
  public.achievements, public.user_achievements to authenticated;

-- ---------------------------------------------------------------------
-- 5. FUNCIONES (se llaman desde la app con supabase.rpc)
-- ---------------------------------------------------------------------

-- Guarda el resultado de una sección, suma puntos y desbloquea insignias.
-- Solo da puntos por la MEJORA sobre el mejor intento anterior (10 pts por acierto),
-- así repetir una lección no infla los puntos.
-- Devuelve: { points_awarded, total_points, new_achievements: [...] }
create function public.complete_section(p_lesson_id bigint, p_section text, p_correct int, p_total int)
returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_score  int  := least(greatest(p_correct, 0), greatest(p_total, 0));
  v_prev   int;
  v_points int;
  v_total  int;
  v_new    json;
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

  -- Inserta las insignias cuyo umbral ya se alcanzó y devuelve solo las nuevas
  with stats as (
    select
      v_total as points,
      (select count(*) from public.lesson_progress where user_id = v_user) as sections,
      (select coalesce(sum(points), 0) from public.point_events
        where user_id = v_user and created_at >= date_trunc('week', now())) as weekly_points
  ), unlocked as (
    insert into public.user_achievements (user_id, achievement_id)
    select v_user, a.id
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

  return json_build_object(
    'points_awarded',   v_points,
    'total_points',     v_total,
    'new_achievements', v_new
  );
end; $$;

-- Puntos por día de la semana actual (lunes → domingo, 7 filas siempre)
create function public.weekly_progress()
returns table (day date, points int)
language sql stable set search_path = '' as $$
  with days as (
    select (date_trunc('week', current_date) + n * interval '1 day')::date as day
    from generate_series(0, 6) as n
  )
  select d.day, coalesce(sum(e.points), 0)::int as points
  from days d
  left join public.point_events e
    on e.user_id = auth.uid() and e.created_at::date = d.day
  group by d.day
  order by d.day;
$$;

revoke execute on function public.complete_section(bigint, text, int, int) from anon, public;
revoke execute on function public.weekly_progress() from anon, public;
grant  execute on function public.complete_section(bigint, text, int, int) to authenticated;
grant  execute on function public.weekly_progress() to authenticated;
