-- =====================================================================
-- OuiOui v6 · Evidencias de aprendizaje, errores, competencias y repaso
--
-- learning_evidence es un REGISTRO NORMALIZADO derivado de las tablas que ya existen
-- (no las sustituye): cada respuesta, repaso FSRS, texto evaluado, grabación o
-- conversación deja una evidencia { competencia, concepto, resultado 0–1, peso }.
-- Se rellena con triggers sobre esas tablas y se ha completado con el historial real.
--
--   exercise_attempts   → comprensión oral/escrita, gramática, vocabulario, escritura
--   card_review_logs    → vocabulario (FSRS)
--   writing_evaluations → expresión escrita + gramática
--   speaking_attempts   → expresión oral (evaluación) · pronunciación (reconocimiento al repetir)
--   conversations       → expresión oral o escrita (errores por turno del resumen)
--
-- Con ese registro se calculan, de forma determinista y sin IA:
--   · get_mistakes()       Carnet d'erreurs agrupado por concepto (estado y prioridad)
--   · get_skill_map()      Mapa de competencias (o «datos insuficientes»)
--   · get_review_plan()    Repaso de hoy (FSRS vencidas → errores → debilidades)
--   · start_review_session() sesiones cortas de repaso con el motor de ejercicios existente
--   · get_weekly_report()  Bilan de la semaine
--   · _learner_context()   contexto breve para la IA de Conversation
-- Idempotente; no borra ni modifica progreso.
-- =====================================================================

-- ------------------------------------------------------------------ registro de evidencias
create table if not exists public.learning_evidence (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  source      text not null check (source in ('path', 'practice', 'review', 'heart_recovery', 'vocabulary', 'writing',
                                              'speaking', 'pronunciation', 'conversation', 'mission', 'story', 'content')),
  skill       text not null check (skill in ('listening', 'reading', 'speaking', 'writing', 'grammar', 'vocabulary', 'pronunciation')),
  concept     text,
  outcome     real not null check (outcome between 0 and 1),   -- 1 = acierto / puntuación máxima
  weight      real not null default 1 check (weight > 0 and weight <= 5),
  difficulty  smallint check (difficulty between 1 and 5),
  duration_ms int check (duration_ms >= 0),
  ref_table   text not null,
  ref_id      text not null,
  unique (ref_table, ref_id, skill)
);
create index if not exists learning_evidence_user_skill on public.learning_evidence (user_id, skill, occurred_at desc);
create index if not exists learning_evidence_user_time on public.learning_evidence (user_id, occurred_at desc);
create index if not exists learning_evidence_user_concept on public.learning_evidence (user_id, concept, occurred_at desc) where concept is not null;
alter table public.learning_evidence enable row level security;
drop policy if exists "solo el dueño" on public.learning_evidence;
create policy "solo el dueño" on public.learning_evidence for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.learning_evidence from anon, authenticated;
grant select on public.learning_evidence to authenticated;

/** Competencia que mide un ejercicio (las traducciones FR→apoyo son comprensión; apoyo→FR, producción escrita). */
create or replace function public._exercise_skill(p_ex public.exercises)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_ex.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION') or p_ex.skill = 'listening' then 'listening'
    when p_ex.type = 'READING_COMPREHENSION' or p_ex.skill = 'reading' then 'reading'
    when p_ex.type = 'TRANSLATION_FR_ES' then 'reading'
    when p_ex.type in ('TRANSLATION_ES_FR', 'WRITING_SHORT') or p_ex.skill = 'writing' then 'writing'
    when p_ex.skill = 'vocabulary' or p_ex.type = 'MATCH_PAIRS' then 'vocabulary'
    else 'grammar' end;
$$;

-- --- respuestas a ejercicios
create or replace function public._evidence_from_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e public.exercises;
  k text;
begin
  select * into e from public.exercises where id = new.exercise_id;
  if not found or e.type in ('SPEAKING_SHORT', 'PRONUNCIATION') then return new; end if;
  select coalesce(ps.kind, 'practice') into k from public.practice_sessions ps where ps.id = new.session_id;
  insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, difficulty, ref_table, ref_id)
  values (new.user_id, new.created_at, case when k in ('path', 'practice', 'review', 'heart_recovery', 'mission', 'content', 'story') then k else 'practice' end,
          public._exercise_skill(e), public._exercise_concept(e), case when new.is_correct then 1 else 0 end, e.difficulty,
          'exercise_attempts', new.id::text)
  on conflict do nothing;
  return new;
