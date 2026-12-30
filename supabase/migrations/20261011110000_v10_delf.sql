-- =====================================================================
-- OuiOui · Iteración 10 · Préparer le DELF (V1)
-- Preparación y simulación (NO es un examen oficial ni lo certifica). Cuatro partes que reutilizan los motores
-- de siempre: Compréhension de l'oral y des écrits = sesiones del motor de ejercicios (kind 'delf');
-- Production écrite = Écrire (writing_submissions + evaluación real); Production orale = Parler (speaking_attempts).
--   Entraînement : feedback tras cada respuesta, pistas, reintentos, «Corregir mis errores», evidencias normales
--   Examen blanc : sin feedback ni pistas hasta el final (lo oculta el SERVIDOR), tiempo limitado, resultados al final
-- Puntuación (reglas documentadas, sin IA): CO y CE = 25 × aciertos / ítems del examen (sin responder = 0);
-- PE = nota real de la corrección de Écrire / 4; PO = media de tarea, gramática y vocabulario de Parler / 4.
-- Sin las cuatro notas no hay total. Estimación de preparación (umbrales oficiales del DELF como referencia:
-- 50/100 y 5/25 por prueba): «sólida» ≥ 70 y todas ≥ 12,5 · «cerca» ≥ 50 y todas ≥ 5 · «aún no» el resto.
-- «Ajouter à mon plan»: los conceptos fallados en el simulacro entran en el plan semanal existente.
-- Idempotente. No borra datos.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 0. tipos
alter table public.exercises drop constraint if exists exercises_context_check;
alter table public.exercises add constraint exercises_context_check check (context is null or context in ('mission', 'content', 'diagnostic', 'delf'));
alter table public.practice_sessions drop constraint if exists practice_sessions_kind_check;
alter table public.practice_sessions add constraint practice_sessions_kind_check
  check (kind in ('path', 'practice', 'heart_recovery', 'review', 'mission', 'content', 'story', 'diagnostic', 'delf'));
alter table public.learning_evidence drop constraint if exists learning_evidence_source_check;
alter table public.learning_evidence add constraint learning_evidence_source_check check (source in ('path', 'practice', 'review', 'heart_recovery',
  'vocabulary', 'writing', 'speaking', 'pronunciation', 'conversation', 'mission', 'story', 'content', 'diagnostic', 'delf', 'shadowing'));

-- ------------------------------------------------------------------ 1. tablas
create table if not exists public.delf_exams (
  id         bigint generated always as identity primary key,
  slug       text not null unique,
  level      text not null check (level in ('A2', 'B1', 'B2')),
  title      text not null,
  -- { listening: [slug…], reading: [slug…], writing: slug, speaking: slug }
  parts      jsonb not null check (jsonb_typeof(parts) = 'object'),
  -- minutos por parte (examen blanco): { listening, reading, writing, speaking }
  minutes    jsonb not null default '{}'::jsonb,
  i18n       jsonb not null default '{}'::jsonb check (jsonb_typeof(i18n) = 'object'),
  created_at timestamptz not null default now()
);
create table if not exists public.delf_attempts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  exam_id     bigint not null references public.delf_exams(id) on delete cascade,
  mode        text not null check (mode in ('training', 'mock')),
  status      text not null default 'in_progress' check (status in ('in_progress', 'finished')),
  -- { listening|reading: {session_id, started_at, deadline, finished_at}, writing: {submission_id}, speaking: {attempt_id} }
  parts       jsonb not null default '{}'::jsonb,
  result      jsonb,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists delf_attempts_user on public.delf_attempts (user_id, started_at desc);
alter table public.delf_exams enable row level security;
alter table public.delf_attempts enable row level security;
drop policy if exists "legible" on public.delf_exams;
drop policy if exists "solo el dueño" on public.delf_attempts;
create policy "legible" on public.delf_exams for select to authenticated using (true);
create policy "solo el dueño" on public.delf_attempts for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.delf_exams, public.delf_attempts from anon, authenticated;
grant select on public.delf_exams, public.delf_attempts to authenticated;
drop trigger if exists delf_attempts_rate on public.delf_attempts;
create trigger delf_attempts_rate before insert on public.delf_attempts for each row execute function public._row_rate_limit('30', 'user_id', 'started_at');

