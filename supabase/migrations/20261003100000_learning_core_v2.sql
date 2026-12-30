-- =====================================================================
-- OuiOui · Migración 004: núcleo de aprendizaje v2
--
-- Solo AÑADE o AMPLÍA (idempotente, sin borrar datos):
--   · Preferencias de estudio en profiles (nuevas tarjetas/día, zona horaria, IPA)
--   · Catálogo de conceptos (learning_concepts) para unificar errores
--   · Capa común de errores y dominio (user_errors, user_skill_mastery)
--   · Motor de ejercicios: AUXILIARY_CHOICE, TRANSFORM_SENTENCE, WRITING_SHORT,
--     SPEAKING_SHORT y respuestas por grupos ("Fais une phrase")
--   · Nodos de ruta 'writing' (Écrire) y 'speaking' (Parler)
--   · Práctica libre: prioriza ejercicios no vistos y admite lotes generados por IA
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PREFERENCIAS DE ESTUDIO
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists daily_new_cards int  not null default 20;
alter table public.profiles add column if not exists timezone        text not null default 'Europe/Madrid';
alter table public.profiles add column if not exists show_ipa        boolean not null default true;
alter table public.profiles add column if not exists current_level   text;

do $$ begin
  alter table public.profiles add constraint profiles_daily_new_cards_check check (daily_new_cards between 5 and 100);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_current_level_check check (current_level in ('A2', 'B1', 'B2'));
exception when duplicate_object then null; end $$;

-- Zona horaria válida o UTC (evita errores y "días duplicados" por zona horaria)
create or replace function public._safe_tz(p_tz text)
returns text language sql stable set search_path = '' as $$
  select case when exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then p_tz else 'UTC' end;
$$;

-- Fecha local del usuario para un instante
create or replace function public._local_date(p_ts timestamptz, p_tz text)
returns date language sql stable set search_path = '' as $$
  select (p_ts at time zone public._safe_tz(p_tz))::date;
$$;

