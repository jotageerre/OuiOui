-- =====================================================================
-- OuiOui v9 · Cerrar el circuito de aprendizaje:
--   dictado palabra a palabra · escucha con ayudas graduales · replay del mismo concepto con otro ejercicio ·
--   «Corregir mis errores» tras Écrire / Parler · plan semanal · test de nivel · resumen de sesión ·
--   competencias hace 30 días frente a ahora · vocabulario desde los errores · objetivo de palabras obligatorio.
--
-- Todo se apoya en lo que ya existe (learning_evidence, _concept_state, _practice_pool, Review Engine, FSRS).
-- Tablas nuevas solo donde hace falta guardar algo que no se puede derivar: el plan de la semana (para que sea
-- estable durante la semana) y las sugerencias de vocabulario descartadas. Idempotente; no borra datos.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 0. tipos permitidos
alter table public.exercises drop constraint if exists exercises_context_check;
alter table public.exercises add constraint exercises_context_check check (context is null or context in ('mission', 'content', 'diagnostic'));
alter table public.practice_sessions drop constraint if exists practice_sessions_kind_check;
alter table public.practice_sessions add constraint practice_sessions_kind_check
  check (kind in ('path', 'practice', 'heart_recovery', 'review', 'mission', 'content', 'story', 'diagnostic'));
alter table public.practice_sessions add column if not exists replay_count int not null default 0;
alter table public.learning_evidence drop constraint if exists learning_evidence_source_check;
alter table public.learning_evidence add constraint learning_evidence_source_check check (source in ('path', 'practice', 'review', 'heart_recovery',
  'vocabulary', 'writing', 'speaking', 'pronunciation', 'conversation', 'mission', 'story', 'content', 'diagnostic'));
alter table public.vocabulary_decks drop constraint if exists vocabulary_decks_source_check;
alter table public.vocabulary_decks add constraint vocabulary_decks_source_check check (source in ('curated', 'ai', 'mistakes'));
-- Objetivo de palabras de Écrire: orientativo (práctica normal) u obligatorio (p. ej. un DELF)
alter table public.writing_prompts add column if not exists word_target_mode text not null default 'recommended';
alter table public.writing_prompts drop constraint if exists writing_prompts_word_target_mode_check;
alter table public.writing_prompts add constraint writing_prompts_word_target_mode_check check (word_target_mode in ('recommended', 'required'));

-- ------------------------------------------------------------------ 1. Dictado: comparación palabra a palabra
/** Distancia de edición entre dos palabras (caracteres). */
create or replace function public._word_lev(a text, b text)
returns int language plpgsql immutable set search_path = '' as $$
declare
  n int := char_length(a); m int := char_length(b);
  prev int[]; cur int[]; i int; j int; c int;
begin
  if n = 0 then return m; end if;
  if m = 0 then return n; end if;
  prev := array(select generate_series(0, m));
  for i in 1 .. n loop
    cur := array_fill(0, array[m + 1]);
    cur[1] := i;
    for j in 1 .. m loop
      c := case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end;
      cur[j + 1] := least(prev[j + 1] + 1, cur[j] + 1, prev[j] + c);
    end loop;
    prev := cur;
  end loop;
  return prev[m + 1];
end; $$;

/**
 * Dictado: alinea lo escrito con el texto (palabras normalizadas: sin puntuación, mayúsculas ni comillas;
 * apóstrofos unificados) y clasifica cada diferencia, sin ignorar errores reales:
 *   ok · accent (solo acentos: «ecole» / «école») · spelling (1–2 letras en una palabra larga: «finise»)
 *   wrong (otra palabra: «fini» por «finisse») · missing (falta) · extra (sobra)
 * Coste de alineación: 0 igual · 0,4 acento · 0,7 ortografía · 1 otra palabra / falta / sobra.
 */
