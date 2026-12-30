-- =====================================================================
-- OuiOui · Iteración 10 · Objetivo con fecha, tiempo disponible y coach semanal
--   · profiles.goal_level (p. ej. DELF B1), profiles.goal_target_date (opcional), profiles.study_minutes_week
--   · El plan semanal (el de siempre: weekly_plans + _plan_progress) reparte los minutos disponibles con reglas
--     documentadas y deterministas (sin IA). Sin tiempo disponible definido, el plan funciona como en v9.
--   · get_weekly_coach: presentación del plan con datos reales de la semana pasada (una sola llamada para Inicio)
-- Idempotente. No borra datos.
-- =====================================================================
begin;

alter table public.profiles add column if not exists goal_level text check (goal_level in ('A2', 'B1', 'B2'));
alter table public.profiles add column if not exists goal_target_date date;
alter table public.profiles add column if not exists study_minutes_week int check (study_minutes_week between 30 and 2100);
alter table public.weekly_plans add column if not exists budget int;

/** Objetivo del alumno: tipo, nivel (opcional) y fecha (opcional, nunca obligatoria). */
create or replace function public.set_goal(p_goal text, p_level text default null, p_target_date date default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_goal is not null and p_goal not in ('travel', 'studies', 'work', 'delf', 'living', 'relationships', 'culture', 'other') then
    raise exception 'Objetivo no válido';
  end if;
  if p_level is not null and p_level not in ('A2', 'B1', 'B2') then raise exception 'Nivel no válido'; end if;
  if p_target_date is not null and (p_target_date < current_date or p_target_date > current_date + interval '5 years') then
    raise exception 'Fecha no válida';
  end if;
  update public.profiles set learning_goal = p_goal, goal_level = p_level, goal_target_date = p_target_date where id = v_user;
  return public.get_goal();
end; $$;

/** Tiempo de estudio: minutos por semana (null = sin definir). */
create or replace function public.set_study_time(p_minutes_week int)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_minutes_week is not null and p_minutes_week not between 30 and 2100 then raise exception 'Tiempo no válido'; end if;
  update public.profiles set study_minutes_week = p_minutes_week where id = v_user;
  return public.get_goal();
end; $$;

/** Objetivo y tiempo, con las semanas que quedan (solo planificación: sin mensajes de presión). */
create or replace function public.get_goal()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); p public.profiles;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into p from public.profiles where id = v_user;
  return json_build_object('goal', p.learning_goal, 'level', p.goal_level, 'target_date', p.goal_target_date,
    'weeks_left', case when p.goal_target_date is not null then greatest(0, ceil((p.goal_target_date - current_date) / 7.0))::int end,
    'minutes_week', p.study_minutes_week);
end; $$;

-- ------------------------------------------------------------------ plan con tiempo disponible
/**
 * Reparto de los minutos de la semana (reglas, no precisión falsa):
 *   cuotas base (%)        conceptos 30 · FSRS 20 · escucha 15 · Parler 15 · Écrire 15 · misión/escenario 5
 *   viaje/vivir/relaciones/cultura  25 · 20 · 20 · 20 · 10 · 5      estudios/trabajo  25 · 20 · 15 · 15 · 20 · 5
 *   DELF                            25 · 15 · 20 · 15 · 20 · 5
 *   competencia débil (puntuación fiable < 60): +5 a escucha, Parler o Écrire, restando de conceptos (mínimo 15)
 *   FSRS: como mucho lo que piden las tarjetas que vencen (segundos medianos por tarjeta); el resto va a conceptos
 *   sin errores activos practicables: los minutos de conceptos pasan a escucha, Parler y Écrire
 *   DELF con fecha a ≤ 12 semanas y ≥ 150 min: un examen blanco (45 min) que se resta de conceptos y misión
 * Minutos → objetivos: concepto 5 min por sesión (hasta 4 conceptos, por prioridad), escucha 5 por sesión,
 * Parler 4 por actividad, Écrire 15 por texto, misión 15; FSRS = minutos × 60 / s por tarjeta.
 */