-- ------------------------------------------------------------------ 2. evidencias: fuente 'delf'
-- Igual que 20261010100000_learning_loop_v9.sql salvo la lista de fuentes (sesiones del DELF → 'delf').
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
  v_src := case when k in ('path', 'practice', 'review', 'heart_recovery', 'mission', 'content', 'story', 'diagnostic', 'delf') then k else 'practice' end;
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

-- ------------------------------------------------------------------ 3. submit_answer: examen blanco sin feedback
-- El submit_answer de siempre pasa a ser el núcleo; la función pública solo añade la regla del examen blanco:
-- se guarda la respuesta (evidencias normales) pero NO se devuelve si es correcta, ni la solución, ni el concepto.
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = '_submit_answer_core') then
    alter function public.submit_answer(uuid, bigint, jsonb) rename to _submit_answer_core;
  end if;
end $$;
revoke all on function public._submit_answer_core(uuid, bigint, jsonb) from public, anon, authenticated;

/** Intento y parte del DELF de una sesión (focus 'delf:<intento>:<parte>'). */
create or replace function public._delf_session(p_session public.practice_sessions)
returns table (attempt public.delf_attempts, part text)
language sql stable security definer set search_path = '' as $$
  select a, split_part(p_session.focus, ':', 3) from public.delf_attempts a
  where p_session.kind = 'delf' and p_session.focus like 'delf:%'
    and a.id = public._uuid_or_null(split_part(p_session.focus, ':', 2)) and a.user_id = p_session.user_id;
$$;
revoke all on function public._delf_session(public.practice_sessions) from public, anon, authenticated;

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
  if v_mock then
    return json_build_object('recorded', true, 'mock', true, 'correct', null, 'accent_warning', false, 'correct_answer', '',
                             'explanation', '', 'xp', 0, 'concept', null, 'replay', null, 'dictation', null, 'issues', '[]'::json);
  end if;
  return v_res;
end; $$;
revoke all on function public.submit_answer(uuid, bigint, jsonb) from public, anon;
grant execute on function public.submit_answer(uuid, bigint, jsonb) to authenticated;

-- ------------------------------------------------------------------ 4. intentos
create or replace function public._delf_exam_json(e public.delf_exams, p_lang text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'slug', e.slug, 'level', e.level, 'title', e.title, 'minutes', e.minutes,
    'items', jsonb_build_object('listening', jsonb_array_length(coalesce(e.parts->'listening', '[]')),
                                'reading', jsonb_array_length(coalesce(e.parts->'reading', '[]'))),
    'writing_prompt_id', (select id from public.writing_prompts where slug = e.parts->>'writing'),
    'speaking_prompt_id', (select id from public.speaking_prompts where slug = e.parts->>'speaking'));
$$;
revoke all on function public._delf_exam_json(public.delf_exams, text) from public, anon, authenticated;

/** Estado de cada parte de un intento (hecha o no) a partir de los datos reales. */
create or replace function public._delf_part_state(a public.delf_attempts)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listening', jsonb_build_object('started', a.parts ? 'listening', 'done', (a.parts->'listening'->>'finished_at') is not null,
                                    'deadline', a.parts->'listening'->>'deadline'),
    'reading', jsonb_build_object('started', a.parts ? 'reading', 'done', (a.parts->'reading'->>'finished_at') is not null,
                                  'deadline', a.parts->'reading'->>'deadline'),
    'writing', jsonb_build_object('done', a.parts ? 'writing',
                                  'evaluated', exists (select 1 from public.writing_evaluations ev
                                                       where ev.submission_id = public._uuid_or_null(a.parts->'writing'->>'submission_id'))),
    'speaking', jsonb_build_object('done', a.parts ? 'speaking',
                                   'evaluated', exists (select 1 from public.speaking_attempts sa
                                                        where sa.id = public._uuid_or_null(a.parts->'speaking'->>'attempt_id')
                                                          and jsonb_typeof(sa.evaluation->'task_completion') = 'number')));