create or replace function public._dictation_diff(p_expected text, p_given text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  e text[] := coalesce(nullif(regexp_split_to_array(public._normalize_answer(p_expected), '\s+'), array['']), '{}');
  g text[] := coalesce(nullif(regexp_split_to_array(public._normalize_answer(p_given), '\s+'), array['']), '{}');
  n int; m int; i int; j int; w int;
  d numeric[]; c numeric;
  ops jsonb := '[]'::jsonb;
  op text;
begin
  n := cardinality(e); m := cardinality(g); w := m + 1;
  d := array_fill(0::numeric, array[(n + 1) * w]);
  for i in 0 .. n loop d[i * w + 1] := i; end loop;
  for j in 0 .. m loop d[j + 1] := j; end loop;
  for i in 1 .. n loop
    for j in 1 .. m loop
      c := case
        when e[i] = g[j] then 0
        when extensions.unaccent(e[i]) = extensions.unaccent(g[j]) then 0.4
        when char_length(e[i]) >= 4 and public._word_lev(extensions.unaccent(e[i]), extensions.unaccent(g[j])) <= greatest(1, char_length(e[i]) / 4) then 0.7
        else 1 end;
      d[i * w + j + 1] := least(d[(i - 1) * w + j + 1] + 1, d[i * w + j] + 1, d[(i - 1) * w + j] + c);
    end loop;
  end loop;
  -- Recorrido inverso: operaciones en orden
  i := n; j := m;
  while i > 0 or j > 0 loop
    if i > 0 and j > 0 then
      c := case
        when e[i] = g[j] then 0
        when extensions.unaccent(e[i]) = extensions.unaccent(g[j]) then 0.4
        when char_length(e[i]) >= 4 and public._word_lev(extensions.unaccent(e[i]), extensions.unaccent(g[j])) <= greatest(1, char_length(e[i]) / 4) then 0.7
        else 1 end;
      if d[i * w + j + 1] = d[(i - 1) * w + j] + c then
        op := case c when 0 then 'ok' when 0.4 then 'accent' when 0.7 then 'spelling' else 'wrong' end;
        ops := jsonb_build_object('op', op, 'expected', e[i], 'given', g[j]) || ops;
        i := i - 1; j := j - 1;
        continue;
      end if;
    end if;
    if i > 0 and (j = 0 or d[i * w + j + 1] = d[(i - 1) * w + j + 1] + 1) then
      ops := jsonb_build_object('op', 'missing', 'expected', e[i]) || ops;
      i := i - 1;
    else
      ops := jsonb_build_object('op', 'extra', 'given', g[j]) || ops;
      j := j - 1;
    end if;
  end loop;
  return jsonb_build_object(
    'tokens', ops,
    'total_words', n,
    'correct_words', (select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'ok'),
    'accent', (select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'accent'),
    'spelling', (select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'spelling'),
    'wrong', (select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'wrong'),
    'missing', (select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'missing'),
    'extra', (select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'extra'),
    'accuracy', round((select count(*) from jsonb_array_elements(ops) x where x->>'op' = 'ok')::numeric / greatest(n, 1), 3));
end; $$;
revoke all on function public._word_lev(text, text), public._dictation_diff(text, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. Evidencias v9 (dictado, ayudas de escucha, diagnóstico)
/**
 * Como en v7, más:
 *   · escucha con ayudas: acierto sin ayuda = 1 · con la frase con huecos = 0,85 · tras ver la transcripción = 0,6
 *     (volver a escuchar NO penaliza)
 *   · dictado: un fallo cuenta la proporción de palabras bien escritas (máx. 0,79: sigue siendo un fallo);
 *     los errores de acento u ortografía son además evidencia de Orthographe (y van al Carnet d'erreurs)
 */
create or replace function public._evidence_from_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e        public.exercises;
  k        text;
  v_src    text;
  v_out    real;
  v_struct text[];
  v_diff   jsonb;
  v_tok    jsonb;
begin
  select * into e from public.exercises where id = new.exercise_id;
  if not found or e.type in ('SPEAKING_SHORT', 'PRONUNCIATION') then return new; end if;
  select coalesce(ps.kind, 'practice') into k from public.practice_sessions ps where ps.id = new.session_id;
  v_src := case when k in ('path', 'practice', 'review', 'heart_recovery', 'mission', 'content', 'story', 'diagnostic') then k else 'practice' end;
  v_out := case when new.is_correct then 1 else 0 end;
  if e.answer ? 'pairs' and not new.is_correct and jsonb_array_length(e.answer->'pairs') > 0 then
    v_out := (select count(*) filter (where (p->>'correct')::boolean)::real / jsonb_array_length(e.answer->'pairs')
              from jsonb_array_elements(public._pair_results(e, new.answer)) p);
  end if;
  if new.is_correct and e.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION', 'LISTEN_TRANSCRIBE') then
    v_out := case new.answer->>'hint' when 'transcript' then 0.6 when 'gap' then 0.85 else 1 end;
  end if;
  if e.type in ('DICTATION', 'LISTEN_TRANSCRIBE') and coalesce(new.answer->>'text', '') <> '' then
    v_diff := public._dictation_diff(e.answer->>'text', new.answer->>'text');
    if not new.is_correct then v_out := least(0.79, (v_diff->>'accuracy')::real); end if;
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
  -- Dictado → Orthographe (acentos y letras), aparte del concepto del ejercicio
  if v_diff is not null and public._exercise_concept(e) is distinct from 'orthographe' then
    if (v_diff->>'accent')::int + (v_diff->>'spelling')::int > 0 then
      insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, ref_table, ref_id)
      values (new.user_id, new.created_at, v_src, 'writing', 'orthographe', 0, 1, 'exercise_attempts', new.id::text)
      on conflict do nothing;
      select x into v_tok from jsonb_array_elements(v_diff->'tokens') x where x->>'op' in ('accent', 'spelling') limit 1;
      perform public._record_learning(new.user_id, 'orthographe', false, v_src, 'spelling',
        jsonb_build_object('wrong', v_tok->>'given', 'right', v_tok->>'expected'));
    elsif new.is_correct then
      insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, ref_table, ref_id)
      values (new.user_id, new.created_at, v_src, 'writing', 'orthographe', 1, 0.5, 'exercise_attempts', new.id::text)
      on conflict do nothing;
    end if;
  end if;
  return new;
end; $$;
revoke all on function public._evidence_from_attempt() from public, anon, authenticated;

-- ------------------------------------------------------------------ 3. Replay inteligente
/**
 * Tras un fallo, otro ejercicio del MISMO concepto para comprobar la regla (no la respuesta memorizada):
 * distinta frase (otra firma de plantilla), fuera de la ventana de 20 h, formato distinto si existe y
 * dificultad parecida. Del mismo pool estricto que «Practicar». null si no hay ninguno adecuado.
 */
create or replace function public._replay_pick(p_user uuid, p_session public.practice_sessions, p_ex public.exercises)
returns bigint language sql stable security definer set search_path = '' as $$
  select p.id from public._practice_pool(p_user) p
  join public.exercises e on e.id = p.id
  left join public.user_exercise_stats s on s.user_id = p_user and s.exercise_id = p.id
  where p.concept = coalesce(p_ex.concept, public._exercise_concept(p_ex))
    and not (p.id = any (p_session.exercise_ids))
    and coalesce(e.template_signature, e.id::text) <> coalesce(p_ex.template_signature, p_ex.id::text)
    and (s.last_seen_at is null or s.last_seen_at < now() - interval '20 hours')
  order by (e.type = p_ex.type), abs(e.difficulty - p_ex.difficulty), random()
  limit 1;
$$;
revoke all on function public._replay_pick(uuid, public.practice_sessions, public.exercises) from public, anon, authenticated;