create or replace function public._budget_items(p_user uuid, p_week_end timestamptz, p_budget int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p        public.profiles;
  sh       jsonb;
  c int; f int; l int; s int; w int; m int;
  v_due    int;
  v_card_s numeric;
  v_need   int;
  v_items  jsonb := '[]'::jsonb;
  v_conc   text[];
  v_pri    numeric[];
  v_sessions int; v_n int; i int;
  sk       record;
  v_delf   boolean;
begin
  select * into p from public.profiles where id = p_user;
  sh := case
    when p.learning_goal in ('travel', 'living', 'relationships', 'culture') then '[25, 20, 20, 20, 10, 5]'::jsonb
    when p.learning_goal in ('studies', 'work') then '[25, 20, 15, 15, 20, 5]'::jsonb
    when p.learning_goal = 'delf' then '[25, 15, 20, 15, 20, 5]'::jsonb
    else '[30, 20, 15, 15, 15, 5]'::jsonb end;
  c := (sh->>0)::int; f := (sh->>1)::int; l := (sh->>2)::int; s := (sh->>3)::int; w := (sh->>4)::int; m := (sh->>5)::int;
  for sk in select skill from public._skill_scores(p_user) where sufficient and score < 60 and skill in ('listening', 'speaking', 'writing') loop
    exit when c <= 15;
    c := c - 5;
    if sk.skill = 'listening' then l := l + 5; elsif sk.skill = 'speaking' then s := s + 5; else w := w + 5; end if;
  end loop;
  -- porcentajes → minutos
  c := round(p_budget * c / 100.0); f := round(p_budget * f / 100.0); l := round(p_budget * l / 100.0);
  s := round(p_budget * s / 100.0); w := round(p_budget * w / 100.0); m := round(p_budget * m / 100.0);

  -- FSRS: no más de lo que piden las tarjetas que vencen esta semana
  select coalesce(percentile_cont(0.5) within group (order by duration_ms) / 1000.0, 15) into v_card_s
  from (select duration_ms from public.card_review_logs where user_id = p_user and duration_ms between 1000 and 120000
        order by reviewed_at desc limit 200) d;
  select count(*) into v_due from public.user_card_state us
  where us.user_id = p_user and us.due < p_week_end
    and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where dc.card_id = us.card_id and d.owner_id = p_user);
  v_need := ceil(v_due * v_card_s / 60.0);
  if v_due > 0 and v_need < f then c := c + (f - v_need); f := v_need; end if;

  -- DELF cercano: un examen blanco
  v_delf := p.learning_goal = 'delf' and p.goal_target_date is not null and p.goal_target_date <= current_date + 84 and p_budget >= 150;
  if v_delf then c := greatest(c - 40, 0); m := greatest(m - 5, 0); end if;

  -- Conceptos con errores activos y ejercicios suficientes, por prioridad
  select array_agg(x.concept order by x.priority desc), array_agg(x.priority order by x.priority desc) into v_conc, v_pri
  from (select st.concept, st.priority from public._concept_state(p_user) st
        join public._practice_counts(p_user) pc on pc.concept = st.concept and pc.n >= 3
        where st.status not in ('mastered', 'clean') and st.active_errors >= 1 order by st.priority desc limit 4) x;
  if v_conc is null and c > 0 then
    l := l + c / 3; s := s + c / 3; w := w + (c - 2 * (c / 3)); c := 0;
  end if;
  if c > 0 then
    v_sessions := greatest(1, round(c / 5.0)::int);
    v_n := least(cardinality(v_conc), v_sessions);
    for i in 1 .. v_n loop
      v_items := v_items || jsonb_build_object('kind', 'concept', 'key', v_conc[i],
        'target', least(4, greatest(1, (v_sessions / v_n) + case when i <= v_sessions % v_n then 1 else 0 end)));
    end loop;
  end if;
  if v_due > 0 and f > 0 then
    v_items := v_items || jsonb_build_object('kind', 'vocabulary', 'target', least(v_due, greatest(1, floor(f * 60 / v_card_s)::int), 500));
  elsif f >= 5 then
    v_items := v_items || jsonb_build_object('kind', 'vocabulary', 'target', least(greatest(1, floor(f * 60 / v_card_s)::int), 200));
  end if;
  if l >= 4 then v_items := v_items || jsonb_build_object('kind', 'listening', 'target', greatest(1, round(l / 5.0)::int)); end if;
  if w < 8 then s := s + w; w := 0; end if;
  if s >= 4 then v_items := v_items || jsonb_build_object('kind', 'speaking', 'target', greatest(1, round(s / 4.0)::int)); end if;
  if w >= 8 then v_items := v_items || jsonb_build_object('kind', 'writing', 'target', greatest(1, round(w / 15.0)::int)); end if;
  if m >= 8 then v_items := v_items || jsonb_build_object('kind', 'mission', 'target', 1); end if;
  if v_delf then v_items := v_items || jsonb_build_object('kind', 'delf', 'target', 1, 'level', p.goal_level); end if;
  return v_items;
