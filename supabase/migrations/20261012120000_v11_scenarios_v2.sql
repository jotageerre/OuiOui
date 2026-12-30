-- =====================================================================
-- OuiOui · Iteración 11 · Scénarios V2
-- Sobre el escenario V1 (20261011120000_v10_scenarios.sql), sin IA y declarado en el contenido:
--   · RAMAS: un paso puede llevar `when`: { decision: clave, options: [...] } (solo si se eligió esa opción),
--     { variant: [...] } (solo en esa variante) o { below: { step: id, score: n } } (RECUPERACIÓN: solo si en ese
--     paso se sacó menos de n). Un paso que no aplica queda 'not_applicable' y no hace falta para terminar.
--   · CONSECUENCIAS: cada opción de una decisión puede traer `consequence` (lo que pasa después), visible al elegir.
--   · VARIANTES: missions.variants = [{ key, label, context, fact }]; cada intento usa una (rotación por intento:
--     reintentar el escenario = otra variante). La variante cambia el contexto, sus pasos propios y la nota que
--     recibe la conversación.
-- Las misiones sin `when` ni variantes se comportan exactamente igual que antes.
-- No toca ninguna RPC central. Idempotente. No borra datos.
-- =====================================================================
begin;

alter table public.missions add column if not exists variants jsonb not null default '[]'::jsonb;
alter table public.missions drop constraint if exists missions_variants_check;
alter table public.missions add constraint missions_variants_check check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) <= 4);
-- Con ramas y variantes, un escenario puede declarar más pasos (no todos se juegan en cada intento)
alter table public.missions drop constraint if exists missions_steps_check;
alter table public.missions add constraint missions_steps_check
  check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 20);

-- ------------------------------------------------------------------ 1. ¿aplica este paso?
/**
 * true = el paso se juega · false = no aplica (otra rama / otra variante / no hace falta recuperar) ·
 * null = aún no se sabe (falta la decisión o el resultado del que depende).
 */