$$;
revoke all on function public._delf_part_state(public.delf_attempts) from public, anon, authenticated;

/**
 * Resultado de un intento (determinista). Una parte sin datos o sin corrección queda en null y entonces no hay
 * total ni estimación. Los conceptos «À travailler» salen de los fallos del propio intento.
 */
create or replace function public._delf_result(a public.delf_attempts)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  e      public.delf_exams;
  v_lang text := public._support_lang(a.user_id);
  v_co   numeric; v_ce numeric; v_pe numeric; v_po numeric;
  v_wr   public.writing_evaluations;
  v_sp   public.speaking_attempts;
  v_n    int;
  v_total numeric;
  v_est  text;
  v_strong jsonb := '[]'::jsonb;
  v_work jsonb;
  v_sessions uuid[];
begin
  select * into e from public.delf_exams where id = a.exam_id;
  v_sessions := array_remove(array[public._uuid_or_null(a.parts->'listening'->>'session_id'), public._uuid_or_null(a.parts->'reading'->>'session_id')], null);
  -- CO / CE: aciertos sobre los ítems del examen (lo no respondido cuenta 0)
  if (a.parts->'listening'->>'finished_at') is not null then
    v_n := jsonb_array_length(e.parts->'listening');
    select round(25.0 * count(*) filter (where at.is_correct) / greatest(v_n, 1), 1) into v_co
    from public.exercise_attempts at where at.session_id = public._uuid_or_null(a.parts->'listening'->>'session_id');
  end if;
  if (a.parts->'reading'->>'finished_at') is not null then
    v_n := jsonb_array_length(e.parts->'reading');
    select round(25.0 * count(*) filter (where at.is_correct) / greatest(v_n, 1), 1) into v_ce
    from public.exercise_attempts at where at.session_id = public._uuid_or_null(a.parts->'reading'->>'session_id');
  end if;
  -- PE / PO: la corrección real de Écrire y Parler
  select * into v_wr from public.writing_evaluations where submission_id = public._uuid_or_null(a.parts->'writing'->>'submission_id');
  if v_wr.submission_id is not null then v_pe := round(v_wr.overall_score / 4.0, 1); end if;
  select * into v_sp from public.speaking_attempts where id = public._uuid_or_null(a.parts->'speaking'->>'attempt_id') and user_id = a.user_id;
  if v_sp.id is not null and jsonb_typeof(v_sp.evaluation->'task_completion') = 'number' then
    v_po := round(((v_sp.evaluation->>'task_completion')::numeric + coalesce((v_sp.evaluation->>'grammar')::numeric, 0)
                   + coalesce((v_sp.evaluation->>'vocabulary')::numeric, 0)) / 12.0, 1);
  end if;

  if v_co is not null and v_ce is not null and v_pe is not null and v_po is not null then
    v_total := v_co + v_ce + v_pe + v_po;
    v_est := case when v_total >= 70 and least(v_co, v_ce, v_pe, v_po) >= 12.5 then 'solid'
                  when v_total >= 50 and least(v_co, v_ce, v_pe, v_po) >= 5 then 'close'
                  else 'not_yet' end;
  end if;

  -- Points forts: pruebas con ≥ 70 % y criterios de la corrección con ≥ 70
  if v_co >= 17.5 then v_strong := v_strong || '"listening"'::jsonb; end if;
  if v_ce >= 17.5 then v_strong := v_strong || '"reading"'::jsonb; end if;
  if v_pe >= 17.5 then v_strong := v_strong || '"writing"'::jsonb; end if;
  if v_po >= 17.5 then v_strong := v_strong || '"speaking"'::jsonb; end if;
  if (v_wr.vocabulary >= 70 or (v_sp.evaluation->>'vocabulary')::numeric >= 70) then v_strong := v_strong || '"vocabulary"'::jsonb; end if;
  if (v_wr.grammar >= 70 or (v_sp.evaluation->>'grammar')::numeric >= 70) then v_strong := v_strong || '"grammar"'::jsonb; end if;

  -- À travailler: conceptos fallados en este intento (ejercicios, Écrire, Parler)
  with c as (
    select public._exercise_concept(x) as concept from public.exercise_attempts at join public.exercises x on x.id = at.exercise_id
    where at.session_id = any (v_sessions) and not at.is_correct
    union all
    select err->>'concept' from jsonb_array_elements(coalesce(v_wr.result->'errors', '[]'::jsonb)) err
    union all
    select err->>'concept' from jsonb_array_elements(coalesce(v_sp.evaluation->'errors', '[]'::jsonb)) err
  )
  select coalesce(jsonb_agg(jsonb_build_object('concept', y.concept, 'label', y.label, 'errors', y.n,
                                               'practicable', coalesce(pc.n, 0) >= 3) order by y.n desc, y.concept), '[]'::jsonb) into v_work
  from (select c.concept, public._tr(lc.i18n, 'label', lc.label, v_lang) as label, count(*)::int as n
        from c join public.learning_concepts lc on lc.key = c.concept
        where c.concept not in ('expression_orale') group by c.concept, lc.label, lc.i18n order by count(*) desc limit 5) y
  left join public._practice_counts(a.user_id) pc on pc.concept = y.concept;

  return jsonb_build_object(
    'scores', jsonb_build_object('listening', v_co, 'reading', v_ce, 'writing', v_pe, 'speaking', v_po),
    'total', v_total, 'estimation', v_est, 'sufficient', v_total is not null,
    'strengths', v_strong, 'to_work', v_work,
    'writing', case when v_wr.submission_id is not null then jsonb_build_object('submission_id', v_wr.submission_id, 'score', v_wr.overall_score) end,
    'speaking', case when v_sp.id is not null then jsonb_build_object('attempt_id', v_sp.id, 'transcript', left(v_sp.transcript, 600),
        'evaluated', v_po is not null, 'feedback', v_sp.evaluation->>'task_feedback_es',
        'errors', coalesce(v_sp.evaluation->'errors', '[]'::jsonb)) end);
