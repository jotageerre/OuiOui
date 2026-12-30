-- =====================================================================
-- OuiOui v4 · Ligas semanales
--
-- Ligas (de menor a mayor): Bronze · Argent · Or · Saphir · Rubis · Diamant.
-- Cada semana (lunes 00:00 UTC → lunes siguiente) el alumno entra en un grupo
-- de su liga al ganar su primera XP. Los grupos se llenan hasta 30 personas
-- antes de abrir otro (objetivo 20–30; con pocos usuarios un grupo puede ser menor).
-- La XP semanal se calcula de point_events (la misma XP de toda la app).
-- Al cerrar la semana (pg_cron los lunes y, como respaldo, de forma perezosa
-- en la primera consulta de la semana siguiente), el servidor ordena cada grupo,
-- asciende a los primeros, desciende a los últimos y reparte gemas al podio.
-- Privacidad: solo se muestran nombre de usuario, inicial (avatar) y XP. Nunca el email ni el id.
-- Idempotente y sin borrar datos.
-- =====================================================================

create table if not exists public.league_tiers (
  id    int primary key,
  slug  text not null unique,
  name  text not null
);
insert into public.league_tiers (id, slug, name) values
  (1, 'bronze', 'Bronze'), (2, 'argent', 'Argent'), (3, 'or', 'Or'),
  (4, 'saphir', 'Saphir'), (5, 'rubis', 'Rubis'), (6, 'diamant', 'Diamant')
on conflict (id) do update set slug = excluded.slug, name = excluded.name;

insert into public.game_config (key, value) values
  ('league_group_size', '30'),
  ('league_promote_pct', '20'),     -- % del grupo que asciende (mín. 1 si hay ≥ 3 personas)
  ('league_relegate_pct', '20'),
  ('league_podium_gems', '[20, 10, 5]')
on conflict (key) do nothing;