end; $$;
drop trigger if exists exercise_attempts_evidence on public.exercise_attempts;
create trigger exercise_attempts_evidence after insert on public.exercise_attempts
  for each row execute function public._evidence_from_attempt();

-- --- repasos FSRS (Otra vez = 0 · Difícil = 0,6 · Bien/Fácil = 1)
create or replace function public._evidence_from_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, duration_ms, ref_table, ref_id)
  values (new.user_id, new.reviewed_at, 'vocabulary', 'vocabulary', 'vocabulaire',
          case when new.rating >= 3 then 1 when new.rating = 2 then 0.6 else 0 end,
          least(new.duration_ms, 600000), 'card_review_logs', new.id::text)
  on conflict do nothing;
  return new;
end; $$;
drop trigger if exists card_review_logs_evidence on public.card_review_logs;
create trigger card_review_logs_evidence after insert on public.card_review_logs
  for each row execute function public._evidence_from_review();

-- --- Écrire evaluado (una evidencia rica pesa como varias respuestas)
create or replace function public._evidence_from_writing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, weight, ref_table, ref_id)
  values (new.user_id, new.created_at, 'writing', 'writing', new.overall_score / 100.0, 3, 'writing_evaluations', new.submission_id::text),
         (new.user_id, new.created_at, 'writing', 'grammar', new.grammar / 100.0, 2, 'writing_evaluations', new.submission_id::text),
         (new.user_id, new.created_at, 'writing', 'vocabulary', new.vocabulary / 100.0, 1, 'writing_evaluations', new.submission_id::text)
  on conflict do nothing;
  return new;
end; $$;
drop trigger if exists writing_evaluations_evidence on public.writing_evaluations;
create trigger writing_evaluations_evidence after insert on public.writing_evaluations
  for each row execute function public._evidence_from_writing();

-- --- Parler: evaluación de la IA → expresión oral; repetir una frase → pronunciación
--     (word_match = porcentaje de palabras de la frase que el reconocimiento de voz entendió;
--      no es un análisis fonético). La autoevaluación sin IA no cuenta como evidencia.
create or replace function public._evidence_from_speaking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ev jsonb := new.evaluation;
  v_concept text;
begin
  select concept into v_concept from public.speaking_prompts where id = new.prompt_id;
  if new.word_match is not null then
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, duration_ms, ref_table, ref_id)
    values (new.user_id, new.created_at, 'pronunciation', 'pronunciation', null, least(greatest(new.word_match, 0), 100) / 100.0,
            round(coalesce(new.duration_s, 0) * 1000)::int, 'speaking_attempts', new.id::text)
    on conflict do nothing;
  end if;
  if ev is not null and jsonb_typeof(ev->'task_completion') = 'number' then
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, duration_ms, ref_table, ref_id)
    values (new.user_id, new.created_at, 'speaking', 'speaking', v_concept,
            ((ev->>'task_completion')::numeric + coalesce((ev->>'grammar')::numeric, 0) + coalesce((ev->>'vocabulary')::numeric, 0)) / 300.0,
            2, round(coalesce(new.duration_s, 0) * 1000)::int, 'speaking_attempts', new.id::text)
    on conflict do nothing;
  end if;
  return new;
end; $$;
drop trigger if exists speaking_attempts_evidence on public.speaking_attempts;
create trigger speaking_attempts_evidence after insert or update of evaluation, word_match on public.speaking_attempts
  for each row execute function public._evidence_from_speaking();

-- --- Conversation terminada: 1 − errores por turno (mín. 0,2)
create or replace function public._evidence_from_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_errors int;
begin
  if new.summary is null or old.summary is not null or new.user_turns = 0 then return new; end if;
  v_errors := coalesce(jsonb_array_length(new.summary->'to_improve'), 0);
  insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, weight, ref_table, ref_id)
  values (new.user_id, coalesce(new.finished_at, now()), 'conversation', case when new.mode = 'voice' then 'speaking' else 'writing' end,
          greatest(0.2, 1 - v_errors::real / greatest(new.user_turns, 1)), 1.5, 'conversations', new.id::text)
  on conflict do nothing;
  return new;