end; $$;
revoke all on function public._delf_result(public.delf_attempts) from public, anon, authenticated;

create or replace function public._delf_attempt_json(a public.delf_attempts)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', a.id, 'mode', a.mode, 'status', a.status, 'started_at', a.started_at, 'finished_at', a.finished_at,
    'exam', public._delf_exam_json(e, public._support_lang(a.user_id)),
    'parts', public._delf_part_state(a),
    -- Examen blanco: nada de notas hasta terminar. Entrenamiento: el resultado provisional es visible.
    'result', case when a.status = 'finished' then a.result
                   when a.mode = 'training' then public._delf_result(a) end)
  from public.delf_exams e where e.id = a.exam_id;
$$;
revoke all on function public._delf_attempt_json(public.delf_attempts) from public, anon, authenticated;

/** Portada del DELF: exámenes por nivel con el último intento de cada modo. */
create or replace function public.get_delf_overview()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_lang := public._support_lang(v_user);
  return coalesce((select json_agg(json_build_object(
      'exam', public._delf_exam_json(e, v_lang),
      'in_progress', (select json_build_object('id', a.id, 'mode', a.mode) from public.delf_attempts a
                      where a.user_id = v_user and a.exam_id = e.id and a.status = 'in_progress' order by a.started_at desc limit 1),
      'last', (select json_build_object('id', a.id, 'mode', a.mode, 'finished_at', a.finished_at, 'total', a.result->'total',
                                        'estimation', a.result->>'estimation')
               from public.delf_attempts a where a.user_id = v_user and a.exam_id = e.id and a.status = 'finished'
               order by a.finished_at desc limit 1))
      order by array_position(array['A2', 'B1', 'B2'], e.level), e.slug)
    from public.delf_exams e), '[]'::json);