create table if not exists public.user_league (
  user_id   uuid primary key references public.profiles(id) on delete cascade,
  tier      int not null default 1 references public.league_tiers(id),
  best_tier int not null default 1 references public.league_tiers(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.league_weeks (
  week_start date primary key,           -- lunes (UTC)
  closed_at  timestamptz
);

create table if not exists public.league_groups (
  id         bigint generated always as identity primary key,
  week_start date not null references public.league_weeks(week_start) on delete cascade,
  tier       int  not null references public.league_tiers(id),
  created_at timestamptz not null default now()
);
create index if not exists league_groups_week on public.league_groups (week_start, tier);

create table if not exists public.league_members (
  group_id   bigint not null references public.league_groups(id) on delete cascade,
  user_id    uuid   not null references public.profiles(id) on delete cascade,
  week_start date   not null,
  joined_at  timestamptz not null default now(),
  final_xp   int,
  final_rank int,
  outcome    text check (outcome in ('promoted', 'relegated', 'stayed')),
  primary key (group_id, user_id),
  unique (user_id, week_start)
);
create index if not exists league_members_user on public.league_members (user_id, week_start desc);

alter table public.league_tiers   enable row level security;
alter table public.user_league    enable row level security;
alter table public.league_weeks   enable row level security;
alter table public.league_groups  enable row level security;
alter table public.league_members enable row level security;
drop policy if exists "legible" on public.league_tiers;
drop policy if exists "solo el dueño" on public.user_league;
create policy "legible" on public.league_tiers for select to authenticated using (true);
create policy "solo el dueño" on public.user_league for select to authenticated using ((select auth.uid()) = user_id);
-- league_weeks / league_groups / league_members: sin políticas → solo vía RPC (no se exponen otros usuarios)
revoke all on public.league_tiers, public.user_league, public.league_weeks, public.league_groups, public.league_members
  from anon, authenticated;
grant select on public.league_tiers, public.user_league to authenticated;

-- ---------------------------------------------------------------------
create or replace function public._league_week(p_at timestamptz default now())
returns date language sql immutable set search_path = '' as $$
  select (date_trunc('week', p_at at time zone 'UTC'))::date;
$$;

/** XP de un usuario en una semana de liga. */
create or replace function public._week_xp(p_user uuid, p_week date)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(points), 0)::int from public.point_events
  where user_id = p_user
    and created_at >= (p_week::timestamp at time zone 'UTC')
    and created_at <  ((p_week + 7)::timestamp at time zone 'UTC');
$$;

/** Entra en un grupo de su liga para la semana actual (si ha ganado XP esta semana). */
create or replace function public._join_league(p_user uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_week  date := public._league_week();
  v_tier  int;
  v_group bigint;
  v_size  int := public._cfg_int('league_group_size', 30);
begin
  select group_id into v_group from public.league_members where user_id = p_user and week_start = v_week;
  if v_group is not null then return v_group; end if;
  if public._week_xp(p_user, v_week) <= 0 then return null; end if;

  insert into public.user_league (user_id) values (p_user) on conflict do nothing;
  select tier into v_tier from public.user_league where user_id = p_user;
  insert into public.league_weeks (week_start) values (v_week) on conflict do nothing;

  -- Grupo con hueco (el más lleno primero, para formar grupos de 20–30); si no, uno nuevo
  perform pg_advisory_xact_lock(hashtext('league:' || v_week || ':' || v_tier));
  select g.id into v_group from public.league_groups g
  where g.week_start = v_week and g.tier = v_tier
    and (select count(*) from public.league_members m where m.group_id = g.id) < v_size
  order by (select count(*) from public.league_members m where m.group_id = g.id) desc, g.id
  limit 1;
  if v_group is null then
    insert into public.league_groups (week_start, tier) values (v_week, v_tier) returning id into v_group;
  end if;
  insert into public.league_members (group_id, user_id, week_start) values (v_group, p_user, v_week)
  on conflict do nothing;
  return v_group;
end; $$;

/** Clasificación de un grupo (XP de la semana; empate: quien entró antes). */
create or replace function public._league_standings(p_group bigint)
returns table (user_id uuid, xp int, rank int)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(m.final_xp, public._week_xp(m.user_id, m.week_start)) as xp,
         (row_number() over (order by coalesce(m.final_xp, public._week_xp(m.user_id, m.week_start)) desc, m.joined_at))::int
  from public.league_members m where m.group_id = p_group;
$$;

create or replace function public._league_zone_sizes(p_members int, p_tier int, out promote int, out relegate int)
language plpgsql stable set search_path = '' as $$
begin
  promote := case when p_tier >= 6 or p_members < 3 then 0
                  else greatest(1, floor(p_members * public._cfg_int('league_promote_pct', 20) / 100.0)::int) end;
  relegate := case when p_tier <= 1 or p_members < 5 then 0
                   else greatest(1, floor(p_members * public._cfg_int('league_relegate_pct', 20) / 100.0)::int) end;
end; $$;

/** Cierra una semana: ascensos, descensos y gemas del podio. Idempotente. */
create or replace function public.close_league_week(p_week date)
returns int language plpgsql security definer set search_path = '' as $$
declare
  g       record;
  s       record;
  v_n     int;
  v_zone  record;
  v_out   text;
  v_gems  jsonb := coalesce((select value from public.game_config where key = 'league_podium_gems'), '[]');
  v_count int := 0;
begin
  if p_week >= public._league_week() then return 0; end if;    -- solo semanas terminadas
  update public.league_weeks set closed_at = now() where week_start = p_week and closed_at is null;
  if not found then return 0; end if;                           -- ya cerrada (o sin grupos)

  for g in select * from public.league_groups where week_start = p_week loop
    select count(*) into v_n from public.league_members where group_id = g.id;
    select * into v_zone from public._league_zone_sizes(v_n, g.tier);
    for s in select * from public._league_standings(g.id) loop
      v_out := case when s.rank <= v_zone.promote and s.xp > 0 then 'promoted'
                    when s.rank > v_n - v_zone.relegate then 'relegated'
                    else 'stayed' end;
      update public.league_members set final_xp = s.xp, final_rank = s.rank, outcome = v_out
      where group_id = g.id and user_id = s.user_id;
      insert into public.user_league (user_id, tier) values (s.user_id, g.tier) on conflict (user_id) do nothing;
      update public.user_league
      set tier = least(greatest(g.tier + case v_out when 'promoted' then 1 when 'relegated' then -1 else 0 end, 1), 6),
          best_tier = greatest(best_tier, least(g.tier + case v_out when 'promoted' then 1 else 0 end, 6)),
          updated_at = now()
      where user_id = s.user_id;
      if s.rank <= jsonb_array_length(v_gems) and s.xp > 0 then
        perform public._award_gems(s.user_id, (v_gems->>(s.rank - 1))::int, 'league_reward', p_week::text);
      end if;
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end; $$;

/** Cierra todas las semanas pasadas pendientes (respaldo del cron). */
create or replace function public._close_due_league_weeks()
returns void language plpgsql security definer set search_path = '' as $$
declare w date;
begin
  for w in select week_start from public.league_weeks where closed_at is null and week_start < public._league_week() order by 1 loop
    perform public.close_league_week(w);
  end loop;
end; $$;

/** Liga del usuario: grupo, clasificación y resultado de la semana anterior. */
create or replace function public.get_league()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_week  date := public._league_week();
  v_group bigint;
  v_tier  int;
  v_n     int := 0;
  v_promote  int := 0;
  v_relegate int := 0;
  v_last  public.league_members;
  v_last_tier int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._close_due_league_weeks();
  v_group := public._join_league(v_user);
  insert into public.user_league (user_id) values (v_user) on conflict do nothing;
  select tier into v_tier from public.user_league where user_id = v_user;

  select * into v_last from public.league_members
  where user_id = v_user and week_start < v_week and outcome is not null order by week_start desc limit 1;
  if v_last.group_id is not null then select tier into v_last_tier from public.league_groups where id = v_last.group_id; end if;

  if v_group is not null then
    select count(*) into v_n from public.league_members where group_id = v_group;
    select tier into v_tier from public.league_groups where id = v_group;
    select z.promote, z.relegate into v_promote, v_relegate from public._league_zone_sizes(v_n, v_tier) z;
  end if;

  return json_build_object(
    'week_start', v_week,
    'ends_at', ((v_week + 7)::timestamp at time zone 'UTC'),
    'tier', (select json_build_object('id', id, 'slug', slug, 'name', name) from public.league_tiers where id = v_tier),
    'tiers', (select json_agg(json_build_object('id', id, 'slug', slug, 'name', name) order by id) from public.league_tiers),
    'joined', v_group is not null,
    'my_xp', public._week_xp(v_user, v_week),
    'promote', v_promote,
    'relegate', v_relegate,
    'members', case when v_group is null then '[]'::json else (
      select json_agg(json_build_object(
               'rank', st.rank,
               'username', coalesce(nullif(p.username, ''), 'Alumno'),
               'initial', upper(left(coalesce(nullif(p.username, ''), 'A'), 1)),
               'color', (abs(hashtext(st.user_id::text)) % 6),   -- color del avatar, estable y sin revelar el id
               'xp', st.xp,
               'is_me', st.user_id = v_user,
               'zone', case when st.rank <= v_promote and st.xp > 0 then 'promote'
                            when st.rank > v_n - v_relegate then 'relegate' end)
             order by st.rank)
      from public._league_standings(v_group) st join public.profiles p on p.id = st.user_id) end,
    'last_result', case when v_last.group_id is null then null else json_build_object(
      'week_start', v_last.week_start, 'rank', v_last.final_rank, 'xp', v_last.final_xp, 'outcome', v_last.outcome,
      'tier_name', (select name from public.league_tiers where id = v_last_tier)) end);
end; $$;

revoke all on function public._league_week(timestamptz), public._week_xp(uuid, date), public._join_league(uuid),
  public._league_standings(bigint), public._league_zone_sizes(int, int), public.close_league_week(date),
  public._close_due_league_weeks()
  from public, anon, authenticated;
revoke all on function public.get_league() from public, anon;
grant execute on function public.get_league() to authenticated;

-- Al ganar XP, se entra en la liga de la semana (además de al abrir la pantalla)
create or replace function public._league_on_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.points > 0 then
    begin
      perform public._join_league(new.user_id);
    exception when others then
      null; -- la liga nunca debe impedir guardar la XP
    end;
  end if;
  return new;
end; $$;
revoke all on function public._league_on_points() from public, anon, authenticated;
drop trigger if exists point_events_league on public.point_events;
create trigger point_events_league after insert or update of points on public.point_events
  for each row execute function public._league_on_points();

-- Cierre semanal con pg_cron (lunes 00:10 UTC). Si pg_cron no está disponible,
-- el cierre perezoso de get_league() hace el mismo trabajo.
do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ouioui-close-league-week';
    perform cron.schedule('ouioui-close-league-week', '10 0 * * 1',
      'select public.close_league_week(public._league_week(now() - interval ''1 day''))');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: se usa el cierre perezoso (%).', sqlerrm;
end $$;
