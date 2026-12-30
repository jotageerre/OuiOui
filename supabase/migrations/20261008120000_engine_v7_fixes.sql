-- =====================================================================
-- OuiOui v7 · Ajustes tras aplicar 20261008100000_content_engine_v7.sql
--   1. Los logros que concede una misión al terminar quedan en su resultado
--      (mission_progress.results.new_achievements) para que la app los muestre con el modal de siempre.
--   2. _complete_daily_challenge recibe el id de la grabación como uuid (speaking_attempts.id es uuid).
-- Idempotente; no toca datos.
-- =====================================================================
begin;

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
  v_focus  jsonb;
  v_struct jsonb;
  v_xp     int := 0;
  v_badges json;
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

  -- Evidencias de las actividades de la misión (incluidas las de estructuras: ref «id#clave»)
  create temporary table if not exists _mission_ev (skill text, outcome real, weight real, concept text, structures text[]) on commit drop;
  truncate _mission_ev;
  with refs as (
    select (m.steps->(k::int))->>'type' as type, v->>'ref' as ref
    from jsonb_each(res) as e(k, v) where v->>'status' = 'done'
  )
  insert into _mission_ev
  select le.skill, le.outcome, le.weight, le.concept, le.structures from public.learning_evidence le
  where le.user_id = p_user and (
       (le.ref_table = 'exercise_attempts' and le.ref_id in (
          select a.id::text from public.exercise_attempts a join refs r on r.type = 'exercises' and a.session_id::text = r.ref))
    or (le.ref_table = 'speaking_attempts' and split_part(le.ref_id, '#', 1) in (select ref from refs where type = 'speaking'))
    or (le.ref_table = 'writing_evaluations' and split_part(le.ref_id, '#', 1) in (select ref from refs where type = 'writing'))
    or (le.ref_table = 'conversations' and le.ref_id in (select ref from refs where type = 'conversation')));

  select coalesce(jsonb_object_agg(skill, score), '{}'::jsonb) into v_skills
  from (select skill, round(100 * sum(outcome * weight) / sum(weight))::int as score from _mission_ev
        group by skill having count(*) >= 2 or sum(weight) >= 2) x;

  if m.focus_family is not null then
    select case when count(*) >= 3 then jsonb_build_object('family', m.focus_family,
             'label', (select public._tr(c.i18n, 'label', c.label, v_lang) from public.learning_concepts c
                       where c.family = m.focus_family and c.category = 'speaking' order by c.key limit 1),
             'score', round(100 * sum(e.outcome * e.weight) / sum(e.weight))::int, 'evidence', count(*)) end
    into v_focus
    from _mission_ev e join public.learning_concepts c on c.key = e.concept where c.family = m.focus_family;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'label', public._tr(s.i18n, 'label', s.label, v_lang)) order by s.level, s.position), '[]'::jsonb)
  into v_struct
  from public.learning_structures s
  where s.kind = 'structure' and s.key in (select unnest(structures) from _mission_ev);

  -- «À revoir»: conceptos fallados en la misión
  with refs as (
    select (m.steps->(k::int))->>'type' as type, v->>'ref' as ref
    from jsonb_each(res) as e(k, v) where v->>'status' = 'done'
  ), c as (
    select concept from _mission_ev where outcome < 0.5 and concept is not null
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
      results = jsonb_build_object('skills', v_skills, 'to_review', v_review, 'xp', v_xp, 'focus', v_focus, 'structures', v_struct)
  where user_id = p_user and mission_id = p_mission;
  perform public._settle_game(p_user);
  -- Logros nuevos: se guardan en el resultado para que la app los muestre al volver a la misión
  v_badges := public._grant_new_achievements(p_user);
  if json_array_length(v_badges) > 0 then
    update public.mission_progress set results = results || jsonb_build_object('new_achievements', v_badges::jsonb)
    where user_id = p_user and mission_id = p_mission;
  end if;
end; $$;
revoke all on function public._sync_mission(uuid, bigint) from public, anon, authenticated;

-- ------------------------------------------------------------------ Défi du jour: id de grabación uuid
drop function if exists public._complete_daily_challenge(uuid, bigint);
/**
 * Lo llama evaluate-speaking tras guardar una grabación: si es el reto de hoy y hay una respuesta
 * transcrita, da su XP (una vez al día) y actualiza racha y objetivo. Devuelve el XP ganado.
 */
create or replace function public._complete_daily_challenge(p_user uuid, p_attempt_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  a    public.speaking_attempts;
  c    public.speaking_prompts := public._daily_challenge(p_user);
  v_xp int;
begin
  select * into a from public.speaking_attempts where id = p_attempt_id and user_id = p_user;
  if a.id is null or c.id is null or a.prompt_id <> c.id or coalesce(btrim(a.transcript), '') = '' then return 0; end if;
  v_xp := public._add_daily_xp(p_user, 'challenge', public._cfg_int('challenge_xp', 15), public._cfg_int('challenge_xp', 15));
  perform public._settle_game(p_user);
  return v_xp;
end; $$;
revoke all on function public._complete_daily_challenge(uuid, uuid) from public, anon, authenticated;
grant execute on function public._complete_daily_challenge(uuid, uuid) to service_role;

commit;
