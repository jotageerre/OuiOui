-- =====================================================================
-- OuiOui · Iteración 9 · cierre de sesión con replays
-- Los replays (20261010100000_learning_loop_v9.sql) se añaden al final de exercise_ids. Son OPCIONALES:
-- una app que no los conoce (versión anterior) o un alumno que termina antes no debe quedarse sin poder
-- cerrar la sesión. Al terminar se quitan los replays SIN responder del final de la lista; los respondidos
-- cuentan como cualquier ejercicio. El resto de finish_session es idéntico a 20261004110000_gamification.sql.
-- =====================================================================
begin;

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
  v_base    int;
  v_keep    bigint[];
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user for update;
  if not found then raise exception 'Sesión no encontrada'; end if;

  -- Replays sin responder: fuera (solo los del final, nunca los ejercicios originales)
  if v_session.finished_at is null and v_session.replay_count > 0 then
    v_base := cardinality(v_session.exercise_ids) - v_session.replay_count;
    v_keep := v_session.exercise_ids[1:v_base] || coalesce(array(
      select x from unnest(v_session.exercise_ids[v_base + 1:]) with ordinality u(x, o)
      where exists (select 1 from public.exercise_attempts ea where ea.session_id = p_session_id and ea.exercise_id = u.x)
      order by o), '{}');
    if cardinality(v_keep) < cardinality(v_session.exercise_ids) then
      update public.practice_sessions
      set exercise_ids = v_keep, replay_count = cardinality(v_keep) - v_base
      where id = p_session_id;
    end if;
  end if;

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
revoke all on function public.finish_session(uuid) from public, anon;
grant execute on function public.finish_session(uuid) to authenticated;

commit;
