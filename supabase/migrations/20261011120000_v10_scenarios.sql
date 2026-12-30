-- =====================================================================
-- OuiOui · Iteración 10 · Scénarios (10–20 min)
-- Un escenario es una MISIÓN larga (missions.kind = 'scenario'): mismos pasos y mismo motor (ejercicios, Parler,
-- Écrire, Conversation) + pasos de decisión y narración, y un CONTEXTO PERSISTENTE en mission_progress.context:
--   { decisions: {clave: {option, fr, fact}}, facts: {clave: texto}, vocabulary_used: [..], relevant_errors: [..],
--     conversation_summary: texto }
-- La conversación del escenario recibe un resumen COMPACTO de ese contexto (≤ 700 caracteres, nunca el historial
-- completo): decisiones, lo que el alumno ya dijo en pasos anteriores y el resumen de la conversación previa.
-- Las evidencias son las de siempre (cada actividad deja las suyas una sola vez); los resultados solo muestran
-- competencias con evidencia suficiente (ya lo hace _sync_mission) y añaden «Mots utiles».
-- Idempotente. No borra datos.
-- =====================================================================
begin;

alter table public.missions add column if not exists kind text not null default 'mission';
alter table public.missions drop constraint if exists missions_kind_check;
alter table public.missions add constraint missions_kind_check check (kind in ('mission', 'scenario'));
alter table public.missions drop constraint if exists missions_steps_check;
alter table public.missions add constraint missions_steps_check
  check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 14);
alter table public.mission_progress add column if not exists context jsonb not null default '{}'::jsonb;
alter table public.conversations add column if not exists mission_id bigint references public.missions(id) on delete set null;

-- ------------------------------------------------------------------ escena de conversación nueva: alquilar un piso
insert into public.conversation_scenarios (slug, position, title_fr, title_es, icon, ai_role_fr, user_role_es, goal_es, opener, expressions, variants, tags, i18n) values
('logement', 9, 'Louer un appartement', 'Alquilar un piso', 'home-city-outline',
 'Tu es Monsieur Durand, propriétaire d''un studio meublé à Lyon. Tu es poli mais un peu pressé. Tu réponds aux questions sur le loyer, les charges, la caution et la visite, et tu poses des questions sur la situation du futur locataire.',
 'Eres alguien que busca piso y llama al propietario.',
 'Pregunta por el piso, aclara lo que no entiendas y acuerda una visita.',
 '{"A2": "Allô, oui ? Monsieur Durand à l''appareil.", "B1": "Allô, Monsieur Durand à l''appareil. C''est pour le studio ?", "B2": "Allô, Durand, j''écoute. Vous appelez au sujet de l''annonce, je suppose ?"}',
 '["Je vous appelle au sujet de l''annonce.", "Est-ce que les charges sont comprises ?", "Le studio est-il encore disponible ?", "Est-ce qu''on pourrait visiter samedi ?", "Quel est le montant de la caution ?"]',
 '[{"key": "charges", "twist_fr": "Les charges (60 € par mois) ne sont PAS comprises dans le loyer, contrairement à ce que laissait penser l''annonce. Tu restes ouvert à une petite négociation si le locataire est convaincant (par exemple payer 30 € de charges).",
    "goal": {"es": "Pregunta por los gastos, negocia si puedes y acuerda un día de visita.", "en": "Ask about the bills, negotiate if you can and agree on a viewing day."},
    "opener": {"A2": "Allô, oui ? Monsieur Durand à l''appareil.", "B1": "Allô, Monsieur Durand à l''appareil. C''est pour le studio ?", "B2": "Allô, Durand, j''écoute. Vous appelez au sujet de l''annonce, je suppose ?"},
    "help": {"es": "Contesta el propietario: dice su nombre y pregunta si llamas por el estudio.", "en": "The landlord answers: he says his name and asks if you are calling about the studio."}},
   {"key": "visite", "twist_fr": "Le locataire veut visiter le studio. Tu proposes samedi à dix heures et tu rappelles les documents à apporter (pièce d''identité, fiches de paie ou garant).",
    "goal": {"es": "Acuerda una visita y pregunta qué documentos hay que llevar.", "en": "Agree on a viewing and ask which documents to bring."},
    "opener": {"A2": "Allô ? Oui, le studio est encore disponible.", "B1": "Bonjour ! Oui, le studio est toujours disponible. Vous voulez le visiter ?", "B2": "Bonjour ! Le studio est toujours libre, oui. Vous souhaiteriez le visiter, j''imagine ?"},
    "help": {"es": "Dice que el estudio sigue disponible.", "en": "He says the studio is still available."}}]',
 array['housing', 'living'],
 '{"en": {"title_es": "Renting a flat", "goal_es": "Ask about the flat, clarify what you do not understand and agree on a viewing.", "user_role_es": "You are looking for a flat and call the landlord."}}')