end; $$;

/** Empieza (o retoma) un intento de un examen en un modo. */
create or replace function public.start_delf_attempt(p_exam_id bigint, p_mode text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_mode not in ('training', 'mock') then raise exception 'Modo no válido'; end if;
  if not exists (select 1 from public.delf_exams where id = p_exam_id) then raise exception 'Examen no encontrado'; end if;
  select * into a from public.delf_attempts where user_id = v_user and exam_id = p_exam_id and mode = p_mode and status = 'in_progress'
  order by started_at desc limit 1;
  if a.id is null then
    insert into public.delf_attempts (user_id, exam_id, mode) values (v_user, p_exam_id, p_mode) returning * into a;
  end if;
  return public._delf_attempt_json(a);
end; $$;

create or replace function public.get_delf_attempt(p_attempt_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare a public.delf_attempts;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = auth.uid();
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  return public._delf_attempt_json(a);
end; $$;

/** Parte de comprensión (oral o escrita): una sesión del motor de ejercicios (kind 'delf', sin XP ni vidas). */
create or replace function public.start_delf_part(p_attempt_id uuid, p_part text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  a      public.delf_attempts;
  e      public.delf_exams;
  v_ids  bigint[];
  s      public.practice_sessions;
  v_deadline timestamptz;
  v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_part not in ('listening', 'reading') then raise exception 'Parte no válida'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then raise exception 'El intento ya terminó'; end if;
  select * into e from public.delf_exams where id = a.exam_id;
  -- Retomar la sesión abierta de esta parte
  select * into s from public.practice_sessions
  where id = public._uuid_or_null(a.parts->p_part->>'session_id') and user_id = v_user and finished_at is null;
  if s.id is null then
    if a.mode = 'mock' and a.parts ? p_part then raise exception 'DELF_PART_DONE'; end if;
    v_lang := public._support_lang(v_user);
    select array_agg(x.id order by array_position(array(select jsonb_array_elements_text(e.parts->p_part)), x.slug)) into v_ids
    from public.exercises x where x.slug in (select jsonb_array_elements_text(e.parts->p_part)) and x.context = 'delf' and public._has_lang(x.i18n, v_lang);
    if v_ids is null then raise exception 'Este examen todavía no tiene ejercicios'; end if;
    insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
    values (v_user, v_ids, 0, 'delf', false, format('delf:%s:%s', a.id, p_part)) returning * into s;
    v_deadline := case when a.mode = 'mock' then now() + make_interval(mins => coalesce((e.minutes->>p_part)::int, 20)) end;
    update public.delf_attempts set parts = parts || jsonb_build_object(p_part, jsonb_build_object(
      'session_id', s.id, 'started_at', now(), 'deadline', v_deadline)) where id = a.id
    returning * into a;
  end if;
  return json_build_object(
    'session_id', s.id, 'xp_per_correct', 0, 'kind', 'delf', 'competitive', false,
    'delf', json_build_object('attempt_id', a.id, 'part', p_part, 'mode', a.mode, 'deadline', a.parts->p_part->>'deadline'),
    'resumed', exists (select 1 from public.exercise_attempts x where x.session_id = s.id),
    'answered', coalesce((select json_agg(json_build_object('exercise_id', x.exercise_id,
                            'correct', case when a.mode = 'mock' then null else x.is_correct end)) from public.exercise_attempts x where x.session_id = s.id), '[]'::json),
    'exercises', (select json_agg(public._public_exercise(x) order by array_position(s.exercise_ids, x.id))
                  from public.exercises x where x.id = any (s.exercise_ids)));
end; $$;

/** Cierra una parte de comprensión (también al acabarse el tiempo: lo no respondido cuenta 0). */
create or replace function public.finish_delf_part(p_attempt_id uuid, p_part text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; s public.practice_sessions; v_keep bigint[];
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  select * into s from public.practice_sessions where id = public._uuid_or_null(a.parts->p_part->>'session_id') and user_id = v_user;
  if s.id is null then raise exception 'Parte no empezada'; end if;
  if s.finished_at is null then
    v_keep := array(select x from unnest(s.exercise_ids) with ordinality u(x, o)
                    where exists (select 1 from public.exercise_attempts ea where ea.session_id = s.id and ea.exercise_id = u.x) order by o);
    if cardinality(v_keep) = 0 then
      update public.practice_sessions set finished_at = now(), correct_count = 0, total_count = 0, xp_awarded = 0 where id = s.id;
    else
      update public.practice_sessions set exercise_ids = v_keep where id = s.id;
      perform public.finish_session(s.id);
    end if;
  end if;
  update public.delf_attempts set parts = jsonb_set(parts, array[p_part, 'finished_at'], to_jsonb(now())) where id = a.id returning * into a;
  return public._delf_attempt_json(a);
end; $$;

/** Production écrite / orale: enlaza el texto de Écrire o la grabación de Parler hecha para este examen. */
create or replace function public.link_delf_production(p_attempt_id uuid, p_part text, p_ref uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; e public.delf_exams;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_part not in ('writing', 'speaking') then raise exception 'Parte no válida'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then raise exception 'El intento ya terminó'; end if;
  if a.mode = 'mock' and a.parts ? p_part then raise exception 'DELF_PART_DONE'; end if;
  select * into e from public.delf_exams where id = a.exam_id;
  if p_part = 'writing' and not exists (select 1 from public.writing_submissions s join public.writing_prompts w on w.id = s.prompt_id
                                        where s.id = p_ref and s.user_id = v_user and w.slug = e.parts->>'writing') then
    raise exception 'Texto no válido para este examen';
  end if;
  if p_part = 'speaking' and not exists (select 1 from public.speaking_attempts s join public.speaking_prompts p on p.id = s.prompt_id
                                         where s.id = p_ref and s.user_id = v_user and p.slug = e.parts->>'speaking') then
    raise exception 'Grabación no válida para este examen';
  end if;
  update public.delf_attempts
  set parts = parts || jsonb_build_object(p_part, jsonb_build_object(case p_part when 'writing' then 'submission_id' else 'attempt_id' end, p_ref, 'at', now()))
  where id = a.id returning * into a;
  return public._delf_attempt_json(a);
end; $$;

/** Termina el intento: calcula y guarda el resultado (cierra antes las partes abiertas). */
create or replace function public.finish_delf_attempt(p_attempt_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; p text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then return public._delf_attempt_json(a); end if;
  foreach p in array array['listening', 'reading'] loop
    if a.parts ? p and (a.parts->p->>'finished_at') is null then perform public.finish_delf_part(a.id, p); end if;
  end loop;
  select * into a from public.delf_attempts where id = p_attempt_id;
  update public.delf_attempts set status = 'finished', finished_at = now(), result = public._delf_result(a) where id = a.id returning * into a;
  return public._delf_attempt_json(a);
end; $$;

/** Si la corrección de Écrire / Parler llega después de terminar, se recalcula el resultado guardado. */
create or replace function public.refresh_delf_result(p_attempt_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare a public.delf_attempts;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = auth.uid();
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then
    update public.delf_attempts set result = public._delf_result(a) where id = a.id returning * into a;
  end if;
  return public._delf_attempt_json(a);
end; $$;

/** Feedback de las partes de comprensión: en el examen blanco solo al terminar; en entrenamiento, al cerrar cada parte. */
create or replace function public.get_delf_review(p_attempt_id uuid, p_part text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; v_lang text; v_session uuid; e public.delf_exams;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if p_part not in ('listening', 'reading') then raise exception 'Parte no válida'; end if;
  if (a.mode = 'mock' and a.status <> 'finished') or (a.mode = 'training' and (a.parts->p_part->>'finished_at') is null) then
    raise exception 'DELF_REVIEW_LOCKED';
  end if;
  select * into e from public.delf_exams where id = a.exam_id;
  v_lang := public._support_lang(v_user);
  v_session := public._uuid_or_null(a.parts->p_part->>'session_id');
  return coalesce((select json_agg(json_build_object(
      'exercise_id', x.id, 'prompt', (l.ex).prompt, 'type', x.type,
      'given', case when at.answer ? 'index' then (l.ex).options->>((at.answer->>'index')::int) else at.answer->>'text' end,
      'answered', at.id is not null, 'correct', coalesce(at.is_correct, false),
      'correct_answer', public._correct_display(l.ex), 'explanation', (l.ex).explanation,
      'transcript', coalesce(x.content->>'tts_text', x.content->>'passage'))
      order by array_position(array(select jsonb_array_elements_text(e.parts->p_part)), x.slug))
    from public.exercises x
    cross join lateral (select public._localize_exercise(x, v_lang) as ex) l
    left join public.exercise_attempts at on at.session_id = v_session and at.exercise_id = x.id
    where x.slug in (select jsonb_array_elements_text(e.parts->p_part)) and x.context = 'delf'), '[]'::json);
end; $$;

-- ------------------------------------------------------------------ 5. «Ajouter à mon plan»
/**
 * Los conceptos fallados en el simulacro (con ejercicios para practicarlos) entran en el plan semanal que ya existe
 * como objetivos de concepto marcados 'delf'. No hay planificador paralelo: el avance lo sigue midiendo _plan_progress.
 */
create or replace function public.add_delf_to_plan(p_attempt_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; v_start date; v_items jsonb; c jsonb; v_added int := 0;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user;
  if a.id is null or a.status <> 'finished' then raise exception 'Intento no encontrado o sin terminar'; end if;
  perform public.get_weekly_plan(0);   -- crea el plan de la semana si aún no existe
  v_start := (date_trunc('week', now() at time zone public._user_tz(v_user)))::date;
  select items into v_items from public.weekly_plans where user_id = v_user and week_start = v_start for update;
  for c in select * from jsonb_array_elements(coalesce(a.result->'to_work', '[]'::jsonb)) loop
    exit when (select count(*) from jsonb_array_elements(v_items) x where x->>'kind' = 'concept') >= 6;
    continue when not coalesce((c->>'practicable')::boolean, false);
    continue when exists (select 1 from jsonb_array_elements(v_items) x where x->>'key' = c->>'concept');
    v_items := v_items || jsonb_build_array(jsonb_build_object('kind', 'concept', 'key', c->>'concept', 'target', 2, 'added', true, 'origin', 'delf'));
    v_added := v_added + 1;
  end loop;
  update public.weekly_plans set items = v_items, updated_at = now() where user_id = v_user and week_start = v_start;
  return json_build_object('added', v_added, 'plan', public.get_weekly_plan(0));
end; $$;

revoke all on function public.get_delf_overview(), public.start_delf_attempt(bigint, text), public.get_delf_attempt(uuid),
  public.start_delf_part(uuid, text), public.finish_delf_part(uuid, text), public.link_delf_production(uuid, text, uuid),
  public.finish_delf_attempt(uuid), public.refresh_delf_result(uuid), public.get_delf_review(uuid, text), public.add_delf_to_plan(uuid)
  from public, anon;
grant execute on function public.get_delf_overview(), public.start_delf_attempt(bigint, text), public.get_delf_attempt(uuid),
  public.start_delf_part(uuid, text), public.finish_delf_part(uuid, text), public.link_delf_production(uuid, text, uuid),
  public.finish_delf_attempt(uuid), public.refresh_delf_result(uuid), public.get_delf_review(uuid, text), public.add_delf_to_plan(uuid)
  to authenticated;

commit;
