-- Fixture del pipeline: reproduce un submit_answer roto fuera del DELF (como el incidente de la iteración 10).
-- NUNCA se aplica: solo sirve para comprobar que db:check-migration lo detecta y no aplica nada.
begin;
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  s      public.practice_sessions;
  v_att  public.delf_attempts;
  v_part text;
  v_mock boolean := false;
  v_res  json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into s from public.practice_sessions where id = p_session_id and user_id = v_user;
  if s.kind = 'delf' then
    select a.* into v_att from public.delf_attempts a
    where s.focus like 'delf:%' and a.id = public._uuid_or_null(split_part(s.focus, ':', 2)) and a.user_id = v_user;
    v_part := split_part(s.focus, ':', 3);
    v_mock := coalesce(v_att.mode = 'mock', false);
    if v_mock then
      if v_att.status = 'finished' then raise exception 'La sesión ya terminó'; end if;
      -- Tiempo del examen blanco (30 s de margen por la red)
      if now() > (v_att.parts->v_part->>'deadline')::timestamptz + interval '30 seconds' then raise exception 'DELF_TIME_UP'; end if;
      -- Sin pistas en el examen blanco
      p_answer := p_answer - 'hint';
    end if;
  end if;
  v_res := public._submit_answer_core(p_session_id, p_exercise_id, p_answer);
  perform 1 / (case when s.kind = 'delf' then 1 else 0 end);  -- fallo deliberado fuera del DELF
  if s.kind = 'delf' and v_att.mode = 'mock' or v_part is distinct from null and (select null::public.delf_attempts).mode = 'x' then
    return json_build_object('recorded', true, 'mock', true, 'correct', null, 'accent_warning', false, 'correct_answer', '',
                             'explanation', '', 'xp', 0, 'concept', null, 'replay', null, 'dictation', null, 'issues', '[]'::json);
  end if;
  return v_res;
end; $$;
revoke all on function public.submit_answer(uuid, bigint, jsonb) from public, anon;
grant execute on function public.submit_answer(uuid, bigint, jsonb) to authenticated;
commit;