end; $$;
drop trigger if exists conversations_evidence on public.conversations;
create trigger conversations_evidence after update of summary on public.conversations
  for each row execute function public._evidence_from_conversation();

revoke all on function public._evidence_from_attempt(), public._evidence_from_review(), public._evidence_from_writing(),
  public._evidence_from_speaking(), public._evidence_from_conversation(), public._exercise_skill(public.exercises)
  from public, anon, authenticated;

-- --- historial real (una sola vez; idempotente por la restricción única)
insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, difficulty, ref_table, ref_id)
select a.user_id, a.created_at,
       case when ps.kind in ('path', 'practice', 'heart_recovery') then ps.kind else 'practice' end,
       public._exercise_skill(e), public._exercise_concept(e), case when a.is_correct then 1 else 0 end, e.difficulty,
       'exercise_attempts', a.id::text
from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
left join public.practice_sessions ps on ps.id = a.session_id
where e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION')
on conflict do nothing;

insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, duration_ms, ref_table, ref_id)
select user_id, reviewed_at, 'vocabulary', 'vocabulary', 'vocabulaire',
       case when rating >= 3 then 1 when rating = 2 then 0.6 else 0 end, least(duration_ms, 600000), 'card_review_logs', id::text
from public.card_review_logs
on conflict do nothing;

insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, weight, ref_table, ref_id)
select user_id, created_at, 'writing', s.skill, s.v / 100.0, s.w, 'writing_evaluations', submission_id::text
from public.writing_evaluations,
     lateral (values ('writing', overall_score, 3), ('grammar', grammar, 2), ('vocabulary', vocabulary, 1)) as s(skill, v, w)
on conflict do nothing;

insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, duration_ms, ref_table, ref_id)
select user_id, created_at, 'pronunciation', 'pronunciation', least(greatest(word_match, 0), 100) / 100.0,
       round(coalesce(duration_s, 0) * 1000)::int, 'speaking_attempts', id::text
from public.speaking_attempts where word_match is not null
on conflict do nothing;

insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, weight, duration_ms, ref_table, ref_id)
select user_id, created_at, 'speaking', 'speaking',
       ((evaluation->>'task_completion')::numeric + coalesce((evaluation->>'grammar')::numeric, 0) + coalesce((evaluation->>'vocabulary')::numeric, 0)) / 300.0,
       2, round(coalesce(duration_s, 0) * 1000)::int, 'speaking_attempts', id::text
from public.speaking_attempts where jsonb_typeof(evaluation->'task_completion') = 'number'
on conflict do nothing;

insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, weight, ref_table, ref_id)
select user_id, coalesce(finished_at, created_at), 'conversation', case when mode = 'voice' then 'speaking' else 'writing' end,
       greatest(0.2, 1 - coalesce(jsonb_array_length(summary->'to_improve'), 0)::real / greatest(user_turns, 1)), 1.5, 'conversations', id::text
from public.conversations where summary is not null and user_turns > 0
on conflict do nothing;

-- ------------------------------------------------------------------ objetivo personal
alter table public.profiles add column if not exists learning_goal text;
do $$ begin
  alter table public.profiles add constraint profiles_learning_goal_check check (learning_goal is null or learning_goal in
    ('travel', 'studies', 'work', 'delf', 'living', 'relationships', 'culture', 'other'));
exception when duplicate_object then null; end $$;
grant select (learning_goal) on public.profiles to authenticated;