create or replace function public._scenario_step_applies(p_steps jsonb, p_i int, p_ctx jsonb, p_res jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  w jsonb := p_steps->p_i->'when';
  v_chosen text; j int; r jsonb;
  v_unknown boolean := false;
begin
  if w is null or jsonb_typeof(w) <> 'object' then return true; end if;
  if w ? 'variant' and not coalesce((w->'variant') ? (p_ctx->>'variant'), false) then return false; end if;
  if w ? 'decision' then
    v_chosen := p_ctx->'decisions'->(w->>'decision')->>'option';
    if v_chosen is null then v_unknown := true;
    elsif not (w->'options') ? v_chosen then return false;
    end if;
  end if;
  if w ? 'below' then
    select (o - 1)::int into j from jsonb_array_elements(p_steps) with ordinality x(s, o) where s->>'id' = w->'below'->>'step' limit 1;
    r := p_res->(j::text);
    if j is null then return false; end if;
    if r is null or r->>'status' is distinct from 'done' then
      -- saltado o no aplicable: no hay nada que recuperar
      if r is not null then return false; end if;
      v_unknown := true;
    elsif coalesce((r->>'score')::int, 100) >= (w->'below'->>'score')::int then return false;
    end if;
  end if;
  return case when v_unknown then null else true end;
end; $$;
revoke all on function public._scenario_step_applies(jsonb, int, jsonb, jsonb) from public, anon, authenticated;

/** Variante del intento actual (rotación por número de intento). */
create or replace function public._scenario_variant(m public.missions, p_attempt int)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_array_length(m.variants) > 0
              then m.variants->(greatest(coalesce(p_attempt, 1) - 1, 0) % jsonb_array_length(m.variants)) end;
$$;
revoke all on function public._scenario_variant(public.missions, int) from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. progreso: los pasos que no aplican no hacen falta
-- Igual que 20261008120000_engine_v7_fixes.sql salvo el bloque marcado «V2».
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
  v_app    boolean;
begin
  select * into m from public.missions where id = p_mission;
  select * into pr from public.mission_progress where user_id = p_user and mission_id = p_mission for update;
  if pr.user_id is null or pr.status = 'completed' then return; end if;
  res := pr.step_results;

  for i in 0 .. jsonb_array_length(m.steps) - 1 loop
    st := m.steps->i;
    if res ? i::text then continue; end if;
    -- V2: ramas, variantes y recuperación (decididas con lo que ya se ha hecho en este intento)
    v_app := public._scenario_step_applies(m.steps, i, pr.context, res);
    if v_app is false then
      res := res || jsonb_build_object(i::text, jsonb_build_object('status', 'not_applicable'));
      continue;
    elsif v_app is null then
      v_done := false;
      continue;
    end if;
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
  v_badges := public._grant_new_achievements(p_user);
  if json_array_length(v_badges) > 0 then
    update public.mission_progress set results = results || jsonb_build_object('new_achievements', v_badges::jsonb)
    where user_id = p_user and mission_id = p_mission;
  end if;
end; $$;
revoke all on function public._sync_mission(uuid, bigint) from public, anon, authenticated;

-- ------------------------------------------------------------------ 3. abrir: la variante del intento
create or replace function public.open_mission(p_mission bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); m public.missions; pr public.mission_progress; v jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into m from public.missions where id = p_mission;
  if m.id is null then raise exception 'Misión no encontrada'; end if;
  insert into public.mission_progress (user_id, mission_id) values (v_user, p_mission) on conflict do nothing;
  -- V2: la variante se fija al empezar el intento (no cambia hasta reintentar)
  select * into pr from public.mission_progress where user_id = v_user and mission_id = p_mission;
  if m.kind = 'scenario' and jsonb_array_length(m.variants) > 0 and not (coalesce(pr.context, '{}'::jsonb) ? 'variant') then
    v := public._scenario_variant(m, pr.attempts);
    update public.mission_progress set context = coalesce(context, '{}'::jsonb) || jsonb_build_object('variant', v->>'key')
    where user_id = v_user and mission_id = p_mission;
  end if;
  perform public._sync_mission(v_user, p_mission);
  perform public._sync_scenario_context(v_user, p_mission);
  return public._mission_json(v_user, p_mission);
end; $$;

/** Un paso de ejercicios que no aplica (otra rama, otra variante, nada que recuperar) no se puede empezar. */
create or replace function public.start_mission_step(p_mission bigint, p_step int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_lang    text := public._support_lang(auth.uid());
  m         public.missions;
  pr        public.mission_progress;
  st        jsonb;
  v_ids     bigint[];
  v_session uuid;
  v         public.user_game_state;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into m from public.missions where id = p_mission;
  select * into pr from public.mission_progress where user_id = v_user and mission_id = p_mission;
  if m.id is null or pr.user_id is null then raise exception 'Misión no encontrada'; end if;
  st := m.steps->p_step;
  if st is null or st->>'type' <> 'exercises' then raise exception 'Paso no válido'; end if;
  if public._scenario_step_applies(m.steps, p_step, pr.context, pr.step_results) is not true then raise exception 'STEP_NOT_APPLICABLE'; end if;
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

/** Decisión: además, solo si el paso aplica; devuelve la misión con la consecuencia de la opción elegida. */
create or replace function public.scenario_decide(p_mission bigint, p_step int, p_option text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); m public.missions; pr public.mission_progress; st jsonb; o jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into m from public.missions where id = p_mission and kind = 'scenario';
  st := m.steps->p_step;
  if st is null or st->>'type' <> 'decision' then raise exception 'Paso no válido'; end if;
  select x into o from jsonb_array_elements(st->'options') x where x->>'key' = p_option;
  if o is null then raise exception 'Opción no válida'; end if;
  select * into pr from public.mission_progress where user_id = v_user and mission_id = p_mission and status = 'in_progress' for update;
  if pr.user_id is null then raise exception 'Escenario no empezado'; end if;
  if public._scenario_step_applies(m.steps, p_step, pr.context, pr.step_results) is not true then raise exception 'STEP_NOT_APPLICABLE'; end if;
  if pr.step_results ? p_step::text then raise exception 'DECISION_TAKEN'; end if;
  update public.mission_progress
  set context = jsonb_set(coalesce(context, '{}'::jsonb), '{decisions}', coalesce(context->'decisions', '{}'::jsonb)
                  || jsonb_build_object(st->>'key', jsonb_build_object('option', p_option, 'fr', o->>'fr', 'fact', o->>'fact'))),
      step_results = step_results || jsonb_build_object(p_step::text, jsonb_build_object('status', 'done', 'ref', p_option))
  where user_id = v_user and mission_id = p_mission;
  return public.open_mission(p_mission);
end; $$;

-- ------------------------------------------------------------------ 4. detalle: variante, ramas, consecuencias, recuperación
create or replace function public._mission_json(p_user uuid, p_mission bigint)
returns json language sql stable security definer set search_path = '' as $$
  with me as (select public._support_lang(p_user) as lang)
  select json_build_object(
    'id', m.id, 'slug', m.slug, 'level', m.level, 'icon', m.icon, 'xp_reward', m.xp_reward, 'skills', m.skills, 'kind', m.kind,
    'title_fr', m.title_fr,
    'description', public._tr(m.i18n, 'description', m.description, me.lang),
    -- La variante del intento cambia la situación de partida
    'context', coalesce(vr.v->'context'->>me.lang, vr.v->'context'->>'es', public._tr(m.i18n, 'context', m.context, me.lang)),
    'variant', case when vr.v is not null then json_build_object('key', vr.v->>'key',
        'label', coalesce(vr.v->'label'->>me.lang, vr.v->'label'->>'es'), 'count', jsonb_array_length(m.variants)) end,
    'status', p.status, 'attempts', p.attempts, 'started_at', p.started_at, 'completed_at', p.completed_at, 'results', p.results,
    'scenario', case when m.kind = 'scenario' then json_build_object(
        'decisions', coalesce(p.context->'decisions', '{}'::jsonb),
        'facts', coalesce(p.context->'facts', '{}'::jsonb),
        'vocabulary_used', coalesce(p.context->'vocabulary_used', '[]'::jsonb),
        'words', (select public._vocab_items(p_user, array(
            select t.card_id from public._text_vocab((
              select string_agg(coalesce(x.content->>'tts_text', x.content->>'passage'), ' ')
              from jsonb_array_elements(m.steps) s2
              cross join lateral jsonb_array_elements_text(coalesce(s2->'exercises', '[]'::jsonb)) as sl(v)
              join public.exercises x on x.slug = sl.v), 6) t)))) end,
    'steps', (select json_agg(json_build_object(
        'index', s.i - 1,
        'type', s.st->>'type',
        'skill', s.st->>'skill',
        'title', public._step_title(s.st, me.lang),
        'narration', coalesce(case when me.lang <> 'es' then s.st->'i18n'->me.lang->>'narration' end, s.st->>'narration'),
        'status', coalesce(p.step_results->(s.i - 1)::text->>'status', 'pending'),
        'score', (p.step_results->(s.i - 1)::text->>'score')::int,
        -- true se juega · false no aplica · null depende de una decisión o un resultado aún pendiente
        'applies', public._scenario_step_applies(m.steps, (s.i - 1)::int, coalesce(p.context, '{}'::jsonb), coalesce(p.step_results, '{}'::jsonb)),
        'recovery', coalesce((s.st->>'recovery')::boolean, false),
        'branch', s.st->'when' is not null,
        'exercise_count', case when s.st->>'type' = 'exercises' then jsonb_array_length(s.st->'exercises') end,
        'speaking_prompt_id', (select sp.id from public.speaking_prompts sp where sp.slug = s.st->>'prompt' and s.st->>'type' = 'speaking'),
        'writing_prompt_id', (select wp.id from public.writing_prompts wp where wp.slug = s.st->>'prompt' and s.st->>'type' = 'writing'),
        'scenario_id', (select sc.id from public.conversation_scenarios sc where sc.slug = s.st->>'scenario'),
        'variant', s.st->>'variant',
        'decision', case when s.st->>'type' = 'decision' then json_build_object(
            'key', s.st->>'key', 'prompt_fr', s.st->>'prompt_fr',
            'chosen', p.context->'decisions'->(s.st->>'key')->>'option',
            'consequence', (select coalesce(o->'consequence'->>me.lang, o->'consequence'->>'es') from jsonb_array_elements(s.st->'options') o
                            where o->>'key' = p.context->'decisions'->(s.st->>'key')->>'option'),
            'options', (select json_agg(json_build_object('key', o->>'key', 'fr', o->>'fr',
                          'label', coalesce(o->'label'->>me.lang, o->'label'->>'es')) order by n)
                        from jsonb_array_elements(s.st->'options') with ordinality as x(o, n))) end) order by s.i)
      from jsonb_array_elements(m.steps) with ordinality as s(st, i)))
  from public.missions m cross join me
  left join public.mission_progress p on p.mission_id = m.id and p.user_id = p_user
  left join lateral (select x as v from jsonb_array_elements(m.variants) x where x->>'key' = p.context->>'variant' limit 1) vr on true
  where m.id = p_mission;
$$;
revoke all on function public._mission_json(uuid, bigint) from public, anon, authenticated;

-- ------------------------------------------------------------------ 5. la conversación conoce la variante
create or replace function public._scenario_context_note(p_user uuid, p_mission bigint)
returns text language sql stable security definer set search_path = '' as $$
  select left(concat_ws(E'\n',
    'Scénario : ' || m.title_fr || '.',
    (select 'Situation : ' || (x->>'fact') || '.' from jsonb_array_elements(m.variants) x
     where x->>'key' = p.context->>'variant' and coalesce(x->>'fact', '') <> '' limit 1),
    case when jsonb_typeof(p.context->'decisions') = 'object' and p.context->'decisions' <> '{}'::jsonb then
      'Décisions de l''apprenant : ' || (select string_agg(coalesce(d.value->>'fact', d.value->>'fr'), ' ; ') from jsonb_each(p.context->'decisions') d) || '.' end,
    case when jsonb_typeof(p.context->'facts') = 'object' and p.context->'facts' <> '{}'::jsonb then
      'Ce que l''apprenant a déjà dit : ' || (select string_agg('« ' || (f.value #>> '{}') || ' »', ' ') from jsonb_each(p.context->'facts') f) end,
    case when coalesce(p.context->>'conversation_summary', '') <> '' then 'Conversation précédente : ' || (p.context->>'conversation_summary') end,
    'Tiens compte de ces informations sans les répéter mot pour mot.'), 700)
  from public.missions m join public.mission_progress p on p.mission_id = m.id and p.user_id = p_user
  where m.id = p_mission and m.kind = 'scenario';
$$;
revoke all on function public._scenario_context_note(uuid, bigint) from public, anon, authenticated;
grant execute on function public._scenario_context_note(uuid, bigint) to service_role;

-- ------------------------------------------------------------------ 6. lista: el progreso cuenta solo los pasos que se juegan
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
      'id', m.id, 'slug', m.slug, 'level', m.level, 'icon', m.icon, 'xp_reward', m.xp_reward, 'skills', m.skills, 'kind', m.kind,
      'title_fr', m.title_fr, 'description', public._tr(m.i18n, 'description', m.description, v_lang),
      'steps', jsonb_array_length(m.steps)
               - (select count(*) from jsonb_each(coalesce(p.step_results, '{}'::jsonb)) e where e.value->>'status' = 'not_applicable')::int,
      'done_steps', (select count(*) from jsonb_each(coalesce(p.step_results, '{}'::jsonb)) e where e.value->>'status' <> 'not_applicable'),
      'variants', jsonb_array_length(m.variants),
      'status', p.status, 'completed_once', p.first_completed_at is not null,
      'recommended', m.tags && v_tags)
      order by (m.tags && v_tags) desc, (m.kind = 'scenario') desc, m.level, m.position)
    from public.missions m
    left join public.mission_progress p on p.mission_id = m.id and p.user_id = v_user
    where public._has_lang(m.i18n, v_lang)), '[]'::json);
end; $$;

commit;