on conflict (slug) do update set title_fr = excluded.title_fr, title_es = excluded.title_es, icon = excluded.icon, ai_role_fr = excluded.ai_role_fr,
  user_role_es = excluded.user_role_es, goal_es = excluded.goal_es, opener = excluded.opener, expressions = excluded.expressions,
  variants = excluded.variants, tags = excluded.tags, i18n = excluded.i18n;

-- ------------------------------------------------------------------ contexto persistente
/**
 * Actualiza el contexto del escenario con lo que ya se ha hecho (datos reales, sin IA):
 * lo que el alumno dijo en cada paso de Parler (facts.said_<paso>, ≤ 200 caracteres), el resumen de la conversación,
 * el vocabulario del glosario que ha usado y los conceptos fallados. Las decisiones las guarda scenario_decide.
 */
create or replace function public._sync_scenario_context(p_user uuid, p_mission bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m     public.missions;
  pr    public.mission_progress;
  ctx   jsonb;
  k     text; v jsonb;
  st    jsonb;
  v_said text; v_texts text := '';
  v_lang text := public._support_lang(p_user);
begin
  select * into m from public.missions where id = p_mission;
  if m.kind <> 'scenario' then return; end if;
  select * into pr from public.mission_progress where user_id = p_user and mission_id = p_mission for update;
  if pr.user_id is null then return; end if;
  ctx := coalesce(pr.context, '{}'::jsonb);
  for k, v in select * from jsonb_each(pr.step_results) loop
    continue when v->>'status' <> 'done';
    st := m.steps->(k::int);
    if st->>'type' = 'speaking' then
      select left(transcript, 200) into v_said from public.speaking_attempts where id = public._uuid_or_null(v->>'ref') and user_id = p_user;
      if v_said is not null then
        ctx := jsonb_set(ctx, '{facts}', coalesce(ctx->'facts', '{}'::jsonb) || jsonb_build_object('said_' || k, v_said));
        v_texts := v_texts || ' ' || v_said;
      end if;
    elsif st->>'type' = 'writing' then
      v_texts := v_texts || ' ' || coalesce((select left(text, 1500) from public.writing_submissions where id = public._uuid_or_null(v->>'ref') and user_id = p_user), '');
    elsif st->>'type' = 'conversation' then
      select left(coalesce(summary->>'overall_es', ''), 300) into v_said from public.conversations where id = public._uuid_or_null(v->>'ref') and user_id = p_user;
      if coalesce(v_said, '') <> '' then ctx := ctx || jsonb_build_object('conversation_summary', v_said); end if;
      v_texts := v_texts || ' ' || coalesce((select string_agg(content, ' ') from public.conversation_messages
                                             where conversation_id = public._uuid_or_null(v->>'ref') and role = 'user'), '');
    end if;
  end loop;
  -- Vocabulario del glosario que el alumno ha usado de verdad (en lo que dijo y escribió)
  ctx := ctx || jsonb_build_object('vocabulary_used',
    coalesce((select jsonb_agg(c.french) from public._text_vocab(v_texts, 8) t join public.vocabulary_cards c on c.id = t.card_id), '[]'::jsonb));
  -- Conceptos fallados en lo hecho hasta ahora (para la conversación y el resultado)
  ctx := ctx || jsonb_build_object('relevant_errors', coalesce((
    select jsonb_agg(y.label) from (
      select public._tr(lc.i18n, 'label', lc.label, v_lang) as label from public.learning_evidence le
      join public.learning_concepts lc on lc.key = le.concept
      where le.user_id = p_user and le.outcome < 0.5 and le.occurred_at >= pr.started_at and le.source in ('mission', 'speaking', 'writing', 'conversation')
      group by lc.key, lc.label, lc.i18n order by count(*) desc limit 3) y), '[]'::jsonb));
  update public.mission_progress set context = ctx where user_id = p_user and mission_id = p_mission;
end; $$;
revoke all on function public._sync_scenario_context(uuid, bigint) from public, anon, authenticated;

/**
 * Nota de contexto para la conversación del escenario (la usa la Edge Function conversation). Compacta a propósito:
 * objetivo, decisiones, lo que el alumno ya dijo y el resumen previo; máximo 700 caracteres.
 */
create or replace function public._scenario_context_note(p_user uuid, p_mission bigint)
returns text language sql stable security definer set search_path = '' as $$
  select left(concat_ws(E'\n',
    'Scénario : ' || m.title_fr || '.',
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

/** Paso de decisión: guarda la opción elegida (y el dato que aporta) en el contexto del escenario. */
create or replace function public.scenario_decide(p_mission bigint, p_step int, p_option text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); st jsonb; o jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select steps->p_step into st from public.missions where id = p_mission and kind = 'scenario';
  if st is null or st->>'type' <> 'decision' then raise exception 'Paso no válido'; end if;
  select x into o from jsonb_array_elements(st->'options') x where x->>'key' = p_option;
  if o is null then raise exception 'Opción no válida'; end if;
  update public.mission_progress
  set context = jsonb_set(coalesce(context, '{}'::jsonb), '{decisions}', coalesce(context->'decisions', '{}'::jsonb)
                  || jsonb_build_object(st->>'key', jsonb_build_object('option', p_option, 'fr', o->>'fr', 'fact', o->>'fact'))),
      step_results = step_results || jsonb_build_object(p_step::text, jsonb_build_object('status', 'done', 'ref', p_option))
  where user_id = v_user and mission_id = p_mission and status = 'in_progress';
  if not found then raise exception 'Escenario no empezado'; end if;
  return public.open_mission(p_mission);
end; $$;

-- ------------------------------------------------------------------ detalle (igual que antes + escenarios)
create or replace function public._mission_json(p_user uuid, p_mission bigint)
returns json language sql stable security definer set search_path = '' as $$
  with me as (select public._support_lang(p_user) as lang)
  select json_build_object(
    'id', m.id, 'slug', m.slug, 'level', m.level, 'icon', m.icon, 'xp_reward', m.xp_reward, 'skills', m.skills, 'kind', m.kind,
    'title_fr', m.title_fr,
    'description', public._tr(m.i18n, 'description', m.description, me.lang),
    'context', public._tr(m.i18n, 'context', m.context, me.lang),
    'status', p.status, 'attempts', p.attempts, 'started_at', p.started_at, 'completed_at', p.completed_at, 'results', p.results,
    -- Contexto persistente del escenario (lo que la app enseña como «Lo que ya sabemos»)
    'scenario', case when m.kind = 'scenario' then json_build_object(
        'decisions', coalesce(p.context->'decisions', '{}'::jsonb),
        'facts', coalesce(p.context->'facts', '{}'::jsonb),
        'vocabulary_used', coalesce(p.context->'vocabulary_used', '[]'::jsonb),
        -- «Mots utiles»: vocabulario del glosario de los textos y audios del escenario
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
        'exercise_count', case when s.st->>'type' = 'exercises' then jsonb_array_length(s.st->'exercises') end,
        'speaking_prompt_id', (select sp.id from public.speaking_prompts sp where sp.slug = s.st->>'prompt' and s.st->>'type' = 'speaking'),
        'writing_prompt_id', (select wp.id from public.writing_prompts wp where wp.slug = s.st->>'prompt' and s.st->>'type' = 'writing'),
        'scenario_id', (select sc.id from public.conversation_scenarios sc where sc.slug = s.st->>'scenario'),
        'variant', s.st->>'variant',
        'decision', case when s.st->>'type' = 'decision' then json_build_object(
            'key', s.st->>'key', 'prompt_fr', s.st->>'prompt_fr',
            'chosen', p.context->'decisions'->(s.st->>'key')->>'option',
            'options', (select json_agg(json_build_object('key', o->>'key', 'fr', o->>'fr',
                          'label', coalesce(o->'label'->>me.lang, o->'label'->>'es')) order by n)
                        from jsonb_array_elements(s.st->'options') with ordinality as x(o, n))) end) order by s.i)
      from jsonb_array_elements(m.steps) with ordinality as s(st, i)))
  from public.missions m cross join me
  left join public.mission_progress p on p.mission_id = m.id and p.user_id = p_user
  where m.id = p_mission;
$$;
revoke all on function public._mission_json(uuid, bigint) from public, anon, authenticated;

create or replace function public.open_mission(p_mission bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.missions where id = p_mission) then raise exception 'Misión no encontrada'; end if;
  insert into public.mission_progress (user_id, mission_id) values (v_user, p_mission) on conflict do nothing;
  perform public._sync_mission(v_user, p_mission);
  perform public._sync_scenario_context(v_user, p_mission);
  return public._mission_json(v_user, p_mission);
end; $$;

create or replace function public.restart_mission(p_mission bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  update public.mission_progress
  set status = 'in_progress', step_results = '{}'::jsonb, context = '{}'::jsonb, started_at = now(), completed_at = null, attempts = attempts + 1
  where user_id = v_user and mission_id = p_mission;
  return public.open_mission(p_mission);
end; $$;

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
      'steps', jsonb_array_length(m.steps),
      'done_steps', (select count(*) from jsonb_object_keys(coalesce(p.step_results, '{}'::jsonb))),
      'status', p.status, 'completed_once', p.first_completed_at is not null,
      'recommended', m.tags && v_tags)
      order by (m.tags && v_tags) desc, (m.kind = 'scenario') desc, m.level, m.position)
    from public.missions m
    left join public.mission_progress p on p.mission_id = m.id and p.user_id = v_user
    where public._has_lang(m.i18n, v_lang)), '[]'::json);
end; $$;

revoke all on function public.scenario_decide(bigint, int, text) from public, anon;
grant execute on function public.scenario_decide(bigint, int, text) to authenticated;

commit;