create or replace function public.set_learning_goal(p_goal text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_goal is not null and p_goal not in ('travel', 'studies', 'work', 'delf', 'living', 'relationships', 'culture', 'other') then
    raise exception 'Objetivo no válido';
  end if;
  update public.profiles set learning_goal = p_goal where id = v_user;
  return json_build_object('learning_goal', p_goal);
end; $$;
revoke all on function public.set_learning_goal(text) from public, anon;
grant execute on function public.set_learning_goal(text) to authenticated;

/** Temas que el objetivo prioriza «de vez en cuando» (no cambia la ruta A2–B2). */
create or replace function public._goal_tags(p_goal text)
returns text[] language sql immutable set search_path = '' as $$
  select case p_goal
    when 'travel' then array['travel', 'hotel', 'restaurant', 'transport', 'shopping', 'help']
    when 'studies' then array['university', 'housing', 'admin', 'social', 'restaurant', 'transport']
    when 'work' then array['work', 'interview', 'meeting', 'email', 'admin']
    when 'delf' then array['exam', 'argument', 'writing', 'listening', 'reading']
    when 'living' then array['housing', 'admin', 'health', 'shopping', 'social', 'transport']
    when 'relationships' then array['social', 'family', 'restaurant', 'leisure']
    when 'culture' then array['culture', 'leisure', 'reading', 'media']
    else array[]::text[] end;
$$;

-- ------------------------------------------------------------------ Carnet d'erreurs
/**
 * Estado de un concepto con errores:
 *   dominado      ≥ 5 aciertos desde el último error y ese error tiene ≥ 7 días
 *   mejorando     ≥ 2 aciertos desde el último error
 *   nuevo         ≤ 2 errores, el primero hace < 7 días y aún sin aciertos posteriores
 *   en progreso   el resto
 */
create or replace function public._mistake_status(p_errors int, p_corrects_since int, p_days_since_last numeric, p_days_since_first numeric)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_corrects_since >= 5 and p_days_since_last >= 7 then 'mastered'
    when p_corrects_since >= 2 then 'improving'
    when p_errors <= 2 and p_days_since_first < 7 then 'new'
    else 'in_progress' end;
$$;

/**
 * Prioridad (mayor = practicar antes): errores recientes pesan doble, el total cuenta en logaritmo,
 * la importancia cae con el tiempo (vida media ~15 días) y baja con cada acierto posterior.
 * Lo dominado no se borra: solo queda al final.
 */
create or replace function public._mistake_priority(p_errors int, p_recent int, p_corrects_since int, p_days_since_last numeric)
returns numeric language sql immutable set search_path = '' as $$
  select round(((2 * p_recent + ln(1 + p_errors)) * exp(-greatest(p_days_since_last, 0) / 21.0)
                / (1 + 0.5 * p_corrects_since))::numeric, 3);
$$;

create or replace function public._mistakes(p_user uuid)
returns table (concept text, label text, category text, topic_id bigint, topic_title text, errors int, recent_errors int,
               last_error_at timestamptz, first_error_at timestamptz, corrects_since int, status text, priority numeric,
               weekly int[], sample jsonb)
language sql stable security definer set search_path = '' as $$
  with lang as (select public._support_lang(p_user) as l),
  agg as (
    select e.concept, sum(e.count)::int as errors, max(e.last_seen_at) as last_at, min(e.first_seen_at) as first_at,
           (array_agg(e.sample order by e.last_seen_at desc))[1] as sample
    from public.user_errors e where e.user_id = p_user group by e.concept
  )
  select a.concept, public._tr(c.i18n, 'label', c.label, (select l from lang)), c.category, t.id,
         public._tr(t.i18n, 'title', t.title, (select l from lang)),
         a.errors, r.recent, a.last_at, a.first_at, s.corrects,
         public._mistake_status(a.errors, s.corrects, extract(epoch from now() - a.last_at) / 86400, extract(epoch from now() - a.first_at) / 86400),
         public._mistake_priority(a.errors, r.recent, s.corrects, extract(epoch from now() - a.last_at) / 86400),
         w.weekly, a.sample
  from agg a
  join public.learning_concepts c on c.key = a.concept
  left join public.grammar_topics t on t.slug = c.topic_slug
  cross join lateral (select count(*)::int as corrects from public.learning_evidence ev
                      where ev.user_id = p_user and ev.concept = a.concept and ev.outcome >= 0.99 and ev.occurred_at > a.last_at) s
  cross join lateral (select count(*)::int as recent from public.learning_evidence ev
                      where ev.user_id = p_user and ev.concept = a.concept and ev.outcome < 0.5 and ev.occurred_at > now() - interval '14 days') r
  -- Evolución: fallos por semana (de hace 3 semanas a esta)
  cross join lateral (select array_agg(n order by wk) as weekly from (
                        select wk, (select count(*)::int from public.learning_evidence ev
                                    where ev.user_id = p_user and ev.concept = a.concept and ev.outcome < 0.5
                                      and ev.occurred_at >= date_trunc('week', now()) - make_interval(weeks => wk)
                                      and ev.occurred_at < date_trunc('week', now()) - make_interval(weeks => wk - 1)) as n
                        from generate_series(3, 0, -1) wk) x) w;
$$;
revoke all on function public._mistakes(uuid), public._mistake_status(int, int, numeric, numeric),
  public._mistake_priority(int, int, int, numeric) from public, anon, authenticated;

create or replace function public.get_mistakes()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(row_to_json(m) order by (m.status = 'mastered'), m.priority desc, m.last_error_at desc)
                   from public._mistakes(v_user) m), '[]'::json);