end; $$;
revoke all on function public._budget_items(uuid, timestamptz, int) from public, anon, authenticated;

/** Objetivos de la semana: con tiempo disponible, reparto por minutos; sin él, las reglas de v9. */
create or replace function public._build_week_items(p_user uuid, p_week_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_items  jsonb := '[]'::jsonb;
  v_goal   text := (select learning_goal from public.profiles where id = p_user);
  v_budget int := (select study_minutes_week from public.profiles where id = p_user);
  v_due    int;
  v_limit  int := (select daily_review_limit from public.profiles where id = p_user);
  v_sp     record; v_wr record; v_li record;
  r        record;
begin
  if v_budget is not null then return public._budget_items(p_user, p_week_end, v_budget); end if;
  for r in select st.concept, st.priority from public._concept_state(p_user) st
           join public._practice_counts(p_user) pc on pc.concept = st.concept and pc.n >= 3
           where st.status not in ('mastered', 'clean') and st.active_errors >= 1
           order by st.priority desc limit 2 loop
    v_items := v_items || jsonb_build_object('kind', 'concept', 'key', r.concept, 'target', case when r.priority >= 3 then 3 else 2 end);
  end loop;
  select count(*) into v_due from public.user_card_state us
  where us.user_id = p_user and us.due < p_week_end
    and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where dc.card_id = us.card_id and d.owner_id = p_user);
  if v_limit is not null then v_due := least(v_due, v_limit * 7); end if;
  if v_due > 0 then v_items := v_items || jsonb_build_object('kind', 'vocabulary', 'target', least(v_due, 500)); end if;
  select * into v_sp from public._skill_scores(p_user) where skill = 'speaking';
  select * into v_wr from public._skill_scores(p_user) where skill = 'writing';
  select * into v_li from public._skill_scores(p_user) where skill = 'listening';
  v_items := v_items || jsonb_build_object('kind', 'speaking',
    'target', case when v_goal in ('travel', 'living', 'relationships', 'work') or (v_sp.sufficient and v_sp.score < 60) then 3 else 2 end);
  v_items := v_items || jsonb_build_object('kind', 'writing',
    'target', case when v_goal in ('delf', 'studies', 'work') or (v_wr.sufficient and v_wr.score < 60) then 2 else 1 end);
  if not v_li.sufficient or v_li.score < 70 then
    v_items := v_items || jsonb_build_object('kind', 'listening', 'target', 2);
  end if;
  return v_items;
end; $$;
revoke all on function public._build_week_items(uuid, timestamptz) from public, anon, authenticated;

