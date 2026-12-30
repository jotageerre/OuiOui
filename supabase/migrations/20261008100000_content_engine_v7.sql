-- =====================================================================
-- OuiOui v7 · Motor de contenido: estructuras, respuestas flexibles, emparejar con detalle,
-- logros por evidencias, Défi du jour y resultados de misión más precisos.
--
-- Todo es GENÉRICO (no hay lógica de una unidad concreta): las unidades declaran sus datos en
-- supabase/content/units/*.mjs y el generador los convierte en filas.
--
--   learning_structures   estructuras («tu dois + infinitif») y errores típicos («tu dois de + inf.»)
--                         detectados con expresiones regulares, sin IA. Los usan la corrección de
--                         ejercicios, Écrire, Parler, las misiones y los logros.
--   exercises.answer.flex respuestas con varias soluciones válidas (estructura + contenido)
--   groups con «raíz*»     «pratiqu*» acepta pratique, pratiquer, pratiquez…
--   MATCH_PAIRS            resultado por pareja y evidencia parcial (3 de 4 = 0,75)
--   learning_evidence.structures  estructuras bien usadas en cada evidencia
--   achievements.scope     logros de aprendizaje por familia de conceptos
--   Défi du jour           una consigna oral corta al día (XP + racha existentes, sin moneda nueva)
-- Idempotente; no borra datos ni progreso.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ familias de conceptos
alter table public.learning_concepts add column if not exists family text;

-- ------------------------------------------------------------------ estructuras
create table if not exists public.learning_structures (
  key       text primary key check (key ~ '^[a-z0-9_]+$'),
  family    text not null,
  concept   text not null references public.learning_concepts(key) on delete cascade,
  kind      text not null check (kind in ('structure', 'error')),
  level     text not null check (level in ('A2', 'B1', 'B2')),
  pattern   text not null,             -- expresión regular (ARE de Postgres) sobre el texto normalizado
  label     text not null,             -- estructura: «tu dois + infinitif» · error: «devoir + de + infinitif»
  fix       text,                      -- error: forma correcta de ejemplo
  note      text,                      -- error: explicación breve (lengua de apoyo base: español)
  examples  jsonb not null default '{}'::jsonb,   -- {"match": [...], "no_match": [...]} (los comprueban los tests)
  position  int not null default 0,
  i18n      jsonb not null default '{}'::jsonb,
  check (kind = 'structure' or fix is not null)
);
create index if not exists learning_structures_family on public.learning_structures (family, kind, position);
alter table public.learning_structures enable row level security;
revoke all on public.learning_structures from anon, authenticated;   -- solo el servidor la usa

/** Texto normalizado para detectar estructuras: minúsculas, sin acentos, apóstrofos rectos, espacios simples. */
create or replace function public._structure_text(p_text text)
returns text language sql stable set search_path = '' as $$
  select ' ' || btrim(regexp_replace(translate(lower(extensions.unaccent(coalesce(p_text, ''))), '’‘`´', ''''''''''), '\s+', ' ', 'g')) || ' ';
$$;

/** Estructuras y errores presentes en un texto (opcionalmente de una familia). */
create or replace function public._detect_structures(p_text text, p_family text default null)
returns table (key text, concept text, kind text, level text, match text)
language sql stable set search_path = '' as $$
  select s.key, s.concept, s.kind, s.level, btrim((regexp_match(t.x, '(' || s.pattern || ')'))[1])
  from public.learning_structures s
  cross join (select public._structure_text(p_text) as x) t
  where (p_family is null or s.family = p_family) and t.x ~ s.pattern
  order by s.kind desc, s.position, s.key;
$$;

/** Análisis listo para mostrar: estructuras usadas e incidencias (con la forma correcta), en la lengua de apoyo. */
create or replace function public._analyze_structures(p_text text, p_lang text default 'es')
returns jsonb language sql stable set search_path = '' as $$
  with d as (select * from public._detect_structures(p_text))
  select jsonb_build_object(
    'used', coalesce((select jsonb_agg(jsonb_build_object('key', d.key, 'concept', d.concept,
                        'label', public._tr(s.i18n, 'label', s.label, p_lang)) order by s.position)
                      from d join public.learning_structures s on s.key = d.key where d.kind = 'structure'), '[]'::jsonb),
    'issues', coalesce((select jsonb_agg(jsonb_build_object('key', d.key, 'concept', d.concept, 'wrong', d.match,
                          'right', s.fix, 'label', public._tr(s.i18n, 'label', s.label, p_lang),
                          'note', public._tr(s.i18n, 'note', s.note, p_lang)) order by s.position)
                        from d join public.learning_structures s on s.key = d.key where d.kind = 'error'), '[]'::jsonb));
$$;

revoke all on function public._structure_text(text), public._detect_structures(text, text), public._analyze_structures(text, text)
  from public, anon, authenticated;
grant execute on function public._analyze_structures(text, text) to service_role;

-- ------------------------------------------------------------------ corrección: grupos con raíces («pratiqu*»)
/** ¿Aparece la alternativa como palabra(s) completa(s)? «raíz*» acepta cualquier terminación. */
create or replace function public._has_phrase(p_text text, p_alt text)
returns boolean language sql stable set search_path = '' as $$
  select case
    when right(btrim(p_alt), 1) = '*' then
      ' ' || extensions.unaccent(public._normalize_answer(p_text)) || ' '
        ~ ('(^| )' || regexp_replace(extensions.unaccent(public._normalize_answer(rtrim(btrim(p_alt), '*'))), '([.^$+?()\[\]{}|\\-])', '\\\1', 'g')
           || '[[:alnum:]]*( |$)')
    else ' ' || extensions.unaccent(public._normalize_answer(p_text)) || ' '
           like '% ' || extensions.unaccent(public._normalize_answer(p_alt)) || ' %'
  end;
$$;
revoke all on function public._has_phrase(text, text) from public, anon, authenticated;

create or replace function public._grade(p_ex public.exercises, p_answer jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_given text;
  v_cand  text;
  v_group jsonb;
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

  -- Frase libre: mínimo de palabras y una alternativa de cada grupo (palabras completas o «raíz*»)
  if p_ex.answer ? 'groups' then
    if cardinality(string_to_array(v_given, ' ')) < coalesce((p_ex.answer->>'min_words')::int, 3) then
      return 'wrong';
    end if;
    for v_group in select * from jsonb_array_elements(p_ex.answer->'groups') loop
      if not exists (select 1 from jsonb_array_elements_text(v_group) alt where public._has_phrase(v_given, alt)) then
        return 'wrong';
      end if;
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

-- ------------------------------------------------------------------ corrección: equivalencias + estructuras + flex
-- La lógica de equivalencias v5 pasa a _grade_detail_base (sin cambios); _grade_detail añade:
--   · incidencias de estructura (p. ej. «tu dois de pratiquer»): anulan una frase libre (groups/flex)
--   · respuesta flexible (answer.flex): varias soluciones válidas sin enumerarlas todas
--       {"structures": [claves, basta una], "contains": [[alternativas], …], "min_words": n}
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = '_grade_detail_base') then
    alter function public._grade_detail(public.exercises, jsonb) rename to _grade_detail_base;
  end if;
end $$;
revoke all on function public._grade_detail_base(public.exercises, jsonb) from public, anon, authenticated;

create or replace function public._grade_detail(p_ex public.exercises, p_answer jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  d        jsonb := public._grade_detail_base(p_ex, p_answer);
  v_text   text;
  v_issues jsonb := '[]'::jsonb;
  v_used   text[] := '{}';
  v_flex   jsonb := p_ex.answer->'flex';
  v_words  int;
  v_ok     boolean;
  v_group  jsonb;
begin
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' or coalesce(p_answer->>'text', '') = ''
     or p_ex.type = 'TRANSLATION_FR_ES' then
    return d;
  end if;
  v_text := p_answer->>'text';
  select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'concept', x.concept, 'wrong', x.match)), '[]'::jsonb)
  into v_issues from public._detect_structures(v_text) x where x.kind = 'error';
  select coalesce(array_agg(x.key), '{}') into v_used from public._detect_structures(v_text) x where x.kind = 'structure';
  d := d || jsonb_build_object('issues', v_issues, 'structures', to_jsonb(v_used));

  -- Una frase libre con un error de estructura no vale aunque contenga las palabras pedidas
  if d->>'grade' <> 'wrong' and jsonb_array_length(v_issues) > 0 and (p_ex.answer ? 'groups' or v_flex is not null) then
    return d || jsonb_build_object('grade', 'wrong', 'matched', null, 'equivalent', false);
  end if;

  -- Respuesta flexible: estructura pedida + contenido, sin errores de estructura
  if d->>'grade' = 'wrong' and v_flex is not null and jsonb_array_length(v_issues) = 0 then
    v_words := cardinality(string_to_array(public._normalize_answer(v_text), ' '));
    v_ok := v_words >= coalesce((v_flex->>'min_words')::int, 2);
    if v_ok and jsonb_array_length(coalesce(v_flex->'structures', '[]'::jsonb)) > 0 then
      v_ok := exists (select 1 from jsonb_array_elements_text(v_flex->'structures') k where k = any (v_used));
    end if;
    if v_ok then
      for v_group in select * from jsonb_array_elements(coalesce(v_flex->'contains', '[]'::jsonb)) loop
        if not exists (select 1 from jsonb_array_elements_text(v_group) alt where public._has_phrase(v_text, alt)) then
          v_ok := false;
          exit;
        end if;
      end loop;
    end if;
    if v_ok then
      return d || jsonb_build_object('grade', 'correct', 'matched', null, 'equivalent', true, 'via', 'flex');
    end if;
  end if;
  return d;
end; $$;
revoke all on function public._grade_detail(public.exercises, jsonb) from public, anon, authenticated;

create or replace function public._grade_final(p_ex public.exercises, p_answer jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  d jsonb := public._grade_detail(p_ex, p_answer);
  v_policy text := public._accent_policy(p_ex);
  v_grade text := d->>'grade';
  v_matched text := d->>'matched';
begin
  if v_grade = 'accent' and v_matched is null then v_matched := public._accent_match(p_ex, p_answer); end if;
  return jsonb_build_object(
    'correct', v_grade = 'correct' or (v_grade = 'accent' and v_policy <> 'strict'),
    'accent_warning', v_grade = 'accent' and v_policy = 'warn',
    'accent_error', v_grade = 'accent' and v_policy = 'strict',
    'matched', case when v_grade = 'accent' or (d->>'equivalent')::boolean then v_matched end,
    'equivalent', coalesce((d->>'equivalent')::boolean, false) and v_grade = 'correct',
    'via', d->>'via',
    'issues', coalesce(d->'issues', '[]'::jsonb),
    'structures', coalesce(d->'structures', '[]'::jsonb));
end; $$;

/** Emparejar: resultado de cada pareja que formó el alumno (y la pareja correcta de su elemento izquierdo). */
create or replace function public._pair_results(p_ex public.exercises, p_answer jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'left', x->>0, 'right', x->>1,
           'correct', exists (select 1 from jsonb_array_elements(p_ex.answer->'pairs') y
                              where public._normalize_answer(y->>0) = public._normalize_answer(x->>0)
                                and public._normalize_answer(y->>1) = public._normalize_answer(x->>1)),
           'expected', (select y->>1 from jsonb_array_elements(p_ex.answer->'pairs') y
                        where public._normalize_answer(y->>0) = public._normalize_answer(x->>0) limit 1))), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_answer->'pairs') = 'array' then p_answer->'pairs' else '[]'::jsonb end) x
  where p_ex.answer ? 'pairs';
$$;
revoke all on function public._pair_results(public.exercises, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------------ submit_answer v7
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_res     jsonb;
  v_correct boolean;
  v_hearts  int;
  v_pairs   jsonb;
  v_issue   jsonb;
  v_lang    text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' or length(p_answer::text) > 4000 then
    raise exception 'Respuesta no válida';
  end if;

  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user for update;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;
  if not (p_exercise_id = any (v_session.exercise_ids)) then raise exception 'El ejercicio no pertenece a la sesión'; end if;

  v_lang := public._support_lang(v_user);
  select * into v_ex from public.exercises where id = p_exercise_id;
  -- Mismo idioma que el enunciado que vio el usuario: respuestas, explicación y solución
  v_ex := public._localize_exercise(v_ex, v_lang);
  v_res := public._grade_final(v_ex, p_answer);
  v_correct := (v_res->>'correct')::boolean;
  v_pairs := public._pair_results(v_ex, p_answer);
  v_issue := v_res->'issues'->0;

  insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
  values (p_session_id, v_user, p_exercise_id, p_answer, v_correct)
  on conflict (session_id, exercise_id) do nothing;
  if not found then raise exception 'Este ejercicio ya se respondió'; end if;

  -- El fallo se anota en el concepto más preciso: el del error de estructura detectado, si lo hay
  perform public._record_learning(
    v_user, coalesce(case when not v_correct then v_issue->>'concept' end, public._exercise_concept(v_ex)), v_correct,
    case when v_session.node_id is not null then 'path' else 'practice' end,
    case when (v_res->>'accent_error')::boolean then 'spelling' else public._exercise_error_type(v_ex) end,
    case when not v_correct then jsonb_build_object(
      'wrong', left(coalesce(
                 v_issue->>'wrong',
                 p_answer->>'text',
                 case when jsonb_typeof(p_answer->'index') = 'number'
                      then v_ex.options->>(floor((p_answer->>'index')::numeric)::int) end,
                 (select string_agg((p->>'left') || ' = ' || (p->>'right'), ' · ') from jsonb_array_elements(v_pairs) p
                  where not (p->>'correct')::boolean),
                 ''), 200),
      'right', coalesce((select s.fix from public.learning_structures s where s.key = v_issue->>'key'), public._correct_display(v_ex)),
      'note', left(coalesce((select public._tr(s.i18n, 'note', s.note, v_lang) from public.learning_structures s where s.key = v_issue->>'key'),
                            v_ex.explanation), 300)) end);

  if not v_correct and v_session.competitive then
    v_hearts := public._lose_heart(v_user, p_session_id::text);
    update public.practice_sessions set hearts_lost = hearts_lost + 1 where id = p_session_id;
  else
    v_hearts := (public._regen_hearts(v_user)).hearts;
  end if;

  return json_build_object(
    'correct', v_correct,
    'accent_warning', (v_res->>'accent_warning')::boolean,
    'accent_error', (v_res->>'accent_error')::boolean,
    'matched', v_res->>'matched',
    'equivalent', (v_res->>'equivalent')::boolean,
    'flexible', v_res->>'via' = 'flex',
    'correct_answer', public._correct_display(v_ex),
    'explanation', v_ex.explanation,
    -- Errores de estructura detectados (con la forma correcta) y estructuras bien usadas
    'issues', (select coalesce(jsonb_agg(jsonb_build_object('wrong', i->>'wrong', 'right', s.fix,
                 'label', public._tr(s.i18n, 'label', s.label, v_lang), 'note', public._tr(s.i18n, 'note', s.note, v_lang))), '[]'::jsonb)
               from jsonb_array_elements(v_res->'issues') i join public.learning_structures s on s.key = i->>'key'),
    'structures', (select coalesce(jsonb_agg(public._tr(s.i18n, 'label', s.label, v_lang) order by s.position), '[]'::jsonb)
                   from public.learning_structures s where v_res->'structures' ? s.key),
    'pair_results', case when v_ex.answer ? 'pairs' then v_pairs end,
    'xp', case when v_correct then v_session.xp_per_correct else 0 end,
    'hearts', v_hearts,
    'heart_lost', not v_correct and v_session.competitive,
    'out_of_hearts', v_session.competitive and v_hearts <= 0
  );
end; $$;
revoke execute on function public.submit_answer(uuid, bigint, jsonb) from public, anon;
grant execute on function public.submit_answer(uuid, bigint, jsonb) to authenticated;

-- ------------------------------------------------------------------ evidencias v7
alter table public.learning_evidence add column if not exists structures text[];

/**
 * Respuesta a un ejercicio. Emparejar cuenta la proporción de parejas acertadas (3 de 4 = 0,75);
 * una transformación también es producción escrita (peso 0,5); un texto correcto guarda las estructuras usadas.
 */
create or replace function public._evidence_from_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e        public.exercises;
  k        text;
  v_src    text;
  v_out    real;
  v_struct text[];
begin
  select * into e from public.exercises where id = new.exercise_id;
  if not found or e.type in ('SPEAKING_SHORT', 'PRONUNCIATION') then return new; end if;
  select coalesce(ps.kind, 'practice') into k from public.practice_sessions ps where ps.id = new.session_id;
  v_src := case when k in ('path', 'practice', 'review', 'heart_recovery', 'mission', 'content', 'story') then k else 'practice' end;
  v_out := case when new.is_correct then 1 else 0 end;
  if e.answer ? 'pairs' and not new.is_correct and jsonb_array_length(e.answer->'pairs') > 0 then
    v_out := (select count(*) filter (where (p->>'correct')::boolean)::real / jsonb_array_length(e.answer->'pairs')
              from jsonb_array_elements(public._pair_results(e, new.answer)) p);
  end if;
  if new.is_correct and coalesce(new.answer->>'text', '') <> '' then
    select array_agg(d.key) into v_struct from public._detect_structures(new.answer->>'text') d where d.kind = 'structure';
  end if;

  insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, difficulty, structures, ref_table, ref_id)
  values (new.user_id, new.created_at, v_src, public._exercise_skill(e), public._exercise_concept(e), coalesce(v_out, 0), e.difficulty,
          v_struct, 'exercise_attempts', new.id::text)
  on conflict do nothing;
  if e.type = 'TRANSFORM_SENTENCE' and public._exercise_skill(e) <> 'writing' then
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, difficulty, ref_table, ref_id)
    values (new.user_id, new.created_at, v_src, 'writing', public._exercise_concept(e), coalesce(v_out, 0), 0.5, e.difficulty,
            'exercise_attempts', new.id::text)
    on conflict do nothing;
  end if;
  return new;
end; $$;

/**
 * Estructuras de un texto producido (Écrire o Parler) → evidencias y errores, sin IA:
 *   · cada estructura bien usada (máx. 3) = acierto de su concepto (gramática, peso 0,5)
 *   · cada error de estructura = fallo de su concepto + entrada en el Carnet d'erreurs
 *     (salvo que la IA ya haya anotado ese concepto en esta misma corrección)
 * Devuelve las estructuras usadas.
 */
create or replace function public._evidence_from_structures(p_user uuid, p_at timestamptz, p_source text, p_text text,
                                                           p_ref_table text, p_ref_id text, p_ai_concepts text[])
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  r        record;
  v_used   text[] := '{}';
  v_n      int := 0;
begin
  for r in select d.*, s.fix, s.note from public._detect_structures(p_text) d join public.learning_structures s on s.key = d.key loop
    if r.kind = 'structure' then
      v_used := v_used || r.key;
      v_n := v_n + 1;
      if v_n <= 3 then
        insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, structures, ref_table, ref_id)
        values (p_user, p_at, p_source, 'grammar', r.concept, 1, 0.5, array[r.key], p_ref_table, p_ref_id || '#' || r.key)
        on conflict do nothing;
      end if;
    else
      insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, ref_table, ref_id)
      values (p_user, p_at, p_source, 'grammar', r.concept, 0, 1, p_ref_table, p_ref_id || '#' || r.key)
      on conflict do nothing;
      if found and not (r.concept = any (coalesce(p_ai_concepts, '{}'))) then
        perform public._record_learning(p_user, r.concept, false, p_source, 'other',
          jsonb_build_object('wrong', r.match, 'right', r.fix, 'note', r.note));
      end if;
    end if;
  end loop;
  return v_used;
end; $$;
revoke all on function public._evidence_from_structures(uuid, timestamptz, text, text, text, text, text[]) from public, anon, authenticated;

create or replace function public._evidence_from_writing()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_text   text;
  v_struct text[];
begin
  select text into v_text from public.writing_submissions where id = new.submission_id;
  v_struct := public._evidence_from_structures(new.user_id, new.created_at, 'writing', v_text, 'writing_evaluations',
                new.submission_id::text,
                array(select e->>'concept' from jsonb_array_elements(coalesce(new.result->'errors', '[]'::jsonb)) e where e->>'concept' is not null));
  insert into public.learning_evidence (user_id, occurred_at, source, skill, outcome, weight, structures, ref_table, ref_id)
  values (new.user_id, new.created_at, 'writing', 'writing', new.overall_score / 100.0, 3, nullif(v_struct, '{}'), 'writing_evaluations', new.submission_id::text),
         (new.user_id, new.created_at, 'writing', 'grammar', new.grammar / 100.0, 2, null, 'writing_evaluations', new.submission_id::text),
         (new.user_id, new.created_at, 'writing', 'vocabulary', new.vocabulary / 100.0, 1, null, 'writing_evaluations', new.submission_id::text)
  on conflict do nothing;
  return new;
end; $$;

create or replace function public._evidence_from_speaking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ev        jsonb := new.evaluation;
  v_concept text;
  v_kind    text;
  v_struct  text[];
begin
  select concept, kind into v_concept, v_kind from public.speaking_prompts where id = new.prompt_id;
  if new.word_match is not null then
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, duration_ms, ref_table, ref_id)
    values (new.user_id, new.created_at, 'pronunciation', 'pronunciation', null, least(greatest(new.word_match, 0), 100) / 100.0,
            round(coalesce(new.duration_s, 0) * 1000)::int, 'speaking_attempts', new.id::text)
    on conflict do nothing;
  end if;
  -- Respuesta libre: estructuras de la transcripción (repetir una frase no es producción propia)
  if tg_op = 'INSERT' and v_kind <> 'repeat' and coalesce(new.transcript, '') <> '' then
    v_struct := public._evidence_from_structures(new.user_id, new.created_at, 'speaking', new.transcript, 'speaking_attempts', new.id::text,
                  array(select e->>'concept' from jsonb_array_elements(coalesce(ev->'errors', '[]'::jsonb)) e where e->>'concept' is not null));
  end if;
  if ev is not null and jsonb_typeof(ev->'task_completion') = 'number' then
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, duration_ms, structures, ref_table, ref_id)
    values (new.user_id, new.created_at, 'speaking', 'speaking', v_concept,
            ((ev->>'task_completion')::numeric + coalesce((ev->>'grammar')::numeric, 0) + coalesce((ev->>'vocabulary')::numeric, 0)) / 300.0,
            2, round(coalesce(new.duration_s, 0) * 1000)::int, nullif(v_struct, '{}'), 'speaking_attempts', new.id::text)
    on conflict do nothing;
  end if;
  return new;
end; $$;
revoke all on function public._evidence_from_attempt(), public._evidence_from_writing(), public._evidence_from_speaking() from public, anon, authenticated;

-- ------------------------------------------------------------------ logros de aprendizaje
-- family_correct     aciertos (ejercicios y estructuras bien usadas) en conceptos de la familia `scope`
-- family_structures  estructuras distintas de la familia usadas correctamente
-- family_speaking    actividades orales evaluadas de la familia (consigna de la familia o estructura usada)
alter table public.achievements add column if not exists scope text;
alter table public.achievements drop constraint if exists achievements_kind_check;
alter table public.achievements add constraint achievements_kind_check
  check (kind in ('points', 'sections', 'weekly_points', 'family_correct', 'family_structures', 'family_speaking'));
alter table public.achievements drop constraint if exists achievements_scope_check;
alter table public.achievements add constraint achievements_scope_check
  check ((kind like 'family\_%') = (scope is not null));

create or replace function public._achievement_progress(p_user uuid, p_kind text, p_scope text)
returns int language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'family_correct' then (
      select count(*)::int from public.learning_evidence e join public.learning_concepts c on c.key = e.concept
      where e.user_id = p_user and c.family = p_scope and e.outcome >= 0.99)
    when 'family_structures' then (
      select count(distinct k)::int from public.learning_evidence e cross join lateral unnest(e.structures) k
      join public.learning_structures s on s.key = k and s.kind = 'structure'
      where e.user_id = p_user and s.family = p_scope)
    when 'family_speaking' then (
      select count(*)::int from public.learning_evidence e left join public.learning_concepts c on c.key = e.concept
      where e.user_id = p_user and e.skill = 'speaking' and e.source <> 'pronunciation'
        and (c.family = p_scope or exists (select 1 from unnest(e.structures) k join public.learning_structures s on s.key = k
                                           where s.family = p_scope)))
    else 0 end;
$$;
revoke all on function public._achievement_progress(uuid, text, text) from public, anon, authenticated;

create or replace function public._award_achievements(p_user uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_new json;
begin
  with stats as (
    select
      (select total_points from public.profiles where id = p_user) as points,
      (select count(*) from public.lesson_progress where user_id = p_user)
        + (select count(*) from public.user_node_progress where user_id = p_user and status in ('completed', 'perfect')) as sections,
      (select coalesce(sum(points), 0) from public.point_events
        where user_id = p_user and created_at >= date_trunc('week', now())) as weekly_points
  ), unlocked as (
    insert into public.user_achievements (user_id, achievement_id)
    select p_user, a.id
    from public.achievements a, stats s
    where not exists (select 1 from public.user_achievements ua where ua.user_id = p_user and ua.achievement_id = a.id)
      and case a.kind
            when 'points'        then s.points
            when 'sections'      then s.sections
            when 'weekly_points' then s.weekly_points
            else public._achievement_progress(p_user, a.kind, a.scope)
          end >= a.threshold
    on conflict do nothing
    returning achievement_id
  )
  select coalesce(json_agg(json_build_object('id', a.id, 'title', a.title,
           'description', public._tr(a.i18n, 'description', a.description, public._support_lang(p_user)),
           'icon', a.icon, 'kind', a.kind, 'threshold', a.threshold)), '[]'::json) into v_new
  from public.achievements a
  join unlocked u on u.achievement_id = a.id;
  return v_new;
end; $$;
revoke all on function public._award_achievements(uuid) from public, anon, authenticated;

/** Logros nuevos + sus gemas (como al terminar una sesión). Para Écrire, Parler, misiones y el reto diario. */
create or replace function public._grant_new_achievements(p_user uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_new json := public._award_achievements(p_user);
  a     json;
begin
  for a in select * from json_array_elements(v_new) loop
    perform public._award_gems(p_user, public._cfg_int('gems_achievement', 5), 'achievement', a->>'id');
  end loop;
  return v_new;
end; $$;
revoke all on function public._grant_new_achievements(uuid) from public, anon, authenticated;
grant execute on function public._grant_new_achievements(uuid) to service_role;

-- ------------------------------------------------------------------ Défi du jour
-- Una consigna oral corta al día (speaking_prompts.category = 'defi'), igual para todo el día y
-- del nivel del alumno. Completarlo da XP una vez al día (fuente 'challenge'), que cuenta para la racha.
create or replace function public._daily_challenge(p_user uuid)
returns public.speaking_prompts language sql stable security definer set search_path = '' as $$
  with me as (select coalesce(current_level, 'A2') as lvl, public._local_date(now(), public._user_tz(p_user))::text as day
              from public.profiles where id = p_user)
  select p.* from public.speaking_prompts p cross join me
  where p.category = 'defi' and p.level <= me.lvl and public._has_lang(p.i18n, public._support_lang(p_user))
  order by (p.level = me.lvl) desc, md5(me.day || p.slug)
  limit 1;
$$;
revoke all on function public._daily_challenge(uuid) from public, anon, authenticated;

create or replace function public._challenge_json(p_user uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  c     public.speaking_prompts := public._daily_challenge(p_user);
  v_tz  text := public._user_tz(p_user);
begin
  if c.id is null then return null; end if;
  return json_build_object(
    'prompt_id', c.id, 'prompt_fr', c.prompt_fr, 'level', c.level,
    'instruction', public._tr(c.i18n, 'instruction_es', c.instruction_es, public._support_lang(p_user)),
    'xp', public._cfg_int('challenge_xp', 15),
    'done', exists (select 1 from public.point_events pe where pe.user_id = p_user and pe.source = 'challenge'
                    and public._local_date(pe.created_at, v_tz) = public._local_date(now(), v_tz)));
end; $$;
revoke all on function public._challenge_json(uuid) from public, anon, authenticated;

create or replace function public.get_daily_challenge()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  return public._challenge_json(auth.uid());
end; $$;
revoke all on function public.get_daily_challenge() from public, anon;
grant execute on function public.get_daily_challenge() to authenticated;

/**
 * Lo llama evaluate-speaking tras guardar una grabación: si es el reto de hoy y hay una respuesta
 * transcrita, da su XP (una vez al día) y actualiza racha y objetivo. Devuelve el XP ganado.
 */
create or replace function public._complete_daily_challenge(p_user uuid, p_attempt_id bigint)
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
revoke all on function public._complete_daily_challenge(uuid, bigint) from public, anon, authenticated;
grant execute on function public._complete_daily_challenge(uuid, bigint) to service_role;

insert into public.game_config (key, value) values ('challenge_xp', '15') on conflict (key) do nothing;

-- Las consignas del reto no salen en las listas de Parler
update public.speaking_prompts set listed = false where category = 'defi' and listed;

-- ------------------------------------------------------------------ Inicio: reto del día y consignas visibles
create or replace function public.get_home()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_streak record;
  v_levels json;
  v_level  text;
  v_plan   json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_streak from public._streak(v_user);
  v_levels := public.get_home_summary();
  v_level := coalesce(
    (select current_level from public.profiles where id = v_user),
    (select x->>'level' from json_array_elements(v_levels) x
     where x->>'last_activity' is not null order by x->>'last_activity' desc limit 1),
    'A2');
  v_plan := public.get_review_plan();

  return json_build_object(
    'username', (select username from public.profiles where id = v_user),
    'xp', (select total_points from public.profiles where id = v_user),
    'streak', v_streak.current_streak,
    'best_streak', v_streak.best_streak,
    'current_level', v_level,
    'levels', v_levels,
    'review', public.get_review_counts(),
    'learning_goal', (select learning_goal from public.profiles where id = v_user),
    -- Resumen del «Repaso de hoy» (el detalle está en la pestaña Repasar)
    'review_plan', json_build_object('estimated_minutes', v_plan->'estimated_minutes', 'total_items', v_plan->'total_items',
                                     'sections', json_array_length(v_plan->'sections')),
    'challenge', public._challenge_json(v_user),
    -- Solo consignas de las listas (las de misiones, laboratorio y reto tienen su propio sitio)
    'writing', (select json_build_object('id', p.id, 'title', p.title, 'level', p.level)
                from public.writing_prompts p
                where p.level = v_level and p.listed
                  and not exists (select 1 from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id
                                  and s.created_at > now() - interval '7 days')
                order by (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id), p.id
                limit 1),
    'speaking', (select json_build_object('id', p.id, 'prompt_fr', p.prompt_fr, 'kind', p.kind, 'level', p.level)
                 from public.speaking_prompts p
                 where p.level = v_level and p.listed
                   and not exists (select 1 from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id
                                   and a.created_at > now() - interval '3 days')
                 order by (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id), p.id
                 limit 1),
    'weak_concepts', public._weak_concepts(v_user, 2));
end; $$;
revoke all on function public.get_home() from public, anon;
grant execute on function public.get_home() to authenticated;

-- ------------------------------------------------------------------ misiones: foco, estructuras y competencias fiables
alter table public.missions add column if not exists focus_family text;

/**
 * Igual que v6, con resultados más precisos:
 *   · competencias: solo las que tienen ≥ 2 evidencias en la misión (o peso ≥ 2: un texto evaluado)
 *   · foco: la familia de la misión (p. ej. «Donner des conseils») si tiene ≥ 3 evidencias
 *   · estructuras: las bien usadas en las actividades de la misión
 *   · «À revoir»: conceptos fallados en ejercicios, textos, grabaciones, conversación y errores de estructura
 */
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
  v_badges := public._grant_new_achievements(p_user);
end; $$;
revoke all on function public._sync_mission(uuid, bigint) from public, anon, authenticated;

commit;