create or replace function public._user_tz(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select public._safe_tz(coalesce((select timezone from public.profiles where id = p_user), 'UTC'));
$$;

-- Preferencias editables por el usuario (único punto de escritura del perfil desde la app)
create or replace function public.update_preferences(
  p_daily_new_cards int default null,
  p_timezone text default null,
  p_show_ipa boolean default null,
  p_current_level text default null
) returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_daily_new_cards is not null and p_daily_new_cards not in (10, 20, 30, 50) then
    raise exception 'Valor de nuevas tarjetas no permitido';
  end if;
  if p_current_level is not null and p_current_level not in ('A2', 'B1', 'B2') then
    raise exception 'Nivel no válido';
  end if;
  update public.profiles set
    daily_new_cards = coalesce(p_daily_new_cards, daily_new_cards),
    timezone        = coalesce(case when p_timezone is null then null else public._safe_tz(p_timezone) end, timezone),
    show_ipa        = coalesce(p_show_ipa, show_ipa),
    current_level   = coalesce(p_current_level, current_level)
  where id = v_user;
  return (select json_build_object('daily_new_cards', daily_new_cards, 'timezone', timezone,
                                   'show_ipa', show_ipa, 'current_level', current_level)
          from public.profiles where id = v_user);
end; $$;

-- ---------------------------------------------------------------------
-- 2. CONCEPTOS (lista cerrada: la IA solo puede clasificar errores en ellos)
-- ---------------------------------------------------------------------
create table if not exists public.learning_concepts (
  key        text primary key,
  label      text not null,
  category   text not null check (category in ('grammar', 'vocabulary', 'listening', 'translation', 'writing', 'speaking')),
  topic_slug text,              -- tema de gramática recomendado para repasarlo (grammar_topics.slug)
  level      text check (level in ('A2', 'B1', 'B2'))
);

insert into public.learning_concepts (key, label, category, topic_slug, level) values
  ('pc_formation',        'Passé composé: formación',                 'grammar',    'a2-pc-formation',           'A2'),
  ('pc_auxiliaire',       'Passé composé: avoir o être',              'grammar',    'a2-pc-etre-avoir',          'A2'),
  ('pc_participe',        'Participios pasados',                      'grammar',    'a2-participes',             'A2'),
  ('pc_accord',           'Concordancia del participio',              'grammar',    'a2-pc-accord-negation',     'A2'),
  ('pc_negation',         'Negación en passé composé',                'grammar',    'a2-pc-accord-negation',     'A2'),
  ('imparfait_formation', 'Imparfait: formación',                     'grammar',    'a2-imparfait-formation',    'A2'),
  ('imparfait_usage',     'Imparfait: usos',                          'grammar',    'a2-imparfait-usages',       'A2'),
  ('pc_vs_imparfait',     'Passé composé o imparfait',                'grammar',    'a2-pc-vs-imparfait',        'A2'),
  ('pc_usages',           'Usos del passé composé',                   'grammar',    'b1-pc-usages',              'B1'),
  ('pronominaux',         'Verbos pronominales',                      'grammar',    'a2-pronominaux',            'A2'),
  ('possessifs',          'Adjetivos posesivos',                      'grammar',    'a2-possessifs',             'A2'),
  ('subjonctif',          'Subjuntivo',                               'grammar',    'b2-subjonctif',             'B2'),
  ('conditionnel_passe',  'Conditionnel passé e hipótesis',           'grammar',    'b2-conditionnel-passe',     'B2'),
  ('present',             'Presente de indicativo',                   'grammar',    null,                        'A2'),
  ('articles',            'Artículos y partitivos',                   'grammar',    null,                        'A2'),
  ('prepositions',        'Preposiciones',                            'grammar',    null,                        'A2'),
  ('genre_accord',        'Género y concordancia de adjetivos',       'grammar',    null,                        'A2'),
  ('pronoms',             'Pronombres (COD, COI, y, en)',             'grammar',    null,                        'B1'),
  ('syntaxe',             'Orden de las palabras',                    'grammar',    null,                        'A2'),
  ('connecteurs',         'Conectores y coherencia',                  'writing',    null,                        'B1'),
  ('registre',            'Registro (formal / informal)',             'writing',    null,                        'B1'),
  ('orthographe',         'Ortografía y acentos',                     'writing',    null,                        'A2'),
  ('vocabulaire',         'Vocabulario',                              'vocabulary', null,                        null),
  ('comprehension',       'Comprensión oral',                         'listening',  null,                        null),
  ('traduction',          'Traducción',                               'translation', null,                       null),
  ('expression_orale',    'Expresión oral',                           'speaking',   null,                        null)
on conflict (key) do update set label = excluded.label, category = excluded.category,
  topic_slug = excluded.topic_slug, level = excluded.level;

-- ---------------------------------------------------------------------
-- 3. CAPA COMÚN DE ERRORES Y DOMINIO
-- Alimentada por Ruta, Vocabulario, Écrire y Parler.
-- ---------------------------------------------------------------------
create table if not exists public.user_errors (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  concept       text not null references public.learning_concepts(key) on delete cascade,
  error_type    text not null check (error_type in
                  ('agreement', 'auxiliary', 'conjugation', 'tense_choice', 'spelling', 'vocabulary',
                   'word_order', 'meaning', 'preposition', 'article', 'register', 'coherence', 'other')),
  count         int  not null default 1,
  last_source   text not null check (last_source in ('path', 'practice', 'vocabulary', 'writing', 'speaking')),
  sample        jsonb,                         -- último ejemplo: {wrong, right, note}
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  primary key (user_id, concept, error_type)
);
create index if not exists user_errors_recent on public.user_errors (user_id, last_seen_at desc);

create table if not exists public.user_skill_mastery (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  concept    text not null references public.learning_concepts(key) on delete cascade,
  attempts   int  not null default 0,
  correct    int  not null default 0,
  mastery    smallint not null default 50 check (mastery between 0 and 100), -- media móvil exponencial
  updated_at timestamptz not null default now(),
  primary key (user_id, concept)
);

alter table public.learning_concepts  enable row level security;
alter table public.user_errors        enable row level security;
alter table public.user_skill_mastery enable row level security;
drop policy if exists "conceptos legibles" on public.learning_concepts;
drop policy if exists "solo el dueño" on public.user_errors;
drop policy if exists "solo el dueño" on public.user_skill_mastery;
create policy "conceptos legibles" on public.learning_concepts for select to authenticated using (true);
create policy "solo el dueño" on public.user_errors        for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.user_skill_mastery for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.learning_concepts, public.user_errors, public.user_skill_mastery from anon, authenticated;
grant select on public.learning_concepts, public.user_errors, public.user_skill_mastery to authenticated;

-- Registra un resultado sobre un concepto: actualiza el dominio y, si es un fallo, el error
create or replace function public._record_learning(
  p_user uuid, p_concept text, p_correct boolean, p_source text,
  p_error_type text default 'other', p_sample jsonb default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_concept text;
begin
  -- Concepto desconocido → se ignora (nunca se rompe el flujo por esto)
  select key into v_concept from public.learning_concepts where key = p_concept;
  if v_concept is null then return; end if;

  insert into public.user_skill_mastery as m (user_id, concept, attempts, correct, mastery)
  values (p_user, v_concept, 1, case when p_correct then 1 else 0 end, case when p_correct then 65 else 35 end)
  on conflict (user_id, concept) do update set
    attempts   = m.attempts + 1,
    correct    = m.correct + case when p_correct then 1 else 0 end,
    mastery    = round(m.mastery * 0.7 + (case when p_correct then 100 else 0 end) * 0.3),
    updated_at = now();

  if not p_correct then
    insert into public.user_errors as e (user_id, concept, error_type, last_source, sample)
    values (p_user, v_concept, coalesce(p_error_type, 'other'), p_source, p_sample)
    on conflict (user_id, concept, error_type) do update set
      count        = e.count + 1,
      last_source  = excluded.last_source,
      sample       = coalesce(excluded.sample, e.sample),
      last_seen_at = now();
  end if;
end; $$;

-- ---------------------------------------------------------------------
-- 4. MOTOR DE EJERCICIOS v2
-- ---------------------------------------------------------------------
alter table public.exercises add column if not exists concept text references public.learning_concepts(key) on delete set null;

alter table public.exercises drop constraint if exists exercises_type_check;
alter table public.exercises add constraint exercises_type_check check (type in (
  'MULTIPLE_CHOICE', 'FILL_BLANK', 'TRANSLATION_FR_ES', 'TRANSLATION_ES_FR',
  'LISTEN_MULTIPLE_CHOICE', 'LISTEN_TRANSCRIBE', 'ORDER_WORDS', 'MATCH_PAIRS',
  'CONJUGATION', 'ERROR_CORRECTION', 'READING_COMPREHENSION', 'DICTATION', 'PRONUNCIATION',
  'AUXILIARY_CHOICE', 'TRANSFORM_SENTENCE', 'WRITING_SHORT', 'SPEAKING_SHORT'));

-- "groups": lista de grupos de alternativas; la respuesta debe contener una de cada grupo
alter table public.exercises drop constraint if exists exercises_answer_check;
alter table public.exercises add constraint exercises_answer_check check (
  jsonb_typeof(answer) = 'object' and (answer ? 'index' or answer ? 'text' or answer ? 'pairs' or answer ? 'groups'));

alter table public.lesson_nodes drop constraint if exists lesson_nodes_kind_check;
alter table public.lesson_nodes add constraint lesson_nodes_kind_check check (kind in
  ('lesson', 'practice', 'story', 'grammar', 'vocabulary', 'audio', 'review', 'exam', 'challenge', 'writing', 'speaking'));

-- Temas de vocabulario sugeridos por unidad (para "Recomendado para ti")
alter table public.course_units add column if not exists vocab_topics jsonb not null default '[]';

-- Corrección v2: añade los grupos de "Fais une phrase"
create or replace function public._grade(p_ex public.exercises, p_answer jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_given text;
  v_cand  text;
  v_group jsonb;
  v_found boolean;
begin
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' then
    return 'wrong';
  end if;

  if p_ex.answer ? 'index' then
    if jsonb_typeof(p_answer->'index') <> 'number' then return 'wrong'; end if;
    return case when (p_answer->>'index')::int = (p_ex.answer->>'index')::int then 'correct' else 'wrong' end;
  end if;

  if p_ex.answer ? 'pairs' then
    if jsonb_typeof(p_answer->'pairs') <> 'array' then return 'wrong'; end if;
    return case when
      (select array_agg(v order by v) from (
         select public._normalize_answer(x->>0) || '=' || public._normalize_answer(x->>1) as v
         from jsonb_array_elements(p_answer->'pairs') x) a)
      = (select array_agg(v order by v) from (
         select public._normalize_answer(x->>0) || '=' || public._normalize_answer(x->>1) as v
         from jsonb_array_elements(p_ex.answer->'pairs') x) b)
      then 'correct' else 'wrong' end;
  end if;

  v_given := public._normalize_answer(p_answer->>'text');
  if v_given = '' then return 'wrong'; end if;

  -- Frase libre: mínimo de palabras y una alternativa de cada grupo (como palabras completas)
  if p_ex.answer ? 'groups' then
    if cardinality(string_to_array(v_given, ' ')) < coalesce((p_ex.answer->>'min_words')::int, 3) then
      return 'wrong';
    end if;
    for v_group in select * from jsonb_array_elements(p_ex.answer->'groups') loop
      select exists (
        select 1 from jsonb_array_elements_text(v_group) alt
        where ' ' || extensions.unaccent(v_given) || ' ' like '% ' || extensions.unaccent(public._normalize_answer(alt)) || ' %'
      ) into v_found;
      if not v_found then return 'wrong'; end if;
    end loop;
    return 'correct';
  end if;

  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    if public._normalize_answer(v_cand) = v_given then return 'correct'; end if;
  end loop;
  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    if extensions.unaccent(public._normalize_answer(v_cand)) = extensions.unaccent(v_given) then return 'accent'; end if;
  end loop;
  return 'wrong';
end; $$;

create or replace function public._correct_display(p_ex public.exercises)
returns text language sql stable set search_path = '' as $$
  select case
    when p_ex.answer ? 'index' then p_ex.options->>((p_ex.answer->>'index')::int)
    when p_ex.answer ? 'pairs' then
      (select string_agg((x->>0) || ' = ' || (x->>1), ' · ') from jsonb_array_elements(p_ex.answer->'pairs') x)
    when p_ex.answer ? 'groups' then coalesce(p_ex.content->>'model_answer', '')
    else p_ex.answer->>'text'
  end;
$$;

-- Concepto de un ejercicio: el suyo, el de su tema de gramática o uno por habilidad
create or replace function public._exercise_concept(p_ex public.exercises)
returns text language sql stable set search_path = '' as $$
  select coalesce(
    p_ex.concept,
    (select c.key from public.grammar_topics t join public.learning_concepts c on c.topic_slug = t.slug
      where t.id = p_ex.grammar_topic_id order by c.key limit 1),
    case p_ex.skill
      when 'vocabulary' then 'vocabulaire'
      when 'listening' then 'comprehension'
      when 'translation' then 'traduction'
      when 'speaking' then 'expression_orale'
      else null end);
$$;

-- Tipo de error probable según el tipo de ejercicio (para agrupar en "Mis errores")
create or replace function public._exercise_error_type(p_ex public.exercises)
returns text language sql immutable set search_path = '' as $$
  select case p_ex.type
    when 'AUXILIARY_CHOICE' then 'auxiliary'
    when 'CONJUGATION' then 'conjugation'
    when 'TRANSFORM_SENTENCE' then 'conjugation'
    when 'ORDER_WORDS' then 'word_order'
    when 'MATCH_PAIRS' then 'vocabulary'
    when 'TRANSLATION_FR_ES' then 'meaning'
    when 'TRANSLATION_ES_FR' then 'meaning'
    when 'DICTATION' then 'spelling'
    when 'LISTEN_TRANSCRIBE' then 'spelling'
    else 'other' end;
$$;

-- submit_answer v2: igual que antes + alimenta errores y dominio
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_grade   text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;

  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;
  if not (p_exercise_id = any (v_session.exercise_ids)) then raise exception 'El ejercicio no pertenece a la sesión'; end if;

  select * into v_ex from public.exercises where id = p_exercise_id;
  v_grade := public._grade(v_ex, p_answer);

  insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
  values (p_session_id, v_user, p_exercise_id, p_answer, v_grade <> 'wrong')
  on conflict (session_id, exercise_id) do nothing;
  if not found then raise exception 'Este ejercicio ya se respondió'; end if;

  perform public._record_learning(
    v_user, public._exercise_concept(v_ex), v_grade <> 'wrong',
    case when v_session.node_id is not null then 'path' else 'practice' end,
    public._exercise_error_type(v_ex),
    case when v_grade = 'wrong' then jsonb_build_object(
      'wrong', left(coalesce(
                 p_answer->>'text',
                 case when jsonb_typeof(p_answer->'index') = 'number'
                      then v_ex.options->>(floor((p_answer->>'index')::numeric)::int) end,
                 ''), 200),
      'right', public._correct_display(v_ex),
      'note', left(v_ex.explanation, 300)) end);

  return json_build_object(
    'correct', v_grade <> 'wrong',
    'accent_warning', v_grade = 'accent',
    'correct_answer', public._correct_display(v_ex),
    'explanation', v_ex.explanation,
    'xp', case when v_grade <> 'wrong' then v_session.xp_per_correct else 0 end
  );
end; $$;

-- start_session v2: la práctica libre prioriza ejercicios no vistos y admite lotes IA ('generated')
create or replace function public.start_session(p_node_id bigint default null, p_topic_id bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_node     public.lesson_nodes;
  v_level    text;
  v_status   text;
  v_size     int := 8;
  v_ids      bigint[];
  v_done     boolean;
  v_today    boolean;
  v_xp       int;
  v_session  uuid;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if (p_node_id is null) = (p_topic_id is null) then raise exception 'Indica un nodo o un tema'; end if;

  if p_node_id is not null then
    select * into v_node from public.lesson_nodes where id = p_node_id;
    if not found then raise exception 'Nodo no encontrado'; end if;
    if v_node.kind in ('writing', 'speaking') then raise exception 'Este nodo se completa en Écrire / Parler'; end if;

    select s.level into v_level
    from public.course_units u join public.course_sections s on s.id = u.section_id
    where u.id = v_node.unit_id;

    select pn.status into v_status from public._path_nodes(v_user, v_level) pn where pn.node_id = p_node_id;
    if v_status = 'locked' then raise exception 'Este nodo todavía está bloqueado'; end if;

    v_size := v_node.session_size;
    select array_agg(id) into v_ids from (
      select e.id from public.exercises e
      where e.node_id = p_node_id and e.status = 'approved'
        and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION')
      order by random() limit v_size) t;

    if v_ids is null and v_node.kind in ('review', 'exam', 'challenge') then
      select array_agg(id) into v_ids from (
        select e.id from public.exercises e
        join public.lesson_nodes n on n.id = e.node_id
        where n.unit_id = v_node.unit_id and n.position < v_node.position and e.status = 'approved'
          and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION')
        order by random() limit v_size) t;
    end if;

    v_done := v_status in ('completed', 'perfect');
    select exists (
      select 1 from public.practice_sessions
      where user_id = v_user and node_id = p_node_id and xp_awarded > 0 and finished_at::date = current_date
    ) into v_today;
  else
    if not exists (select 1 from public.grammar_topics where id = p_topic_id) then
      raise exception 'Tema no encontrado';
    end if;
    -- Primero los no vistos (o no vistos en 14 días), después los fallados, luego el resto
    select array_agg(id) into v_ids from (
      select e.id from public.exercises e
      left join lateral (
        select max(a.created_at) as last_seen, bool_or(not a.is_correct) as failed
        from public.exercise_attempts a where a.user_id = v_user and a.exercise_id = e.id
      ) h on true
      where e.grammar_topic_id = p_topic_id and e.status in ('approved', 'generated')
        and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION')
      order by
        case when h.last_seen is null or h.last_seen < now() - interval '14 days' then 0
             when h.failed then 1 else 2 end,
        random()
      limit v_size) t;

    v_done := exists (select 1 from public.practice_sessions
                      where user_id = v_user and grammar_topic_id = p_topic_id and finished_at is not null);
    select exists (
      select 1 from public.practice_sessions
      where user_id = v_user and grammar_topic_id = p_topic_id and xp_awarded > 0 and finished_at::date = current_date
    ) into v_today;
  end if;

  if v_ids is null then raise exception 'Este contenido todavía no tiene ejercicios'; end if;

  v_xp := case when not v_done then 2 when v_today then 0 else 1 end;

  insert into public.practice_sessions (user_id, node_id, grammar_topic_id, exercise_ids, xp_per_correct)
  values (v_user, p_node_id, p_topic_id, v_ids, v_xp)
  returning id into v_session;

  if p_node_id is not null then
    insert into public.user_node_progress (user_id, node_id, status)
    values (v_user, p_node_id, 'in_progress')
    on conflict (user_id, node_id) do update set last_attempt_at = now();
  end if;

  return json_build_object(
    'session_id', v_session,
    'xp_per_correct', v_xp,
    'exercises', (
      select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
      from public.exercises e where e.id = any (v_ids))
  );
end; $$;

-- Cuántos ejercicios de un tema le quedan por ver al usuario ("Pratiquer plus")
create or replace function public.get_topic_practice_status(p_topic_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'total', count(*),
      'generated', count(*) filter (where e.status = 'generated'),
      'unseen', count(*) filter (where not exists (
        select 1 from public.exercise_attempts a
        where a.user_id = v_user and a.exercise_id = e.id and a.created_at > now() - interval '14 days')))
    from public.exercises e
    where e.grammar_topic_id = p_topic_id and e.status in ('approved', 'generated')
      and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION'));
end; $$;

-- ---------------------------------------------------------------------
-- 5. NODOS DE ACTIVIDAD (Écrire / Parler en la ruta)
-- Se completan desde el servidor cuando existe una entrega válida.
-- ---------------------------------------------------------------------
create or replace function public._complete_activity_node(p_user uuid, p_node_id bigint, p_mastery int default 70)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_node   public.lesson_nodes;
  v_level  text;
  v_status text;
  v_prev   public.user_node_progress;
  v_xp     int := 0;
  v_next   bigint;
begin
  select * into v_node from public.lesson_nodes where id = p_node_id;
  if not found or v_node.kind not in ('writing', 'speaking') then return null; end if;

  select s.level into v_level
  from public.course_units u join public.course_sections s on s.id = u.section_id where u.id = v_node.unit_id;
  select pn.status into v_status from public._path_nodes(p_user, v_level) pn where pn.node_id = p_node_id;
  if v_status = 'locked' then return null; end if;

  select * into v_prev from public.user_node_progress where user_id = p_user and node_id = p_node_id;
  if v_prev.first_completed_at is null then v_xp := 10; end if;

  insert into public.user_node_progress as p
    (user_id, node_id, status, best_score, best_total, mastery, attempts, first_completed_at, last_attempt_at)
  values (p_user, p_node_id, 'completed', 1, 1, least(greatest(p_mastery, 0), 100), 1, now(), now())
  on conflict (user_id, node_id) do update set
    status             = case when p.status = 'perfect' then 'perfect' else 'completed' end,
    mastery            = greatest(p.mastery, excluded.mastery),
    attempts           = p.attempts + 1,
    first_completed_at = coalesce(p.first_completed_at, now()),
    last_attempt_at    = now();

  if v_xp > 0 then
    insert into public.point_events (user_id, lesson_id, source, points) values (p_user, null, 'node', v_xp);
    update public.profiles set total_points = total_points + v_xp where id = p_user;
  end if;

  select pn.node_id into v_next from public._path_nodes(p_user, v_level) pn
  where pn.status in ('available', 'in_progress') order by pn.rn limit 1;

  return json_build_object('node_id', p_node_id, 'xp_awarded', v_xp, 'next_node_id', v_next);
end; $$;

-- ---------------------------------------------------------------------
-- 6. PERMISOS
-- ---------------------------------------------------------------------
revoke execute on function public._safe_tz(text)                                         from public, anon, authenticated;
revoke execute on function public._local_date(timestamptz, text)                         from public, anon, authenticated;
revoke execute on function public._user_tz(uuid)                                         from public, anon, authenticated;
revoke execute on function public._record_learning(uuid, text, boolean, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public._exercise_concept(public.exercises)                    from public, anon, authenticated;
revoke execute on function public._exercise_error_type(public.exercises)                 from public, anon, authenticated;
revoke execute on function public._complete_activity_node(uuid, bigint, int)             from public, anon, authenticated;
revoke execute on function public._grade(public.exercises, jsonb)                        from public, anon, authenticated;
revoke execute on function public._correct_display(public.exercises)                     from public, anon, authenticated;

-- Las Edge Functions (service_role) registran aprendizaje y completan nodos de actividad
grant execute on function public._record_learning(uuid, text, boolean, text, text, jsonb) to service_role;
grant execute on function public._complete_activity_node(uuid, bigint, int)             to service_role;

revoke execute on function public.update_preferences(int, text, boolean, text)   from public, anon;
revoke execute on function public.get_topic_practice_status(bigint)              from public, anon;
revoke execute on function public.submit_answer(uuid, bigint, jsonb)             from public, anon;
revoke execute on function public.start_session(bigint, bigint)                  from public, anon;
grant execute on function public.update_preferences(int, text, boolean, text)   to authenticated;
grant execute on function public.get_topic_practice_status(bigint)               to authenticated;
grant execute on function public.submit_answer(uuid, bigint, jsonb)              to authenticated;
grant execute on function public.start_session(bigint, bigint)                   to authenticated;
