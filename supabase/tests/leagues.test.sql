-- =====================================================================
-- OuiOui · Test de ligas semanales (transacción con ROLLBACK: no deja datos)
--   supabase db query --linked -f supabase/tests/leagues.test.sql
-- =====================================================================
begin;

-- 10 alumnos ficticios en Argent (tier 2) la semana pasada
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select ('00000000-0000-4000-9000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'authenticated', 'authenticated',
       'league-' || i || '@ouioui.invalid', json_build_object('username', 'Liga' || i)::jsonb, now(), now()
from generate_series(1, 10) i;

do $$
declare
  -- Semana sintética muy antigua: el cron real ya cierra la semana pasada, el test no debe depender del calendario
  v_week  date := public._league_week(now() - interval '5 years');
  v_group bigint;
  i       int;
  v_res   json;
  v_promoted int;
  v_relegated int;
  v_gems  int;
begin
  insert into public.league_weeks (week_start) values (v_week) on conflict do nothing;
  insert into public.league_groups (week_start, tier) values (v_week, 2) returning id into v_group;
  for i in 1 .. 10 loop
    insert into public.user_league (user_id, tier) values (('00000000-0000-4000-9000-0000000000' || lpad(i::text, 2, '0'))::uuid, 2)
    on conflict (user_id) do update set tier = 2;
    insert into public.league_members (group_id, user_id, week_start, joined_at)
    values (v_group, ('00000000-0000-4000-9000-0000000000' || lpad(i::text, 2, '0'))::uuid, v_week, now() - make_interval(mins => i));
    -- XP de la semana pasada: el alumno i gana i*10 (el 10 es el primero)
    insert into public.point_events (user_id, lesson_id, source, points, created_at)
    values (('00000000-0000-4000-9000-0000000000' || lpad(i::text, 2, '0'))::uuid, null, 'node', i * 10,
            (v_week::timestamp at time zone 'UTC') + interval '2 days');
  end loop;

  assert public.close_league_week(v_week) = 10, 'se clasifican los 10';
  assert public.close_league_week(v_week) = 0, 'cerrar dos veces no repite nada (idempotente)';
  assert public.close_league_week(public._league_week()) = 0, 'la semana en curso no se puede cerrar';

  select count(*) filter (where outcome = 'promoted'), count(*) filter (where outcome = 'relegated')
  into v_promoted, v_relegated from public.league_members where group_id = v_group;
  assert v_promoted = 2 and v_relegated = 2, format('20 %% asciende y 20 %% desciende (%s/%s)', v_promoted, v_relegated);

  assert (select tier from public.user_league where user_id = '00000000-0000-4000-9000-000000000010') = 3, 'el primero sube a Or';
  assert (select tier from public.user_league where user_id = '00000000-0000-4000-9000-000000000001') = 1, 'el último baja a Bronze';
  assert (select tier from public.user_league where user_id = '00000000-0000-4000-9000-000000000005') = 2, 'el del medio se queda';
  assert (select final_rank from public.league_members where user_id = '00000000-0000-4000-9000-000000000010' and week_start = v_week) = 1, 'ranking por XP';

  select gems into v_gems from public.user_game_state where user_id = '00000000-0000-4000-9000-000000000010';
  assert v_gems = 20, format('podio: 20 gemas al primero (tiene %s)', v_gems);
  assert (select gems from public.user_game_state where user_id = '00000000-0000-4000-9000-000000000008') = 5, 'podio: 5 al tercero';
end $$;

-- Como alumno: la liga solo muestra nombre, inicial, color y XP (nunca email ni id)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-9000-000000000010","role":"authenticated"}';
do $$
declare
  v json;
  m json;
begin
  -- XP esta semana → entra en el grupo de su nueva liga (Or)
  perform public.get_game_status();
  v := public.get_league();
  assert (v->>'joined')::boolean = false, 'sin XP esta semana todavía no está en un grupo';
  assert v->'last_result'->>'outcome' = 'promoted', 've su resultado de la semana pasada';
  assert v->'tier'->>'name' = 'Or', 'su liga ahora es Or';
end $$;
reset role;
insert into public.point_events (user_id, lesson_id, source, points) values ('00000000-0000-4000-9000-000000000010', null, 'node', 15);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-9000-000000000010","role":"authenticated"}';
do $$
declare
  v json;
  m json;
  k text;
begin
  v := public.get_league();
  assert (v->>'joined')::boolean, 'al ganar XP entra en un grupo';
  assert (v->>'my_xp')::int = 15, 'XP semanal';
  for m in select * from json_array_elements(v->'members') loop
    for k in select json_object_keys(m) loop
      assert k in ('rank', 'username', 'initial', 'color', 'xp', 'is_me', 'zone'), 'campo no permitido en la liga: ' || k;
    end loop;
  end loop;
  assert v::text not like '%@ouioui.invalid%', 'nunca aparece un email';
  assert v::text not like '%00000000-0000-4000-9000%', 'nunca aparece un id de usuario';

  -- Prohibido desde la app
  begin
    perform public.close_league_week(public._league_week(now() - interval '7 days'));
    assert false, 'un alumno no puede cerrar semanas';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.user_league set tier = 6 where user_id = '00000000-0000-4000-9000-000000000010';
    assert false, 'un alumno no puede cambiar su liga';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.league_members limit 1;
    assert false, 'la tabla de miembros no es legible directamente';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'LEAGUE TESTS PASSED' as result;
rollback;