-- ------------------------------------------------------------------ 4. submit_answer v9
-- v7 + dictado palabra a palabra · concepto del ejercicio («À revoir» / «Ver regla») · replay en práctica y repaso
-- (nunca en la ruta: no cambia la regla de aprobado del nodo ni las vidas; máx. 2 por sesión).
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_raw     public.exercises;
  v_res     jsonb;
  v_correct boolean;
  v_hearts  int;
  v_pairs   jsonb;
  v_issue   jsonb;
  v_lang    text;
  v_replay  bigint;
  v_rex     public.exercises;
  v_concept text;
  v_diff    jsonb;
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
  select * into v_raw from public.exercises where id = p_exercise_id;
  v_ex := public._localize_exercise(v_raw, v_lang);
  v_res := public._grade_final(v_ex, p_answer);
  v_correct := (v_res->>'correct')::boolean;
  v_pairs := public._pair_results(v_ex, p_answer);
  v_issue := v_res->'issues'->0;
  v_concept := coalesce(v_ex.concept, public._exercise_concept(v_ex));
  if v_ex.type in ('DICTATION', 'LISTEN_TRANSCRIBE') and coalesce(p_answer->>'text', '') <> '' then
    v_diff := public._dictation_diff(v_ex.answer->>'text', p_answer->>'text');
  end if;

  insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
  values (p_session_id, v_user, p_exercise_id, p_answer, v_correct)
  on conflict (session_id, exercise_id) do nothing;
  if not found then raise exception 'Este ejercicio ya se respondió'; end if;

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

  -- Replay: otro ejercicio del mismo concepto al final de esta sesión
  if not v_correct and v_session.kind in ('practice', 'review') and v_session.replay_count < 2 then
    v_replay := public._replay_pick(v_user, v_session, v_raw);
    if v_replay is not null then
      update public.practice_sessions set exercise_ids = exercise_ids || v_replay, replay_count = replay_count + 1 where id = p_session_id;
      select * into v_rex from public.exercises where id = v_replay;
    end if;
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
    'issues', (select coalesce(jsonb_agg(jsonb_build_object('wrong', i->>'wrong', 'right', s.fix,
                 'label', public._tr(s.i18n, 'label', s.label, v_lang), 'note', public._tr(s.i18n, 'note', s.note, v_lang))), '[]'::jsonb)
               from jsonb_array_elements(v_res->'issues') i join public.learning_structures s on s.key = i->>'key'),
    'structures', (select coalesce(jsonb_agg(public._tr(s.i18n, 'label', s.label, v_lang) order by s.position), '[]'::jsonb)
                   from public.learning_structures s where v_res->'structures' ? s.key),
    'pair_results', case when v_ex.answer ? 'pairs' then v_pairs end,
    'dictation', v_diff,
    -- Concepto del ejercicio: «À revoir» y acceso a la regla (microgramática)
    'concept', (select json_build_object('key', c.key, 'label', public._tr(c.i18n, 'label', c.label, v_lang),
                  'topic_id', (select t.id from public.grammar_topics t where t.slug = c.topic_slug))
                from public.learning_concepts c where c.key = v_concept),
    'replay', case when v_rex.id is not null then public._public_exercise(v_rex) end,
    'xp', case when v_correct then v_session.xp_per_correct else 0 end,
    'hearts', v_hearts,
    'heart_lost', not v_correct and v_session.competitive,
    'out_of_hearts', v_session.competitive and v_hearts <= 0
  );
end; $$;
revoke execute on function public.submit_answer(uuid, bigint, jsonb) from public, anon;
grant execute on function public.submit_answer(uuid, bigint, jsonb) to authenticated;

-- ------------------------------------------------------------------ 5. «Corregir mis errores» (Écrire / Parler)
/**
 * Conceptos fallados en UNA corrección concreta: los errores que detectó la IA y los errores de estructura
 * (sin IA). Solo de esa actividad y de ese alumno. Nunca fonética (no se mide).
 */
create or replace function public._corrective_concepts(p_user uuid, p_source text, p_ref uuid)
returns table (concept text, n int)
language sql stable security definer set search_path = '' as $$
  with raw as (
    select x->>'concept' as concept from public.writing_evaluations we, jsonb_array_elements(coalesce(we.result->'errors', '[]'::jsonb)) x
    where p_source = 'writing' and we.submission_id = p_ref and we.user_id = p_user
    union all
    select x->>'concept' from public.speaking_attempts sa, jsonb_array_elements(coalesce(sa.evaluation->'errors', '[]'::jsonb)) x
    where p_source = 'speaking' and sa.id = p_ref and sa.user_id = p_user
    union all
    select le.concept from public.learning_evidence le
    where le.user_id = p_user and le.outcome < 0.5 and le.concept is not null
      and le.ref_table = case p_source when 'writing' then 'writing_evaluations' else 'speaking_attempts' end
      and split_part(le.ref_id, '#', 1) = p_ref::text
  )
  select r.concept, count(*)::int from raw r join public.learning_concepts c on c.key = r.concept
  where r.concept <> 'expression_orale'
  group by r.concept;
$$;
revoke all on function public._corrective_concepts(uuid, text, uuid) from public, anon, authenticated;