/** Progreso real de cada objetivo (v9 + misiones/escenarios terminados y exámenes DELF terminados). */
create or replace function public._plan_progress(p_user uuid, p_items jsonb, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out    jsonb := '[]'::jsonb;
  it       jsonb;
  v_done   int;
  v_state  record;
  v_lang   text := public._support_lang(p_user);
  v_card_s numeric;
  v_target int;
  v_min    numeric;
  v_label  text;
  v_mast   boolean;
begin
  select coalesce(percentile_cont(0.5) within group (order by duration_ms) / 1000.0, 15) into v_card_s
  from (select duration_ms from public.card_review_logs where user_id = p_user and duration_ms between 1000 and 120000
        order by reviewed_at desc limit 200) d;
  for it in select * from jsonb_array_elements(p_items) loop
    v_target := (it->>'target')::int;
    v_label := null;
    v_mast := false;
    case it->>'kind'
      when 'concept' then
        select count(*) into v_done from public.practice_sessions ps
        where ps.user_id = p_user and ps.finished_at >= p_from and ps.finished_at < p_to
          and (ps.focus = it->>'key'
               or ps.grammar_topic_id = (select t.id from public.grammar_topics t join public.learning_concepts c on c.topic_slug = t.slug where c.key = it->>'key')
               or (ps.focus like 'corrective:%' and exists (select 1 from public.exercises e where e.id = any (ps.exercise_ids)
                                                            and coalesce(e.concept, public._exercise_concept(e)) = it->>'key')));
        select * into v_state from public._concept_state(p_user, it->>'key');
        v_mast := coalesce(v_state.status = 'mastered', false);
        select public._tr(c.i18n, 'label', c.label, v_lang) into v_label from public.learning_concepts c where c.key = it->>'key';
        v_min := 5 * greatest(v_target - v_done, 0);
      when 'vocabulary' then
        select count(*) into v_done from public.card_review_logs l where l.user_id = p_user and l.reviewed_at >= p_from and l.reviewed_at < p_to;
        v_min := ceil(greatest(v_target - v_done, 0) * v_card_s / 60);
      when 'speaking' then
        select count(*) into v_done from public.speaking_attempts a join public.speaking_prompts p on p.id = a.prompt_id
        where a.user_id = p_user and a.created_at >= p_from and a.created_at < p_to and p.kind not in ('repeat', 'shadowing')
          and (coalesce(btrim(a.transcript), '') <> '' or a.self_rating is not null);
        v_min := 4 * greatest(v_target - v_done, 0);
      when 'writing' then
        select count(*) into v_done from public.writing_submissions s join public.writing_evaluations ev on ev.submission_id = s.id
        where s.user_id = p_user and s.created_at >= p_from and s.created_at < p_to;
        v_min := 15 * greatest(v_target - v_done, 0);
      when 'listening' then
        select count(*) into v_done from public.practice_sessions ps
        where ps.user_id = p_user and ps.finished_at >= p_from and ps.finished_at < p_to
          and (select count(*) from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
               where a.session_id = ps.id and e.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION', 'LISTEN_TRANSCRIBE')) >= 3;
        v_min := 5 * greatest(v_target - v_done, 0);
      when 'mission' then
        select count(*) into v_done from public.mission_progress mp
        where mp.user_id = p_user and mp.completed_at >= p_from and mp.completed_at < p_to;
        v_min := 15 * greatest(v_target - v_done, 0);
      when 'delf' then
        select count(*) into v_done from public.delf_attempts da
        where da.user_id = p_user and da.status = 'finished' and da.finished_at >= p_from and da.finished_at < p_to;
        v_min := 45 * greatest(v_target - v_done, 0);
      else v_done := 0; v_min := 0;
    end case;
    v_out := v_out || (it || jsonb_build_object(
      'label', v_label,
      'done', least(v_done, v_target), 'done_raw', v_done,
      'status', case when v_done >= v_target or v_mast then 'completed'
                     when v_done > 0 then 'in_progress' else 'pending' end,
      'mastered', v_mast,
      'minutes', case when v_done >= v_target then 0 else v_min end,
      -- minutos previstos al empezar la semana (para «≈ X min» del coach)
      'planned_minutes', case it->>'kind' when 'concept' then 5 * v_target when 'vocabulary' then ceil(v_target * v_card_s / 60)
                         when 'speaking' then 4 * v_target when 'writing' then 15 * v_target when 'listening' then 5 * v_target
                         when 'mission' then 15 * v_target when 'delf' then 45 * v_target else 0 end));
  end loop;
  return v_out;
end; $$;
revoke all on function public._plan_progress(uuid, jsonb, timestamptz, timestamptz) from public, anon, authenticated;

/**
 * Plan de la semana (como en v9) + presupuesto. Si el alumno cambia su tiempo disponible y el plan aún no tiene
 * ningún avance, se rehace con el nuevo presupuesto; si ya hay avance, se mantiene (la semana es coherente).
 */
create or replace function public.get_weekly_plan(p_offset int default 0)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_tz     text;
  v_start  date;
  v_from   timestamptz;
  v_to     timestamptz;
  v_items  jsonb;
  v_prog   jsonb;
  v_budget int;
  v_stored int;
  r        record;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_offset not in (0, 1) then raise exception 'Semana no válida'; end if;
  v_tz := public._user_tz(v_user);
  v_start := (date_trunc('week', now() at time zone v_tz))::date - 7 * p_offset;
  v_from := v_start::timestamp at time zone v_tz;
  v_to := (v_start + 7)::timestamp at time zone v_tz;
  v_budget := (select study_minutes_week from public.profiles where id = v_user);

  select items, budget into v_items, v_stored from public.weekly_plans where user_id = v_user and week_start = v_start;
  if v_items is null then
    if p_offset = 1 then return json_build_object('week_start', v_start, 'items', '[]'::json, 'exists', false); end if;
    v_items := public._build_week_items(v_user, v_to);
    insert into public.weekly_plans (user_id, week_start, items, budget) values (v_user, v_start, v_items, v_budget)
    on conflict (user_id, week_start) do nothing;
    select items into v_items from public.weekly_plans where user_id = v_user and week_start = v_start;
  elsif p_offset = 0 and v_budget is distinct from v_stored then
    v_prog := public._plan_progress(v_user, v_items, v_from, v_to);
    if not exists (select 1 from jsonb_array_elements(v_prog) x where x->>'status' <> 'pending') then
      v_items := public._build_week_items(v_user, v_to);
      update public.weekly_plans set items = v_items, budget = v_budget, updated_at = now() where user_id = v_user and week_start = v_start;
    end if;
  end if;

  v_prog := public._plan_progress(v_user, v_items, v_from, v_to);
  if p_offset = 0
     and (select count(*) from jsonb_array_elements(v_prog) x where x->>'kind' = 'concept') < 4
     and exists (select 1 from jsonb_array_elements(v_prog) x where x->>'kind' = 'concept' and x->>'status' = 'completed')
     and not exists (select 1 from jsonb_array_elements(v_prog) x where x->>'kind' = 'concept' and x->>'status' <> 'completed') then
    select st.concept, st.priority into r from public._concept_state(v_user) st
    join public._practice_counts(v_user) pc on pc.concept = st.concept and pc.n >= 3
    where st.status not in ('mastered', 'clean') and st.active_errors >= 1
      and not exists (select 1 from jsonb_array_elements(v_items) x where x->>'key' = st.concept)
    order by st.priority desc limit 1;
    if r.concept is not null then
      v_items := v_items || jsonb_build_array(jsonb_build_object('kind', 'concept', 'key', r.concept, 'target', 2, 'added', true));
      update public.weekly_plans set items = v_items, updated_at = now() where user_id = v_user and week_start = v_start;
      v_prog := public._plan_progress(v_user, v_items, v_from, v_to);
    end if;
  end if;

  return json_build_object(
    'week_start', v_start, 'week_end', v_start + 6, 'exists', true,
    'budget', (select budget from public.weekly_plans where user_id = v_user and week_start = v_start),
    'items', v_prog,
    'total', jsonb_array_length(v_prog),
    'completed', (select count(*) from jsonb_array_elements(v_prog) x where x->>'status' = 'completed'),
    'minutes_left', (select coalesce(sum((x->>'minutes')::numeric), 0) from jsonb_array_elements(v_prog) x),
    'planned_minutes', (select coalesce(sum((x->>'planned_minutes')::numeric), 0) from jsonb_array_elements(v_prog) x),
    -- minutos por categoría (para «Cette semaine: 90 min disponibles · Grammaire 25 min…»)
    'by_kind', (select coalesce(jsonb_object_agg(k, mins), '{}'::jsonb) from (
       select x->>'kind' as k, sum((x->>'planned_minutes')::numeric) as mins from jsonb_array_elements(v_prog) x group by 1) y));
end; $$;
revoke all on function public.get_weekly_plan(int) from public, anon;
grant execute on function public.get_weekly_plan(int) to authenticated;

-- ------------------------------------------------------------------ coach semanal
/**
 * Coach semanal (Inicio): saludo, la semana pasada (competencias que subieron o bajaron ≥ 3 puntos con datos
 * fiables, de get_weekly_report), las dificultades actuales (conceptos con más prioridad) y el plan de esta semana.
 * Sin datos suficientes, las listas quedan vacías: no se inventa ninguna mejora.
 */
create or replace function public.get_weekly_coach()
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_plan json; v_last json; v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_lang := public._support_lang(v_user);
  v_plan := public.get_weekly_plan(0);
  v_last := public.get_weekly_report(1);
  return json_build_object(
    'username', (select username from public.profiles where id = v_user),
    'goal', public.get_goal(),
    'last_week', json_build_object('improved', v_last->'improved', 'declined', v_last->'declined',
                                   'days_studied', v_last->'days_studied', 'minutes', v_last->'minutes'),
    'difficulties', coalesce((select json_agg(json_build_object('concept', x.concept, 'label', x.label) order by x.priority desc) from (
        select st.concept, st.priority, public._tr(c.i18n, 'label', c.label, v_lang) as label
        from public._concept_state(v_user) st join public.learning_concepts c on c.key = st.concept
        where st.status not in ('mastered', 'clean') and st.active_errors >= 1 and c.category <> 'vocabulary'
        order by st.priority desc limit 3) x), '[]'::json),
    'plan', v_plan);
end; $$;

revoke all on function public.set_goal(text, text, date), public.set_study_time(int), public.get_goal(), public.get_weekly_coach() from public, anon;
grant execute on function public.set_goal(text, text, date), public.set_study_time(int), public.get_goal(), public.get_weekly_coach() to authenticated;

commit;