end; $$;
revoke all on function public.get_mistakes() from public, anon;
grant execute on function public.get_mistakes() to authenticated;

-- ------------------------------------------------------------------ Mapa de competencias
/**
 * Puntuación de una competencia (0–100) a partir de las evidencias de los últimos 180 días:
 *   peso_i = peso · e^(−días/30) · (0,75 + 0,125 · dificultad)       (lo reciente pesa más; nada se ignora del todo)
 *   puntuación = 100 · (Σ peso_i · resultado_i + 0,5 · K) / (Σ peso_i + K),  K = 3  (prior prudente del 50 %)
 * Datos suficientes: ≥ 8 evidencias en ≥ 2 días distintos (≥ 3 en escritura, expresión oral y pronunciación,
 * que son evidencias más ricas). Si no, «datos insuficientes» (nunca un porcentaje inventado).
 */
create or replace function public._skill_scores(p_user uuid, p_at timestamptz default now())
returns table (skill text, score int, evidence int, days int, sufficient boolean, last_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with sk(skill, min_n) as (values ('listening', 8), ('reading', 8), ('speaking', 3), ('writing', 3), ('grammar', 8),
                                   ('vocabulary', 8), ('pronunciation', 3)),
  ev as (
    select e.skill, e.outcome, e.occurred_at,
           e.weight * exp(-extract(epoch from p_at - e.occurred_at) / 86400 / 30) * (0.75 + 0.125 * coalesce(e.difficulty, 2)) as w
    from public.learning_evidence e
    where e.user_id = p_user and e.occurred_at <= p_at and e.occurred_at > p_at - interval '180 days'
  )
  select sk.skill,
         round(100 * (coalesce(sum(ev.w * ev.outcome), 0) + 0.5 * 3) / (coalesce(sum(ev.w), 0) + 3))::int,
         count(ev.skill)::int, count(distinct ev.occurred_at::date)::int,
         count(ev.skill) >= sk.min_n and count(distinct ev.occurred_at::date) >= 2,
         max(ev.occurred_at)
  from sk left join ev on ev.skill = sk.skill
  group by sk.skill, sk.min_n;
$$;
revoke all on function public._skill_scores(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.get_skill_map()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_agg(json_build_object(
      'skill', n.skill,
      'score', case when n.sufficient then n.score end,
      'sufficient', n.sufficient,
      'evidence', n.evidence,
      'last_at', n.last_at,
      -- Tendencia frente a hace 30 días (solo si ambas medidas son fiables)
      'trend', case when n.sufficient and o.sufficient then n.score - o.score end)
      order by array_position(array['listening', 'reading', 'speaking', 'writing', 'grammar', 'vocabulary', 'pronunciation'], n.skill))
    from public._skill_scores(v_user) n
    join public._skill_scores(v_user, now() - interval '30 days') o on o.skill = n.skill);
end; $$;
revoke all on function public.get_skill_map() from public, anon;
grant execute on function public.get_skill_map() to authenticated;

-- ------------------------------------------------------------------ sesiones de repaso (motor de ejercicios existente)
alter table public.practice_sessions drop constraint if exists practice_sessions_kind_check;
alter table public.practice_sessions add constraint practice_sessions_kind_check
  check (kind in ('path', 'practice', 'heart_recovery', 'review', 'mission', 'content', 'story'));
alter table public.practice_sessions add column if not exists focus text;   -- concepto o tipo de repaso

/**
 * Elige ejercicios de repaso ya disponibles para el alumno (de nodos que ha empezado o bancos de su nivel),
 * en su lengua de apoyo, con la misma prioridad que la selección adaptativa (no vistos → fallados → antiguos).
 *   p_kind 'concept' + p_key = concepto · 'listening' · 'skill' + p_key = competencia
 */
create or replace function public._review_candidates(p_user uuid, p_kind text, p_key text, p_size int)
returns bigint[] language sql stable security definer set search_path = '' as $$
  with lvl as (select coalesce(current_level, 'A2') as level from public.profiles where id = p_user)
  select array_agg(id) from (
    select a.id from public.exercises a
    left join public.user_exercise_stats s on s.user_id = p_user and s.exercise_id = a.id
    -- Solo lo que el alumno ya ha alcanzado: nodos empezados o bancos de su nivel (o anteriores)
    where a.status in ('approved', 'generated') and a.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
      and public._has_lang(a.i18n, public._support_lang(p_user))
      and (exists (select 1 from public.user_node_progress up where up.user_id = p_user and up.node_id = a.node_id)
           or (a.node_id is null and a.level <= (select level from lvl)))
      and case p_kind
            when 'concept' then public._exercise_concept(a) = p_key
            when 'listening' then a.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION')
            when 'skill' then public._exercise_skill(a) = p_key
            else false end
    order by case when s.last_seen_at > now() - interval '20 hours' then 1 else 0 end,
             case when s.exercise_id is null then 0 when s.last_correct = false then 1 when s.times_seen <= 2 then 2 else 3 end,
             random()
    limit least(greatest(p_size, 3), 8)) x;
$$;
revoke all on function public._review_candidates(uuid, text, text, int) from public, anon, authenticated;

create or replace function public.start_review_session(p_kind text, p_key text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_ids     bigint[];
  v_session uuid;
  v         public.user_game_state;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_kind not in ('concept', 'listening', 'skill') then raise exception 'Repaso no válido'; end if;
  perform public._settle_game(v_user);
  v_ids := public._review_candidates(v_user, p_kind, p_key, case when p_kind = 'concept' then 5 else 6 end);
  if v_ids is null or cardinality(v_ids) < 3 then raise exception 'Este contenido todavía no tiene ejercicios'; end if;
  -- Orden con tipos intercalados
  select array_agg(id order by rn) into v_ids from (
    select e.id, row_number() over (partition by e.type order by random()) * 10 + random() as rn
    from public.exercises e where e.id = any (v_ids)) x;

  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
  values (v_user, v_ids, 1, 'review', false, coalesce(p_key, p_kind))
  returning id into v_session;
  v := public._game_state(v_user);
  return json_build_object(
    'session_id', v_session, 'xp_per_correct', 1, 'kind', 'review', 'competitive', false, 'resumed', false,
    'hearts', v.hearts, 'hearts_max', public._cfg_int('hearts_max', 5),
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;
revoke all on function public.start_review_session(text, text) from public, anon;
grant execute on function public.start_review_session(text, text) to authenticated;

-- ------------------------------------------------------------------ Review Engine: «Repaso de hoy»
/**
 * Plan de repaso determinista, en este orden de prioridad:
 *   1. tarjetas FSRS vencidas (el SRS de siempre; no hay otro)
 *   2. errores recientes / repetidos (Carnet d'erreurs, por prioridad)
 *   3. competencias débiles o poco practicadas: comprensión oral, pronunciación
 * Los minutos se estiman con los tiempos reales del alumno (mediana de sus repasos) o, si aún no hay, con valores prudentes.
 */
create or replace function public.get_review_plan()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_counts   json;
  v_due      int;
  v_card_s   numeric;
  v_sections jsonb := '[]'::jsonb;
  v_m        record;
  v_skills   jsonb;
  v_listen   record;
  v_pron     record;
begin
  if v_user is null then raise exception 'No autenticado'; end if;

  -- 1 · FSRS
  v_counts := public.get_review_counts();
  v_due := coalesce((v_counts->>'review')::int, 0) + coalesce((v_counts->>'learning')::int, 0) + coalesce((v_counts->>'new')::int, 0);
  select coalesce(percentile_cont(0.5) within group (order by duration_ms) / 1000.0, 15) into v_card_s
  from (select duration_ms from public.card_review_logs where user_id = v_user and duration_ms between 1000 and 120000
        order by reviewed_at desc limit 200) d;
  if v_due > 0 then
    v_sections := v_sections || jsonb_build_object('kind', 'vocabulary', 'items', v_due,
      'minutes', greatest(1, ceil(v_due * v_card_s / 60)), 'detail', v_counts::jsonb);
  end if;

  -- 2 · errores frecuentes (los 3 conceptos con más prioridad que no estén dominados y tengan ejercicios)
  for v_m in
    select m.concept, m.label, m.errors, m.status from public._mistakes(v_user) m
    where m.status <> 'mastered' and m.priority > 0.05
      and coalesce(cardinality(public._review_candidates(v_user, 'concept', m.concept, 3)), 0) >= 3
    order by m.priority desc limit 3
  loop
    v_sections := v_sections || jsonb_build_object('kind', 'mistake', 'concept', v_m.concept, 'label', v_m.label,
      'errors', v_m.errors, 'status', v_m.status, 'items', 4, 'minutes', 2);
  end loop;

  -- 3 · competencias débiles: comprensión oral y pronunciación
  select * into v_listen from public._skill_scores(v_user) where skill = 'listening';
  if (not v_listen.sufficient or v_listen.score < 70 or v_listen.last_at < now() - interval '5 days')
     and coalesce(cardinality(public._review_candidates(v_user, 'listening', null, 3)), 0) >= 3 then
    v_sections := v_sections || jsonb_build_object('kind', 'listening', 'items', 4, 'minutes', 3,
      'score', case when v_listen.sufficient then v_listen.score end);
  end if;
  select * into v_pron from public._skill_scores(v_user) where skill = 'pronunciation';
  if not v_pron.sufficient or v_pron.score < 75 or v_pron.last_at < now() - interval '7 days' then
    v_sections := v_sections || jsonb_build_object('kind', 'pronunciation', 'items', 3, 'minutes', 2,
      'score', case when v_pron.sufficient then v_pron.score end);
  end if;

  return json_build_object(
    'sections', v_sections,
    'total_items', (select coalesce(sum((s->>'items')::int), 0) from jsonb_array_elements(v_sections) s),
    'estimated_minutes', (select coalesce(sum((s->>'minutes')::int), 0) from jsonb_array_elements(v_sections) s));
end; $$;
revoke all on function public.get_review_plan() from public, anon;
grant execute on function public.get_review_plan() to authenticated;

-- ------------------------------------------------------------------ Bilan de la semaine
/**
 * Informe de una semana (lunes–domingo en la zona horaria del alumno; p_offset = 0 esta semana, 1 la anterior).
 * Solo métricas registradas: los minutos son tiempo medido (sesiones, repasos y grabaciones), no estimado.
 */
create or replace function public.get_weekly_report(p_offset int default 0)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_tz    text;
  v_start timestamptz;
  v_end   timestamptz;
  v_now   jsonb;
  v_prev  jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_tz := public._user_tz(v_user);
  v_start := (date_trunc('week', (now() at time zone v_tz)) - make_interval(weeks => greatest(p_offset, 0))) at time zone v_tz;
  v_end := v_start + interval '7 days';

  select jsonb_object_agg(skill, case when sufficient then score end) into v_now from public._skill_scores(v_user, least(v_end, now()));
  select jsonb_object_agg(skill, case when sufficient then score end) into v_prev from public._skill_scores(v_user, v_start);

  return json_build_object(
    'week_start', v_start, 'week_end', v_end,
    'days_studied', (select count(distinct (occurred_at at time zone v_tz)::date) from public.learning_evidence
                     where user_id = v_user and occurred_at >= v_start and occurred_at < v_end),
    'minutes', round((
        coalesce((select sum(least(extract(epoch from (finished_at - started_at)), 1800)) from public.practice_sessions
                  where user_id = v_user and finished_at >= v_start and finished_at < v_end), 0)
      + coalesce((select sum(least(duration_ms, 120000)) / 1000.0 from public.card_review_logs
                  where user_id = v_user and reviewed_at >= v_start and reviewed_at < v_end), 0)
      + coalesce((select sum(duration_s) from public.speaking_attempts
                  where user_id = v_user and created_at >= v_start and created_at < v_end), 0)) / 60.0),
    'words_reviewed', (select count(distinct card_id) from public.card_review_logs
                       where user_id = v_user and reviewed_at >= v_start and reviewed_at < v_end),
    'exercises', (select count(*) from public.exercise_attempts where user_id = v_user and created_at >= v_start and created_at < v_end),
    'accuracy', (select case when count(*) >= 5 then round(100.0 * count(*) filter (where is_correct) / count(*)) end
                 from public.exercise_attempts where user_id = v_user and created_at >= v_start and created_at < v_end),
    'speaking_minutes', (select round(coalesce(sum(duration_s), 0) / 60.0, 1) from public.speaking_attempts
                         where user_id = v_user and created_at >= v_start and created_at < v_end),
    'texts_written', (select count(*) from public.writing_submissions where user_id = v_user and created_at >= v_start and created_at < v_end),
    'listening_exercises', (select count(*) from public.learning_evidence where user_id = v_user and skill = 'listening'
                            and occurred_at >= v_start and occurred_at < v_end),
    'conversations', (select count(*) from public.conversations where user_id = v_user and status = 'finished'
                      and finished_at >= v_start and finished_at < v_end),
    'xp', (select coalesce(sum(points), 0) from public.point_events where user_id = v_user and created_at >= v_start and created_at < v_end),
    -- Competencias que suben o bajan ≥ 3 puntos (solo si ambas medidas son fiables)
    'improved', coalesce((select json_agg(k order by (v_now->>k)::int - (v_prev->>k)::int desc) from jsonb_object_keys(v_now) k
                          where v_now->>k is not null and v_prev->>k is not null and (v_now->>k)::int - (v_prev->>k)::int >= 3), '[]'::json),
    'declined', coalesce((select json_agg(k) from jsonb_object_keys(v_now) k
                          where v_now->>k is not null and v_prev->>k is not null and (v_now->>k)::int - (v_prev->>k)::int <= -3), '[]'::json),
    -- Conceptos a trabajar: los que más han fallado esa semana
    'to_work', coalesce((select json_agg(json_build_object('concept', x.concept, 'label', x.label, 'errors', x.n) order by x.n desc)
                         from (select ev.concept, public._tr(c.i18n, 'label', c.label, public._support_lang(v_user)) as label, count(*) as n
                               from public.learning_evidence ev join public.learning_concepts c on c.key = ev.concept
                               where ev.user_id = v_user and ev.outcome < 0.5 and ev.occurred_at >= v_start and ev.occurred_at < v_end
                                 and c.category <> 'vocabulary'
                               group by ev.concept, c.label, c.i18n having count(*) >= 2
                               order by count(*) desc limit 3) x), '[]'::json));
end; $$;
revoke all on function public.get_weekly_report(int) from public, anon;
grant execute on function public.get_weekly_report(int) to authenticated;

-- ------------------------------------------------------------------ contexto breve para la IA
/**
 * Lo mínimo útil para personalizar una conversación (sin historial completo ni datos personales):
 * nivel, objetivo y los 3 conceptos con más prioridad en el Carnet d'erreurs con un ejemplo corto.
 */
create or replace function public._learner_context(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'level', (select coalesce(current_level, 'A2') from public.profiles where id = p_user),
    'goal', (select learning_goal from public.profiles where id = p_user),
    'weak', coalesce((select jsonb_agg(jsonb_build_object('concept', m.concept, 'label', c.label,
                                                          'wrong', left(m.sample->>'wrong', 60), 'right', left(m.sample->>'right', 60)))
                      from (select * from public._mistakes(p_user) where status <> 'mastered' order by priority desc limit 3) m
                      join public.learning_concepts c on c.key = m.concept), '[]'::jsonb));
$$;
revoke all on function public._learner_context(uuid) from public, anon, authenticated;
grant execute on function public._learner_context(uuid) to service_role;
