-- =====================================================================
-- OuiOui v4 · Vidas, gemas, racha con protector (todo en el servidor)
--
-- VIDAS ❤️  máx. 5 (configurable). Cada fallo en la Ruta "competitiva" (un nodo
--          todavía no completado) cuesta 1. Con 0 vidas solo se bloquea empezar
--          un nodo nuevo de la Ruta; Repasar, Vocabulario, Écrire, Parler, la
--          práctica libre y repetir nodos completados siguen disponibles.
--          Se regenera 1 vida cada X minutos (game_config.heart_regen_minutes),
--          calculado en el servidor de forma perezosa (sin cron).
--          «Recuperar vidas»: una práctica de repaso aprobada devuelve 1 vida.
-- GEMAS 💎 se ganan en el servidor (unidades, rachas, retos, logros, sesiones
--          perfectas, objetivo diario) y se gastan en protector de racha o en
--          recuperar una vida. Sin compras reales. Cada recompensa es idempotente
--          (gem_transactions es único por usuario + motivo + referencia).
-- RACHA 🔥 días con actividad válida en la zona horaria del alumno. El protector
--          (streak freeze) se compra con gemas y el servidor lo gasta solo cuando
--          hay días sin actividad: esos días mantienen la racha pero no la suman.
--
-- La app no puede escribir en ninguna de estas tablas: solo RPC security definer.
-- Idempotente y sin borrar datos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. CONFIGURACIÓN
-- ---------------------------------------------------------------------
create table if not exists public.game_config (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.game_config (key, value) values
  ('hearts_max', '5'),
  ('heart_regen_minutes', '240'),          -- 1 vida cada 4 h
  ('heart_refill_gem_cost', '20'),
  ('heart_recovery_daily_max', '5'),       -- vidas recuperables al día con práctica
  ('heart_recovery_pass_pct', '80'),
  ('streak_freeze_gem_cost', '50'),
  ('streak_freeze_max', '2'),
  ('daily_goal_xp', '30'),
  ('gems_daily_goal', '5'),
  ('gems_unit_complete', '20'),
  ('gems_challenge', '10'),
  ('gems_perfect_session', '5'),
  ('gems_perfect_daily_max', '3'),
  ('gems_achievement', '5'),
  ('gems_streak_milestones', '{"3": 5, "7": 15, "14": 20, "30": 50, "60": 60, "100": 100, "365": 200}')
on conflict (key) do nothing;

create or replace function public._cfg_int(p_key text, p_default int)
returns int language sql stable set search_path = '' as $$
  select coalesce((select (value #>> '{}')::int from public.game_config where key = p_key), p_default);
$$;

-- ---------------------------------------------------------------------
-- 2. TABLAS
-- ---------------------------------------------------------------------
create table if not exists public.user_game_state (
  user_id           uuid primary key references public.profiles(id) on delete cascade,
  hearts            int  not null default 5 check (hearts >= 0),
  hearts_updated_at timestamptz not null default now(),   -- referencia de la regeneración
  gems              int  not null default 0 check (gems >= 0),
  streak_freezes    int  not null default 0 check (streak_freezes >= 0),
  created_at        timestamptz not null default now()
);

create table if not exists public.gem_transactions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  amount     int  not null check (amount <> 0),
  reason     text not null check (reason in (
               'daily_goal', 'unit_complete', 'challenge', 'perfect_session', 'achievement', 'streak_milestone',
               'buy_streak_freeze', 'buy_heart', 'welcome', 'league_reward', 'admin')),
  ref        text not null,
  created_at timestamptz not null default now(),
  unique (user_id, reason, ref)
);
create index if not exists gem_transactions_user on public.gem_transactions (user_id, created_at desc);

create table if not exists public.heart_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  delta      int  not null,
  reason     text not null check (reason in ('wrong_answer', 'regen', 'recovery_practice', 'gems', 'admin')),
  ref        text,
  created_at timestamptz not null default now()
);
create index if not exists heart_events_user on public.heart_events (user_id, created_at desc);

create table if not exists public.streak_freeze_days (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  day        date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Tipo de sesión: ruta (puede costar vidas), práctica libre o «Recuperar vidas»
alter table public.practice_sessions add column if not exists kind text not null default 'practice';
alter table public.practice_sessions add column if not exists competitive boolean not null default false;
alter table public.practice_sessions add column if not exists hearts_lost int not null default 0;
do $$ begin
  alter table public.practice_sessions add constraint practice_sessions_kind_check
    check (kind in ('path', 'practice', 'heart_recovery'));
exception when duplicate_object then null; end $$;
update public.practice_sessions set kind = 'path' where node_id is not null and kind = 'practice';

alter table public.user_game_state    enable row level security;
alter table public.gem_transactions   enable row level security;
alter table public.heart_events       enable row level security;
alter table public.streak_freeze_days enable row level security;
alter table public.game_config        enable row level security;

drop policy if exists "solo el dueño" on public.user_game_state;
drop policy if exists "solo el dueño" on public.gem_transactions;
drop policy if exists "solo el dueño" on public.heart_events;
drop policy if exists "solo el dueño" on public.streak_freeze_days;
drop policy if exists "legible" on public.game_config;
create policy "solo el dueño" on public.user_game_state    for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.gem_transactions   for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.heart_events       for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.streak_freeze_days for select to authenticated using ((select auth.uid()) = user_id);
create policy "legible" on public.game_config for select to authenticated using (true);

revoke all on public.user_game_state, public.gem_transactions, public.heart_events, public.streak_freeze_days,
  public.game_config from anon, authenticated;
grant select on public.user_game_state, public.gem_transactions, public.heart_events, public.streak_freeze_days,
  public.game_config to authenticated;

-- ---------------------------------------------------------------------
-- 3. VIDAS
-- ---------------------------------------------------------------------
create or replace function public._game_state(p_user uuid)
returns public.user_game_state language plpgsql security definer set search_path = '' as $$
declare v public.user_game_state;
begin
  insert into public.user_game_state (user_id, hearts) values (p_user, public._cfg_int('hearts_max', 5))
  on conflict (user_id) do nothing;
  select * into v from public.user_game_state where user_id = p_user for update;
  return v;
end; $$;

/** Regenera las vidas que tocan desde la última referencia. Devuelve el estado. */
create or replace function public._regen_hearts(p_user uuid)
returns public.user_game_state language plpgsql security definer set search_path = '' as $$
declare
  v      public.user_game_state := public._game_state(p_user);
  v_max  int := public._cfg_int('hearts_max', 5);
  v_step interval := make_interval(mins => greatest(public._cfg_int('heart_regen_minutes', 240), 1));
  v_n    int;
begin
  if v.hearts >= v_max then
    -- Llenas: la referencia es "ahora" (el reloj empieza al perder la primera)
    update public.user_game_state set hearts = v_max, hearts_updated_at = now() where user_id = p_user returning * into v;
    return v;
  end if;
  v_n := floor(extract(epoch from (now() - v.hearts_updated_at)) / extract(epoch from v_step))::int;
  if v_n > 0 then
    v_n := least(v_n, v_max - v.hearts);
    update public.user_game_state
    set hearts = hearts + v_n,
        hearts_updated_at = case when hearts + v_n >= v_max then now() else hearts_updated_at + v_step * v_n end
    where user_id = p_user returning * into v;
    insert into public.heart_events (user_id, delta, reason) values (p_user, v_n, 'regen');
  end if;
  return v;
end; $$;

create or replace function public._lose_heart(p_user uuid, p_ref text)
returns int language plpgsql security definer set search_path = '' as $$
declare v public.user_game_state := public._regen_hearts(p_user);
begin
  if v.hearts <= 0 then return 0; end if;
  update public.user_game_state
  set hearts = hearts - 1,
      hearts_updated_at = case when v.hearts >= public._cfg_int('hearts_max', 5) then now() else hearts_updated_at end
  where user_id = p_user returning * into v;
  insert into public.heart_events (user_id, delta, reason, ref) values (p_user, -1, 'wrong_answer', p_ref);
  return v.hearts;
end; $$;

create or replace function public._gain_heart(p_user uuid, p_reason text, p_ref text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v     public.user_game_state := public._regen_hearts(p_user);
  v_max int := public._cfg_int('hearts_max', 5);
begin
  if v.hearts >= v_max then return v.hearts; end if;
  update public.user_game_state
  set hearts = hearts + 1,
      hearts_updated_at = case when hearts + 1 >= v_max then now() else hearts_updated_at end
  where user_id = p_user returning * into v;
  insert into public.heart_events (user_id, delta, reason, ref) values (p_user, 1, p_reason, p_ref);
  return v.hearts;
end; $$;

-- ---------------------------------------------------------------------
-- 4. GEMAS
-- ---------------------------------------------------------------------
/** Suma (o resta) gemas una sola vez por (motivo, referencia). Devuelve lo aplicado (0 si ya existía). */
create or replace function public._award_gems(p_user uuid, p_amount int, p_reason text, p_ref text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if p_amount = 0 then return 0; end if;
  perform public._game_state(p_user);
  insert into public.gem_transactions (user_id, amount, reason, ref) values (p_user, p_amount, p_reason, p_ref)
  on conflict (user_id, reason, ref) do nothing
  returning id into v_id;
  if v_id is null then return 0; end if;
  update public.user_game_state set gems = gems + p_amount where user_id = p_user;  -- check (gems >= 0) protege el saldo
  return p_amount;
end; $$;

-- ---------------------------------------------------------------------
-- 5. RACHA CON PROTECTOR
-- ---------------------------------------------------------------------
-- Racha: días con actividad + días protegidos (que unen la racha pero no suman)
create or replace function public._streak(p_user uuid, out current_streak int, out best_streak int)
language sql stable security definer set search_path = '' as $$
  with act as (select d from public._activity_days(p_user)),
  days as (
    select d, true as active from act
    union
    select f.day, false from public.streak_freeze_days f
    where f.user_id = p_user and not exists (select 1 from act where act.d = f.day)
  ),
  runs as (
    select max(d) as end_d, count(*) filter (where active)::int as len
    from (select d, active, d - (row_number() over (order by d))::int as grp from days) x
    group by grp
  )
  select
    coalesce((select len from runs
              where end_d >= public._local_date(now(), public._user_tz(p_user)) - 1
              order by end_d desc limit 1), 0),
    coalesce((select max(len) from runs), 0);
$$;

/**
 * Gasta protectores automáticamente si hay días perdidos entre la última actividad
 * y ayer, siempre que alcancen para cubrirlos todos. Devuelve los días protegidos.
 */
create or replace function public._apply_streak_freezes(p_user uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v       public.user_game_state := public._game_state(p_user);
  v_today date := public._local_date(now(), public._user_tz(p_user));
  v_last  date;
  v_gap   int;
begin
  if v.streak_freezes <= 0 then return 0; end if;
  select max(d) into v_last from (
    select d from public._activity_days(p_user) where d < v_today
    union all
    select day from public.streak_freeze_days where user_id = p_user and day < v_today) x;
  if v_last is null then return 0; end if;
  v_gap := (v_today - 1) - v_last;             -- días sin actividad hasta ayer
  if v_gap <= 0 or v_gap > v.streak_freezes then return 0; end if;
  insert into public.streak_freeze_days (user_id, day)
  select p_user, g::date from generate_series(v_last + 1, v_today - 1, interval '1 day') g
  on conflict do nothing;
  update public.user_game_state set streak_freezes = streak_freezes - v_gap where user_id = p_user;
  return v_gap;
end; $$;

-- ---------------------------------------------------------------------
-- 6. LIQUIDACIÓN PEREZOSA (se llama al leer el estado y al terminar sesiones)
-- ---------------------------------------------------------------------
create or replace function public._settle_game(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tz      text := public._user_tz(p_user);
  v_today   date := public._local_date(now(), v_tz);
  v_streak  record;
  v_mile    record;
  r         record;
begin
  perform public._regen_hearts(p_user);
  perform public._apply_streak_freezes(p_user);

  -- Objetivo diario de XP
  if (select coalesce(sum(points), 0) from public.point_events
      where user_id = p_user and public._local_date(created_at, v_tz) = v_today) >= public._cfg_int('daily_goal_xp', 30) then
    perform public._award_gems(p_user, public._cfg_int('gems_daily_goal', 5), 'daily_goal', v_today::text);
  end if;

  -- Hitos de racha (la referencia incluye el inicio aproximado de la racha: una racha nueva vuelve a premiar)
  select * into v_streak from public._streak(p_user);
  for v_mile in select key::int as days, value::int as gems
                from jsonb_each_text(coalesce((select value from public.game_config where key = 'gems_streak_milestones'), '{}'))
  loop
    if v_streak.current_streak >= v_mile.days then
      perform public._award_gems(p_user, v_mile.gems, 'streak_milestone',
        v_mile.days || '@' || (v_today - v_streak.current_streak)::text);
    end if;
  end loop;

  -- Unidades completadas (todos sus nodos completados) y retos superados
  for r in
    select u.id from public.course_units u
    where exists (select 1 from public.lesson_nodes n where n.unit_id = u.id)
      and not exists (
        select 1 from public.lesson_nodes n
        left join public.user_node_progress p on p.node_id = n.id and p.user_id = p_user
        where n.unit_id = u.id and coalesce(p.status, '') not in ('completed', 'perfect'))
      and not exists (select 1 from public.gem_transactions g
                      where g.user_id = p_user and g.reason = 'unit_complete' and g.ref = u.id::text)
  loop
    perform public._award_gems(p_user, public._cfg_int('gems_unit_complete', 20), 'unit_complete', r.id::text);
  end loop;

  for r in
    select n.id from public.lesson_nodes n
    join public.user_node_progress p on p.node_id = n.id and p.user_id = p_user
    where n.kind = 'challenge' and p.status in ('completed', 'perfect')
      and not exists (select 1 from public.gem_transactions g
                      where g.user_id = p_user and g.reason = 'challenge' and g.ref = n.id::text)
  loop
    perform public._award_gems(p_user, public._cfg_int('gems_challenge', 10), 'challenge', r.id::text);
  end loop;
end; $$;

-- ---------------------------------------------------------------------
-- 7. ESTADO PARA LA APP
-- ---------------------------------------------------------------------
create or replace function public.get_game_status()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v        public.user_game_state;
  v_streak record;
  v_tz     text;
  v_max    int := public._cfg_int('hearts_max', 5);
  v_regen  int := public._cfg_int('heart_regen_minutes', 240);
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._settle_game(v_user);
  select * into v from public.user_game_state where user_id = v_user;
  select * into v_streak from public._streak(v_user);
  v_tz := public._user_tz(v_user);
  return json_build_object(
    'hearts', v.hearts,
    'hearts_max', v_max,
    'next_heart_at', case when v.hearts < v_max then v.hearts_updated_at + make_interval(mins => v_regen) end,
    'heart_regen_minutes', v_regen,
    'gems', v.gems,
    'streak', v_streak.current_streak,
    'best_streak', v_streak.best_streak,
    'streak_freezes', v.streak_freezes,
    'streak_freeze_max', public._cfg_int('streak_freeze_max', 2),
    'streak_freeze_cost', public._cfg_int('streak_freeze_gem_cost', 50),
    'heart_refill_cost', public._cfg_int('heart_refill_gem_cost', 20),
    'daily_goal_xp', public._cfg_int('daily_goal_xp', 30),
    'today_xp', (select coalesce(sum(points), 0) from public.point_events
                 where user_id = v_user and public._local_date(created_at, v_tz) = public._local_date(now(), v_tz)),
    'active_today', exists (select 1 from public._activity_days(v_user) a where a.d = public._local_date(now(), v_tz)),
    'frozen_days', (select coalesce(json_agg(day order by day desc), '[]'::json) from (
                      select day from public.streak_freeze_days where user_id = v_user order by day desc limit 7) f),
    'recent_gems', (select coalesce(json_agg(json_build_object('amount', amount, 'reason', reason, 'at', created_at)
                                             order by created_at desc), '[]'::json)
                    from (select amount, reason, created_at from public.gem_transactions
                          where user_id = v_user order by created_at desc limit 10) g),
    'recoveries_left', greatest(public._cfg_int('heart_recovery_daily_max', 5) - (
                         select count(*) from public.heart_events
                         where user_id = v_user and reason = 'recovery_practice'
                           and public._local_date(created_at, v_tz) = public._local_date(now(), v_tz)), 0));
end; $$;

create or replace function public.buy_streak_freeze()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v      public.user_game_state;
  v_cost int := public._cfg_int('streak_freeze_gem_cost', 50);
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._settle_game(v_user);
  v := public._game_state(v_user);
  if v.streak_freezes >= public._cfg_int('streak_freeze_max', 2) then raise exception 'MAX_FREEZES'; end if;
  if v.gems < v_cost then raise exception 'NOT_ENOUGH_GEMS'; end if;
  perform public._award_gems(v_user, -v_cost, 'buy_streak_freeze', gen_random_uuid()::text);
  update public.user_game_state set streak_freezes = streak_freezes + 1 where user_id = v_user;
  return public.get_game_status();
end; $$;

create or replace function public.refill_heart_with_gems()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v      public.user_game_state;
  v_cost int := public._cfg_int('heart_refill_gem_cost', 20);
  v_ref  text := gen_random_uuid()::text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v := public._regen_hearts(v_user);
  if v.hearts >= public._cfg_int('hearts_max', 5) then raise exception 'HEARTS_FULL'; end if;
  if v.gems < v_cost then raise exception 'NOT_ENOUGH_GEMS'; end if;
  perform public._award_gems(v_user, -v_cost, 'buy_heart', v_ref);
  perform public._gain_heart(v_user, 'gems', v_ref);
  return public.get_game_status();
end; $$;

-- ---------------------------------------------------------------------
-- 8. SESIONES: start / submit / finish con vidas
-- ---------------------------------------------------------------------
-- Se conservan las versiones anteriores como núcleo interno y se envuelven.
do $$ begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = '_start_session_core') then
    alter function public.start_session(bigint, bigint) rename to _start_session_core;
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = '_finish_session_core') then
    alter function public.finish_session(uuid) rename to _finish_session_core;
  end if;
end $$;
revoke all on function public._start_session_core(bigint, bigint), public._finish_session_core(uuid)
  from public, anon, authenticated;

create or replace function public.start_session(p_node_id bigint default null, p_topic_id bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user        uuid := auth.uid();
  v_level       text;
  v_status      text;
  v_competitive boolean := false;
  v             public.user_game_state;
  v_res         jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._settle_game(v_user);

  if p_node_id is not null then
    select s.level into v_level
    from public.lesson_nodes n join public.course_units u on u.id = n.unit_id
    join public.course_sections s on s.id = u.section_id where n.id = p_node_id;
    select pn.status into v_status from public._path_nodes(v_user, v_level) pn where pn.node_id = p_node_id;
    -- Competitiva = nodo de la ruta todavía no completado. Repetir uno completado es práctica.
    v_competitive := coalesce(v_status, '') not in ('completed', 'perfect');
    v := public._game_state(v_user);
    if v_competitive and v.hearts <= 0 then raise exception 'NO_HEARTS'; end if;
  end if;

  v_res := public._start_session_core(p_node_id, p_topic_id)::jsonb;
  update public.practice_sessions
  set kind = case when p_node_id is not null then 'path' else 'practice' end,
      competitive = v_competitive
  where id = (v_res->>'session_id')::uuid;

  v := public._game_state(v_user);
  return (v_res || jsonb_build_object(
    'competitive', v_competitive,
    'hearts', v.hearts,
    'hearts_max', public._cfg_int('hearts_max', 5)))::json;
end; $$;

/** «Recuperar vidas»: repaso de fallos recientes (o de nodos completados). Sin coste de vidas. */
create or replace function public.start_heart_recovery()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_ids     bigint[];
  v_session uuid;
  v_tz      text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._settle_game(v_user);
  v_tz := public._user_tz(v_user);
  if (select count(*) from public.heart_events where user_id = v_user and reason = 'recovery_practice'
      and public._local_date(created_at, v_tz) = public._local_date(now(), v_tz))
     >= public._cfg_int('heart_recovery_daily_max', 5) then
    raise exception 'RECOVERY_LIMIT';
  end if;

  select array_agg(id) into v_ids from (
    select id from (
      -- 1º ejercicios fallados en los últimos 60 días, 2º de nodos completados, 3º del nivel actual
      select e.id, 0 as prio, random() as r from public.exercises e
      where e.status = 'approved' and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
        and exists (select 1 from public.exercise_attempts a where a.user_id = v_user and a.exercise_id = e.id
                    and not a.is_correct and a.created_at > now() - interval '60 days')
      union all
      select e.id, 1, random() from public.exercises e
      join public.user_node_progress p on p.node_id = e.node_id and p.user_id = v_user and p.status in ('completed', 'perfect')
      where e.status = 'approved' and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
      union all
      select e.id, 2, random() from public.exercises e
      where e.status = 'approved' and e.level = coalesce((select current_level from public.profiles where id = v_user), 'A2')
        and e.node_id is not null and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
    ) c
    group by id order by min(prio), min(r) limit 6) t;
  if v_ids is null then raise exception 'Este contenido todavía no tiene ejercicios'; end if;

  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive)
  values (v_user, v_ids, 1, 'heart_recovery', false)
  returning id into v_session;

  return json_build_object(
    'session_id', v_session,
    'xp_per_correct', 1,
    'kind', 'heart_recovery',
    'competitive', false,
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;

-- submit_answer v4: corrección con equivalencias + coste de vida en la ruta competitiva
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_res     jsonb;
  v_correct boolean;
  v_hearts  int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' or length(p_answer::text) > 4000 then
    raise exception 'Respuesta no válida';
  end if;

  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user for update;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;
  if not (p_exercise_id = any (v_session.exercise_ids)) then raise exception 'El ejercicio no pertenece a la sesión'; end if;

  select * into v_ex from public.exercises where id = p_exercise_id;
  v_res := public._grade_final(v_ex, p_answer);
  v_correct := (v_res->>'correct')::boolean;

  insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
  values (p_session_id, v_user, p_exercise_id, p_answer, v_correct)
  on conflict (session_id, exercise_id) do nothing;
  if not found then raise exception 'Este ejercicio ya se respondió'; end if;

  perform public._record_learning(
    v_user, public._exercise_concept(v_ex), v_correct,
    case when v_session.node_id is not null then 'path' else 'practice' end,
    case when (v_res->>'accent_error')::boolean then 'spelling' else public._exercise_error_type(v_ex) end,
    case when not v_correct then jsonb_build_object(
      'wrong', left(coalesce(
                 p_answer->>'text',
                 case when jsonb_typeof(p_answer->'index') = 'number'
                      then v_ex.options->>(floor((p_answer->>'index')::numeric)::int) end,
                 ''), 200),
      'right', public._correct_display(v_ex),
      'note', left(v_ex.explanation, 300)) end);

  if not v_correct and v_session.competitive then
    v_hearts := public._lose_heart(v_user, p_session_id::text);
    update public.practice_sessions set hearts_lost = hearts_lost + 1 where id = p_session_id;
  else
    v_hearts := (public._regen_hearts(v_user)).hearts;
  end if;

  return json_build_object(
    'correct', v_correct,
    'accent_warning', (v_res->>'accent_warning')::boolean,
    'accent_error', (v_res->>'accent_error')::boolean,
    'matched', v_res->>'matched',
    'equivalent', (v_res->>'equivalent')::boolean,
    'correct_answer', public._correct_display(v_ex),
    'explanation', v_ex.explanation,
    'xp', case when v_correct then v_session.xp_per_correct else 0 end,
    'hearts', v_hearts,
    'heart_lost', not v_correct and v_session.competitive,
    'out_of_hearts', v_session.competitive and v_hearts <= 0
  );
end; $$;

create or replace function public.finish_session(p_session_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_res     jsonb;
  v_gems    int := 0;  -- gemas de esta sesión (perfecta + logros); el total incluye unidades, racha…
  v_heart   boolean := false;
  v_tz      text;
  v_perfect_today int;
  v_before  int;
  a         json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user;
  if not found then raise exception 'Sesión no encontrada'; end if;

  v_before := (public._game_state(v_user)).gems;
  v_res := public._finish_session_core(p_session_id)::jsonb;
  v_tz := public._user_tz(v_user);

  -- «Recuperar vidas»: aprobar con el porcentaje configurado devuelve 1 vida
  if v_session.kind = 'heart_recovery'
     and (v_res->>'correct')::int * 100 >= (v_res->>'total')::int * public._cfg_int('heart_recovery_pass_pct', 80) then
    perform public._gain_heart(v_user, 'recovery_practice', p_session_id::text);
    v_heart := true;
  end if;

  -- Sesión perfecta (mín. 5 ejercicios, con XP, máx. N al día). «Recuperar vidas» no cuenta:
  -- si no, perder vidas y recuperarlas sería una forma de ganar gemas.
  if (v_res->>'perfect')::boolean and (v_res->>'total')::int >= 5 and v_session.xp_per_correct > 0
     and v_session.kind <> 'heart_recovery' then
    select count(*) into v_perfect_today from public.gem_transactions
    where user_id = v_user and reason = 'perfect_session'
      and public._local_date(created_at, v_tz) = public._local_date(now(), v_tz);
    if v_perfect_today < public._cfg_int('gems_perfect_daily_max', 3) then
      v_gems := v_gems + public._award_gems(v_user, public._cfg_int('gems_perfect_session', 5), 'perfect_session', p_session_id::text);
    end if;
  end if;

  -- Logros nuevos
  for a in select * from json_array_elements(coalesce(v_res->'new_achievements', '[]'::jsonb)::json) loop
    v_gems := v_gems + public._award_gems(v_user, public._cfg_int('gems_achievement', 5), 'achievement', a->>'id');
  end loop;

  -- Unidades, retos, objetivo diario y racha
  perform public._settle_game(v_user);

  return (v_res || jsonb_build_object(
    'kind', v_session.kind,
    'hearts_lost', v_session.hearts_lost,
    'heart_recovered', v_heart,
    'gems_earned', greatest((public._game_state(v_user)).gems - v_before, 0),
    'game', public.get_game_status()::jsonb))::json;
end; $$;

-- ---------------------------------------------------------------------
-- 9. PERMISOS
-- ---------------------------------------------------------------------
revoke all on function public._cfg_int(text, int), public._game_state(uuid), public._regen_hearts(uuid),
  public._lose_heart(uuid, text), public._gain_heart(uuid, text, text), public._award_gems(uuid, int, text, text),
  public._apply_streak_freezes(uuid), public._settle_game(uuid), public._streak(uuid)
  from public, anon, authenticated;
revoke all on function public.get_game_status(), public.buy_streak_freeze(), public.refill_heart_with_gems(),
  public.start_heart_recovery(), public.start_session(bigint, bigint), public.finish_session(uuid),
  public.submit_answer(uuid, bigint, jsonb)
  from public, anon;
grant execute on function public.get_game_status(), public.buy_streak_freeze(), public.refill_heart_with_gems(),
  public.start_heart_recovery(), public.start_session(bigint, bigint), public.finish_session(uuid),
  public.submit_answer(uuid, bigint, jsonb)
  to authenticated;