create or replace function public._uuid_or_null(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then return null;
end; $$;

/** Qué se podría practicar tras una corrección (para enseñar el botón solo si sirve). */
create or replace function public.get_corrective_preview(p_source text, p_ref text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_ref uuid := public._uuid_or_null(p_ref); v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_source not in ('writing', 'speaking') or v_ref is null then raise exception 'Referencia no válida'; end if;
  v_lang := public._support_lang(v_user);
  return (
    with cc as (select * from public._corrective_concepts(v_user, p_source, v_ref)),
    pc as (select * from public._practice_counts(v_user))
    select json_build_object(
      'concepts', coalesce(json_agg(json_build_object('concept', cc.concept, 'label', public._tr(c.i18n, 'label', c.label, v_lang),
                    'errors', cc.n, 'practicable', coalesce(pc.n, 0) >= 1) order by cc.n desc), '[]'::json),
      'available', coalesce(sum(least(coalesce(pc.n, 0), 2)), 0) >= 2)
    from cc join public.learning_concepts c on c.key = cc.concept left join pc on pc.concept = cc.concept);
end; $$;
revoke all on function public.get_corrective_preview(text, text) from public, anon;
grant execute on function public.get_corrective_preview(text, text) to authenticated;

/**
 * Mini sesión de 2–5 ejercicios con los conceptos fallados en esa corrección (los más frecuentes primero; 1–2
 * por concepto), con el motor de siempre (sesión de repaso, sin vidas). Las evidencias son las normales:
 * si acierta, su estado de dominio mejora como en cualquier práctica.
 */
create or replace function public.start_corrective_session(p_source text, p_ref text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_ref     uuid := public._uuid_or_null(p_ref);
  v_ids     bigint[] := '{}';
  v_session uuid;
  r         record;
  v_per     int;
  v_cands   bigint[];
  x         bigint;
  v_taken   int;
  v         public.user_game_state;
  v_nc      int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_source not in ('writing', 'speaking') or v_ref is null then raise exception 'Referencia no válida'; end if;
  perform public._settle_game(v_user);
  select count(*) into v_nc from public._corrective_concepts(v_user, p_source, v_ref) cc
  join public._practice_counts(v_user) pc on pc.concept = cc.concept;
  v_per := case when v_nc <= 2 then 2 else 1 end;
  for r in select cc.concept from public._corrective_concepts(v_user, p_source, v_ref) cc
           join public._practice_counts(v_user) pc on pc.concept = cc.concept
           order by cc.n desc, cc.concept limit 4 loop
    v_cands := public._review_candidates(v_user, 'concept', r.concept, 4);
    v_taken := 0;
    foreach x in array coalesce(v_cands, '{}') loop
      exit when v_taken >= v_per or cardinality(v_ids) >= 5;
      if not (x = any (v_ids)) then v_ids := v_ids || x; v_taken := v_taken + 1; end if;
    end loop;
  end loop;
  if cardinality(v_ids) < 2 then raise exception 'NO_CORRECTIVE'; end if;

  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
  values (v_user, v_ids, 1, 'review', false, 'corrective:' || p_source || ':' || v_ref)
  returning id into v_session;
  v := public._game_state(v_user);
  return json_build_object(
    'session_id', v_session, 'xp_per_correct', 1, 'kind', 'review', 'competitive', false, 'resumed', false,
    'hearts', v.hearts, 'hearts_max', public._cfg_int('hearts_max', 5),
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;
revoke all on function public.start_corrective_session(text, text) from public, anon;
grant execute on function public.start_corrective_session(text, text) to authenticated;

-- ------------------------------------------------------------------ 6. Plan semanal
-- Se guarda solo la LISTA de objetivos de la semana (para que no cambie al abrir la app); el progreso se calcula
-- siempre desde los datos reales (sesiones, repasos FSRS, grabaciones, textos). Una fila por alumno y semana.
create table if not exists public.weekly_plans (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  week_start date not null,
  items      jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.weekly_plans enable row level security;
drop policy if exists "solo el dueño" on public.weekly_plans;
create policy "solo el dueño" on public.weekly_plans for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.weekly_plans from anon, authenticated;
grant select on public.weekly_plans to authenticated;

/**
 * Objetivos de una semana, a partir de datos reales (determinista, sin IA):
 *   conceptos   los 2 de más prioridad con errores activos y ejercicios suficientes (3 sesiones si prioridad ≥ 3, si no 2)
 *   vocabulario repasos FSRS: tarjetas que vencen antes del final de la semana (con tope del límite diario × 7)
 *   Parler      2 actividades (3 si el objetivo es viajar / vivir / relaciones / trabajo o la expresión oral es débil)
 *   Écrire      1 texto (2 si el objetivo es DELF / estudios / trabajo o la escritura es débil)
 *   escucha     2 sesiones si la comprensión oral es débil o no hay datos suficientes
 * Minutos: 5 por sesión de concepto o escucha, 4 por Parler, 15 por Écrire y los segundos medianos por tarjeta.
 */
create or replace function public._build_week_items(p_user uuid, p_week_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_items  jsonb := '[]'::jsonb;
  v_goal   text := (select learning_goal from public.profiles where id = p_user);
  v_due    int;
  v_limit  int := (select daily_review_limit from public.profiles where id = p_user);
  v_card_s numeric;
  v_sp     record; v_wr record; v_li record;
  r        record;
begin
  for r in select s.concept, s.priority from public._concept_state(p_user) s
           join public._practice_counts(p_user) pc on pc.concept = s.concept and pc.n >= 3
           where s.status not in ('mastered', 'clean') and s.active_errors >= 1
           order by s.priority desc limit 2 loop
    v_items := v_items || jsonb_build_object('kind', 'concept', 'key', r.concept, 'target', case when r.priority >= 3 then 3 else 2 end);
  end loop;

  select count(*) into v_due from public.user_card_state s
  where s.user_id = p_user and s.due < p_week_end
    and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where dc.card_id = s.card_id and d.owner_id = p_user);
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

/** Progreso real de cada objetivo entre p_from y p_to. */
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
        -- Sesiones terminadas centradas en el concepto (repaso, «Corregir mis errores» o práctica del tema)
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
        where a.user_id = p_user and a.created_at >= p_from and a.created_at < p_to and p.kind <> 'repeat'
          and (coalesce(btrim(a.transcript), '') <> '' or a.self_rating is not null);
        v_min := 4 * greatest(v_target - v_done, 0);
      when 'writing' then
        select count(*) into v_done from public.writing_submissions s join public.writing_evaluations ev on ev.submission_id = s.id
        where s.user_id = p_user and s.created_at >= p_from and s.created_at < p_to;
        v_min := 15 * greatest(v_target - v_done, 0);
      when 'listening' then
        -- Sesiones terminadas con al menos 3 ejercicios de escucha (repaso de escucha, ruta, práctica)
        select count(*) into v_done from public.practice_sessions ps
        where ps.user_id = p_user and ps.finished_at >= p_from and ps.finished_at < p_to
          and (select count(*) from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
               where a.session_id = ps.id and e.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION', 'LISTEN_TRANSCRIBE')) >= 3;
        v_min := 5 * greatest(v_target - v_done, 0);
      else v_done := 0; v_min := 0;
    end case;
    v_out := v_out || (it || jsonb_build_object(
      'label', v_label,
      'done', least(v_done, v_target), 'done_raw', v_done,
      'status', case when v_done >= v_target or v_mast then 'completed'
                     when v_done > 0 then 'in_progress' else 'pending' end,
      'mastered', v_mast,
      'minutes', case when v_done >= v_target then 0 else v_min end));
  end loop;
  return v_out;
end; $$;
revoke all on function public._plan_progress(uuid, jsonb, timestamptz, timestamptz) from public, anon, authenticated;

/**
 * Plan de la semana (p_offset 0 = esta; 1 = la anterior, con su resumen). Se crea al pedirlo la primera vez y
 * se mantiene toda la semana. Ajuste parcial: si un concepto del plan queda completado o dominado, se añade la
 * siguiente debilidad (máx. 4 conceptos); nunca se quita nada (la semana es coherente).
 */
create or replace function public.get_weekly_plan(p_offset int default 0)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_tz    text;
  v_start date;
  v_from  timestamptz;
  v_to    timestamptz;
  v_items jsonb;
  v_prog  jsonb;
  r       record;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_offset not in (0, 1) then raise exception 'Semana no válida'; end if;
  v_tz := public._user_tz(v_user);
  v_start := (date_trunc('week', now() at time zone v_tz))::date - 7 * p_offset;
  v_from := v_start::timestamp at time zone v_tz;
  v_to := (v_start + 7)::timestamp at time zone v_tz;

  select items into v_items from public.weekly_plans where user_id = v_user and week_start = v_start;
  if v_items is null then
    if p_offset = 1 then return json_build_object('week_start', v_start, 'items', '[]'::json, 'exists', false); end if;
    v_items := public._build_week_items(v_user, v_to);
    insert into public.weekly_plans (user_id, week_start, items) values (v_user, v_start, v_items)
    on conflict (user_id, week_start) do nothing;
    select items into v_items from public.weekly_plans where user_id = v_user and week_start = v_start;
  end if;

  v_prog := public._plan_progress(v_user, v_items, v_from, v_to);
  -- Ajuste parcial: concepto terminado → siguiente debilidad
  if p_offset = 0
     and (select count(*) from jsonb_array_elements(v_prog) x where x->>'kind' = 'concept') < 4
     and exists (select 1 from jsonb_array_elements(v_prog) x where x->>'kind' = 'concept' and x->>'status' = 'completed')
     and not exists (select 1 from jsonb_array_elements(v_prog) x where x->>'kind' = 'concept' and x->>'status' <> 'completed') then
    select s.concept, s.priority into r from public._concept_state(v_user) s
    join public._practice_counts(v_user) pc on pc.concept = s.concept and pc.n >= 3
    where s.status not in ('mastered', 'clean') and s.active_errors >= 1
      and not exists (select 1 from jsonb_array_elements(v_items) x where x->>'key' = s.concept)
    order by s.priority desc limit 1;
    if r.concept is not null then
      v_items := v_items || jsonb_build_array(jsonb_build_object('kind', 'concept', 'key', r.concept, 'target', 2, 'added', true));
      update public.weekly_plans set items = v_items, updated_at = now() where user_id = v_user and week_start = v_start;
      v_prog := public._plan_progress(v_user, v_items, v_from, v_to);
    end if;
  end if;

  return json_build_object(
    'week_start', v_start, 'week_end', v_start + 6, 'exists', true,
    'items', v_prog,
    'total', jsonb_array_length(v_prog),
    'completed', (select count(*) from jsonb_array_elements(v_prog) x where x->>'status' = 'completed'),
    'minutes_left', (select coalesce(sum((x->>'minutes')::numeric), 0) from jsonb_array_elements(v_prog) x));
end; $$;
revoke all on function public.get_weekly_plan(int) from public, anon;
grant execute on function public.get_weekly_plan(int) to authenticated;

-- ------------------------------------------------------------------ 7. Test de nivel
/**
 * Sesión del test de nivel: todos los ítems del diagnóstico (exercises.context = 'diagnostic'), por niveles
 * A2 → B1 → B2 y competencias intercaladas. Sin vidas ni XP. Se reanuda si hay uno empezado hoy.
 */
create or replace function public.start_diagnostic()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_s    public.practice_sessions;
  v_ids  bigint[];
  v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_lang := public._support_lang(v_user);
  select * into v_s from public.practice_sessions
  where user_id = v_user and kind = 'diagnostic' and finished_at is null and started_at > now() - interval '1 day'
  order by started_at desc limit 1;
  if v_s.id is null then
    select array_agg(id order by array_position(array['A2', 'B1', 'B2'], level), rn, id) into v_ids from (
      select e.id, e.level, row_number() over (partition by e.level, e.skill order by e.slug) as rn
      from public.exercises e where e.context = 'diagnostic' and e.status = 'approved' and public._has_lang(e.i18n, v_lang)) x;
    if v_ids is null or cardinality(v_ids) < 12 then raise exception 'El test de nivel no está disponible'; end if;
    insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
    values (v_user, v_ids, 0, 'diagnostic', false, 'diagnostic') returning * into v_s;
  end if;
  return json_build_object(
    'session_id', v_s.id, 'xp_per_correct', 0, 'kind', 'diagnostic', 'competitive', false,
    'resumed', exists (select 1 from public.exercise_attempts a where a.session_id = v_s.id),
    'answered', coalesce((select json_agg(json_build_object('exercise_id', a.exercise_id, 'correct', a.is_correct))
                          from public.exercise_attempts a where a.session_id = v_s.id), '[]'::json),
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_s.exercise_ids, e.id))
                  from public.exercises e where e.id = any (v_s.exercise_ids)));
end; $$;
revoke all on function public.start_diagnostic() from public, anon;
grant execute on function public.start_diagnostic() to authenticated;

/**
 * Resultado del test de nivel (determinista, sin IA). Precisión = aciertos / respondidos.
 *   nivel de una competencia: el más alto L con precisión(L) ≥ 67 % y ≥ 50 % en los niveles inferiores;
 *                             «L+» si además el nivel siguiente llega al 50 %; «pre-A2» si no alcanza A2
 *   nivel global: el más alto L con precisión(L) ≥ 65 % y ≥ 55 % en los inferiores (todas las competencias);
 *                 calificador: inicial (precisión(L) < 80 % y siguiente < 45 %) · avanzado (siguiente ≥ 45 %) · medio
 *   datos suficientes: global con ≥ 20 respondidos y ≥ 6 por nivel; competencia con ≥ 4 respondidos
 *   recomendación: empezar en L (A2 si pre-A2) y repasar los conceptos fallados de niveles inferiores a L
 * Expresión escrita y oral no se miden aquí (no hay producción abierta en el test).
 */
create or replace function public._diagnostic_result(p_user uuid, p_session uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_s     public.practice_sessions;
  v_lang  text := public._support_lang(p_user);
  lv      text[] := array['A2', 'B1', 'B2'];
  v_acc   numeric[] := '{}'; v_n int[] := '{}';
  i       int;
  v_lvl   int := 0;
  v_qual  text;
  v_ok    boolean;
  v_total int; v_answered int;
  v_skills json;
  v_start text;
begin
  select * into v_s from public.practice_sessions where id = p_session and user_id = p_user and kind = 'diagnostic';
  if v_s.id is null then return null; end if;
  create temporary table if not exists _diag (level text, skill text, concept text, correct boolean) on commit drop;
  truncate _diag;
  insert into _diag select e.level, e.skill, coalesce(e.concept, public._exercise_concept(e)), a.is_correct
  from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id where a.session_id = v_s.id;
  v_total := cardinality(v_s.exercise_ids);
  select count(*) into v_answered from _diag;
  for i in 1 .. 3 loop
    v_n := v_n || (select count(*)::int from _diag where level = lv[i]);
    v_acc := v_acc || (select case when count(*) > 0 then round(count(*) filter (where correct)::numeric / count(*), 3) end from _diag where level = lv[i]);
  end loop;
  v_ok := v_answered >= 20 and v_n[1] >= 6 and v_n[2] >= 6 and v_n[3] >= 6;
  if v_ok then
    for i in 1 .. 3 loop
      exit when coalesce(v_acc[i], 0) < 0.65 or (i > 1 and coalesce(v_acc[i - 1], 0) < 0.55);
      v_lvl := i;
    end loop;
    v_qual := case when v_lvl = 0 then 'pre'
                   when v_lvl < 3 and coalesce(v_acc[v_lvl + 1], 0) >= 0.45 then 'advanced'
                   when coalesce(v_acc[v_lvl], 0) < 0.8 and (v_lvl = 3 or coalesce(v_acc[v_lvl + 1], 0) < 0.45) then 'initial'
                   else 'mid' end;
    v_start := lv[greatest(v_lvl, 1)];
  end if;

  select json_agg(json_build_object('skill', s.skill, 'answered', s.n, 'accuracy', s.acc, 'sufficient', s.n >= 4,
           'level', case when s.n < 4 then null else s.label end) order by array_position(array['grammar', 'vocabulary', 'reading', 'listening'], s.skill))
  into v_skills from (
    select d.skill, count(*)::int as n, round(count(*) filter (where d.correct)::numeric / count(*), 3) as acc,
      (with per as (select l, (select count(*) filter (where correct)::numeric / nullif(count(*), 0) from _diag x where x.skill = d.skill and x.level = l) as a
                    from unnest(lv) l)
       select case
         when coalesce((select a from per where l = 'A2'), 0) < 0.67 then 'pre-A2'
         when coalesce((select a from per where l = 'B1'), 0) < 0.67 or coalesce((select a from per where l = 'A2'), 0) < 0.5 then
           case when coalesce((select a from per where l = 'B1'), 0) >= 0.5 then 'A2+' else 'A2' end
         when coalesce((select a from per where l = 'B2'), 0) < 0.67 then case when coalesce((select a from per where l = 'B2'), 0) >= 0.5 then 'B1+' else 'B1' end
         else 'B2' end) as label
    from _diag d group by d.skill) s;

  return json_build_object(
    'session_id', v_s.id, 'finished', v_s.finished_at is not null, 'finished_at', v_s.finished_at,
    'answered', v_answered, 'total', v_total, 'sufficient', v_ok,
    'by_level', (select json_agg(json_build_object('level', lv[k], 'answered', v_n[k], 'accuracy', v_acc[k]) order by k) from generate_series(1, 3) k),
    'level', case when v_ok then json_build_object('code', case when v_lvl = 0 then 'pre-A2' else lv[v_lvl] end, 'qualifier', v_qual) end,
    'skills', coalesce(v_skills, '[]'::json),
    'not_measured', json_build_array('writing', 'speaking'),
    'recommendation', case when v_ok then json_build_object(
        'start_level', v_start,
        'review', coalesce((select json_agg(distinct jsonb_build_object('concept', c.key, 'label', public._tr(c.i18n, 'label', c.label, v_lang),
                              'topic_id', t.id, 'topic_title', public._tr(t.i18n, 'title', t.title, v_lang)))
                            from _diag d join public.learning_concepts c on c.key = d.concept
                            left join public.grammar_topics t on t.slug = c.topic_slug
                            where not d.correct and array_position(lv, d.level) < array_position(lv, v_start) and c.category = 'grammar'), '[]'::json)) end,
    'current_level', (select current_level from public.profiles where id = p_user));
end; $$;
revoke all on function public._diagnostic_result(uuid, uuid) from public, anon, authenticated;

/** Resultado de un test de nivel del alumno (el último terminado si no se indica). */
create or replace function public.get_diagnostic_result(p_session_id uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id uuid := p_session_id;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if v_id is null then
    select id into v_id from public.practice_sessions where user_id = v_user and kind = 'diagnostic' and finished_at is not null
    order by finished_at desc limit 1;
  end if;
  if v_id is null then return null; end if;
  return public._diagnostic_result(v_user, v_id);
end; $$;
revoke all on function public.get_diagnostic_result(uuid) from public, anon;
grant execute on function public.get_diagnostic_result(uuid) to authenticated;

/**
 * Aplicar la recomendación: SOLO cambia el nivel actual del alumno (profiles.current_level), con su
 * confirmación. No desbloquea nodos ni toca el progreso: cada nivel de la ruta empieza por su primer nodo.
 */
create or replace function public.apply_diagnostic_level(p_session_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_res json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_res := public._diagnostic_result(v_user, p_session_id);
  if v_res is null or not (v_res->>'finished')::boolean then raise exception 'Test no encontrado o sin terminar'; end if;
  if not (v_res->>'sufficient')::boolean then raise exception 'DIAGNOSTIC_INSUFFICIENT'; end if;
  update public.profiles set current_level = v_res->'recommendation'->>'start_level' where id = v_user;
  return json_build_object('current_level', v_res->'recommendation'->>'start_level');
end; $$;
revoke all on function public.apply_diagnostic_level(uuid) from public, anon;
grant execute on function public.apply_diagnostic_level(uuid) to authenticated;

-- ------------------------------------------------------------------ 8. Resumen de sesión
/**
 * Resumen común al terminar una sesión, con datos reales:
 *   «Has mejorado»: conceptos de la sesión SIN fallos, con fallos anteriores y estado actual mejorando o dominado
 *   «À revoir»: conceptos fallados en la sesión · siguiente paso: lo primero pendiente del repaso de hoy
 */
create or replace function public.get_session_summary(p_session_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_s public.practice_sessions; v_lang text; v_plan json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_s from public.practice_sessions where id = p_session_id and user_id = v_user;
  if v_s.id is null then raise exception 'Sesión no encontrada'; end if;
  v_lang := public._support_lang(v_user);
  v_plan := public.get_review_plan();
  return (
    with per as (
      select coalesce(e.concept, public._exercise_concept(e)) as concept, count(*) filter (where a.is_correct) as ok,
             count(*) filter (where not a.is_correct) as ko
      from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
      where a.session_id = v_s.id group by 1
    )
    select json_build_object(
      'total', (select count(*) from public.exercise_attempts where session_id = v_s.id),
      'correct', (select count(*) from public.exercise_attempts where session_id = v_s.id and is_correct),
      'incorrect', (select count(*) from public.exercise_attempts where session_id = v_s.id and not is_correct),
      'xp', coalesce(v_s.xp_awarded, 0),
      'replays', v_s.replay_count,
      'improved', coalesce((select json_agg(json_build_object('concept', p.concept, 'label', public._tr(c.i18n, 'label', c.label, v_lang)))
          from per p join public.learning_concepts c on c.key = p.concept
          join public._concept_state(v_user) st on st.concept = p.concept
          where p.ko = 0 and p.ok >= 1 and st.status in ('improving', 'mastered')
            and exists (select 1 from public.learning_evidence le where le.user_id = v_user and le.concept = p.concept
                        and le.outcome < 0.5 and le.occurred_at < v_s.started_at)), '[]'::json),
      'to_review', coalesce((select json_agg(json_build_object('concept', p.concept, 'label', public._tr(c.i18n, 'label', c.label, v_lang),
                                'topic_id', (select t.id from public.grammar_topics t where t.slug = c.topic_slug)) order by p.ko desc)
          from per p join public.learning_concepts c on c.key = p.concept where p.ko > 0), '[]'::json),
      'next', (select x from json_array_elements(v_plan->'sections') x where not (x->>'done')::boolean limit 1)));
end; $$;
revoke all on function public.get_session_summary(uuid) from public, anon;
grant execute on function public.get_session_summary(uuid) to authenticated;

-- ------------------------------------------------------------------ 9. Competencias: hace 30 días → ahora
-- Misma fuente que el mapa de competencias (_skill_scores): el valor de hace 30 días solo si era fiable.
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
      'score_30d', case when o.sufficient then o.score end,
      'sufficient_30d', o.sufficient,
      -- Tendencia frente a hace 30 días (solo si ambas medidas son fiables)
      'trend', case when n.sufficient and o.sufficient then n.score - o.score end)
      order by array_position(array['listening', 'reading', 'speaking', 'writing', 'grammar', 'vocabulary', 'pronunciation'], n.skill))
    from public._skill_scores(v_user) n
    join public._skill_scores(v_user, now() - interval '30 days') o on o.skill = n.skill);
end; $$;
revoke all on function public.get_skill_map() from public, anon;
grant execute on function public.get_skill_map() to authenticated;

-- ------------------------------------------------------------------ 10. Vocabulario desde los errores
create table if not exists public.vocab_suggestion_dismissals (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  card_id      bigint not null references public.vocabulary_cards(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, card_id)
);
alter table public.vocab_suggestion_dismissals enable row level security;
drop policy if exists "solo el dueño" on public.vocab_suggestion_dismissals;
create policy "solo el dueño" on public.vocab_suggestion_dismissals for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.vocab_suggestion_dismissals from anon, authenticated;
grant select on public.vocab_suggestion_dismissals to authenticated;

/**
 * Palabras que el alumno falla de forma repetida: términos franceses de ejercicios de vocabulario fallados
 * en los últimos 60 días («…» del enunciado, el lado francés de las parejas falladas, la opción correcta de
 * un hueco) que existen como tarjeta. Umbral: ≥ 2 respuestas falladas distintas. Fuera las que ya estudia
 * (FSRS o un mazo suyo) y las que descartó.
 */
create or replace function public._vocab_trouble(p_user uuid)
returns table (card_id bigint, fails int)
language sql stable security definer set search_path = '' as $$
  with failed as (
    select a.id as attempt_id, a.answer as given, e.id as ex_id
    from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
    where a.user_id = p_user and not a.is_correct and a.created_at > now() - interval '60 days'
      and (e.skill = 'vocabulary' or coalesce(e.concept, public._exercise_concept(e)) = 'vocabulaire')
  ), terms as (
    select f.attempt_id, m[1] as term
    from failed f join public.exercises e on e.id = f.ex_id, regexp_matches(e.prompt, '«([^»]+)»', 'g') m
    union all
    select f.attempt_id, p->>'left'
    from failed f join public.exercises e on e.id = f.ex_id, jsonb_array_elements(public._pair_results(e, f.given)) p
    where e.type = 'MATCH_PAIRS' and not (p->>'correct')::boolean
    union all
    select f.attempt_id, e.options->>((e.answer->>'index')::int)
    from failed f join public.exercises e on e.id = f.ex_id
    where e.type = 'FILL_BLANK' and e.answer ? 'index'
  )
  select c.id, count(distinct t.attempt_id)::int from terms t
  join public.vocabulary_cards c on c.french_norm = public._normalize_lemma(btrim(t.term, ' ?!.'))
  where not exists (select 1 from public.user_card_state s where s.user_id = p_user and s.card_id = c.id)
    and not exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where dc.card_id = c.id and d.owner_id = p_user)
    and not exists (select 1 from public.vocab_suggestion_dismissals x where x.user_id = p_user and x.card_id = c.id)
  group by c.id having count(distinct t.attempt_id) >= 2;
$$;
revoke all on function public._vocab_trouble(uuid) from public, anon, authenticated;

create or replace function public.get_vocab_suggestions()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_lang := public._support_lang(v_user);
  return coalesce((select json_agg(json_build_object('card_id', c.id, 'french', c.french,
             'meaning', public._tr(c.i18n, 'spanish', c.spanish, v_lang), 'fails', v.fails) order by v.fails desc, c.french)
    from (select * from public._vocab_trouble(v_user) order by fails desc limit 8) v join public.vocabulary_cards c on c.id = v.card_id), '[]'::json);
end; $$;
revoke all on function public.get_vocab_suggestions() from public, anon;
grant execute on function public.get_vocab_suggestions() to authenticated;

/**
 * El alumno acepta: las tarjetas entran en su mazo «Mis errores de vocabulario» y FSRS las presenta como nuevas
 * (la infraestructura de siempre). Solo se aceptan tarjetas que de verdad estaban sugeridas.
 */
create or replace function public.accept_vocab_suggestions(p_card_ids bigint[])
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_deck bigint; v_ids bigint[]; v_n int; v_lang text; v_level text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select array_agg(t.card_id) into v_ids from public._vocab_trouble(v_user) t where t.card_id = any (coalesce(p_card_ids, '{}'));
  if v_ids is null then return json_build_object('added', 0, 'deck_id', null); end if;
  v_lang := public._support_lang(v_user);
  v_level := coalesce((select current_level from public.profiles where id = v_user), 'A2');
  select id into v_deck from public.vocabulary_decks where owner_id = v_user and source = 'mistakes' order by id limit 1;
  if v_deck is null then
    insert into public.vocabulary_decks (owner_id, title, topic, topic_norm, level, emoji, description, source, i18n)
    values (v_user, 'Mis errores de vocabulario', 'Errores de vocabulario', public._normalize_topic('Errores de vocabulario'), v_level, '🎯',
            'Palabras que has fallado varias veces', 'mistakes',
            jsonb_build_object('en', jsonb_build_object('title', 'My vocabulary mistakes', 'topic', 'Vocabulary mistakes',
                                                        'description', 'Words you have missed several times')))
    returning id into v_deck;
  end if;
  insert into public.deck_cards (deck_id, card_id, position)
  select v_deck, c, coalesce((select max(position) from public.deck_cards where deck_id = v_deck), 0) + row_number() over ()
  from unnest(v_ids) c
  on conflict (deck_id, card_id) do nothing;
  get diagnostics v_n = row_count;
  return json_build_object('added', v_n, 'deck_id', v_deck);
end; $$;
revoke all on function public.accept_vocab_suggestions(bigint[]) from public, anon;
grant execute on function public.accept_vocab_suggestions(bigint[]) to authenticated;

create or replace function public.dismiss_vocab_suggestion(p_card_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  insert into public.vocab_suggestion_dismissals (user_id, card_id) values (auth.uid(), p_card_id) on conflict do nothing;
end; $$;
revoke all on function public.dismiss_vocab_suggestion(bigint) from public, anon;
grant execute on function public.dismiss_vocab_suggestion(bigint) to authenticated;

-- ------------------------------------------------------------------ 11. Écrire: objetivo de palabras orientativo u obligatorio
create or replace function public.get_writing_prompt(p_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (select json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'title', public._tr(p.i18n, 'title', p.title, v_lang), 'task_fr', p.task_fr,
      'task_es', public._tr(p.i18n, 'task_es', p.task_es, v_lang),
      'context_es', public._tr(p.i18n, 'context_es', p.context_es, v_lang),
      'objectives', public._tra(p.i18n, 'objectives', p.objectives, v_lang), 'hint_words', p.hint_words, 'min_words', p.min_words,
      'max_words', p.max_words, 'word_target_mode', p.word_target_mode, 'text_type', p.text_type, 'node_id', p.node_id,
      'attempts', (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id),
      'best_score', (select max(e.overall_score) from public.writing_evaluations e
                     join public.writing_submissions s on s.id = e.submission_id
                     where s.user_id = v_user and s.prompt_id = p.id))
    from public.writing_prompts p where p.id = p_id);
end; $$;
revoke all on function public.get_writing_prompt(bigint) from public, anon;
grant execute on function public.get_writing_prompt(bigint) to authenticated;

create or replace function public.submit_writing(p_prompt_id bigint, p_text text, p_node_id bigint default null, p_previous_id uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_prompt public.writing_prompts;
  v_words  int;
  v_id     uuid;
  v_node   json;
  v_xp     int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_prompt from public.writing_prompts where id = p_prompt_id;
  if not found then raise exception 'Consigna no encontrada'; end if;
  if char_length(btrim(coalesce(p_text, ''))) = 0 then raise exception 'El texto está vacío'; end if;
  if char_length(p_text) > 4000 then raise exception 'El texto es demasiado largo'; end if;
  if p_previous_id is not null and not exists (
    select 1 from public.writing_submissions where id = p_previous_id and user_id = v_user and prompt_id = p_prompt_id) then
    raise exception 'Versión anterior no encontrada';
  end if;
  v_words := public._count_words(p_text);
  -- Objetivo obligatorio (p. ej. un DELF): fuera del intervalo no se acepta; el orientativo nunca bloquea
  if v_prompt.word_target_mode = 'required' and (v_words < v_prompt.min_words or v_words > v_prompt.max_words) then
    raise exception 'WORDS_REQUIRED';
  end if;
  insert into public.writing_submissions (user_id, prompt_id, level, text, word_count, node_id, previous_id)
  values (v_user, p_prompt_id, v_prompt.level, btrim(p_text), v_words,
          case when p_node_id = v_prompt.node_id then p_node_id end, p_previous_id)
  returning id into v_id;
  v_xp := public._add_daily_xp(v_user, 'writing', 5, 20);
  if p_node_id is not null and p_node_id = v_prompt.node_id and v_words >= v_prompt.min_words then
    v_node := public._complete_activity_node(v_user, p_node_id, 70);
  end if;
  return json_build_object('submission_id', v_id, 'word_count', v_words,
                           'meets_min', v_words >= v_prompt.min_words, 'xp', v_xp, 'node', v_node);
end; $$;
revoke all on function public.submit_writing(bigint, text, bigint, uuid) from public, anon;
grant execute on function public.submit_writing(bigint, text, bigint, uuid) to authenticated;

commit;
