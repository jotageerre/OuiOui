-- =====================================================================
-- OuiOui · Iteración 11 · DELF V2
-- 1. Production écrite cronometrada por el SERVIDOR: started_at / deadline / completed_at en el intento. El borrador
--    se guarda en el servidor (sobrevive a cerrar la app). Examen blanco: al acabarse el tiempo el borrador queda
--    bloqueado y se entrega TAL CUAL (nunca se pierde el texto; si no hay texto, la prueba vale 0).
-- 2. Production orale: preparación y después producción, ambas con hora del servidor. La grabación del examen blanco
--    solo se acepta si se hizo dentro del tiempo (fecha y duración de la grabación).
-- 3. Examen blanco no pausable: el reloj corre aunque se salga; empezar otra vez devuelve el MISMO reloj; no hay forma
--    de reiniciarlo. Entrenamiento: sin reloj obligatorio, se puede salir y retomar (borrador en el servidor).
-- 4. «Mes examens»: historial y comparación SOLO con el mismo nivel y el mismo modo (un examen blanco cronometrado y
--    un entrenamiento con feedback no son comparables). Tendencias por prueba con reglas fijas, sin inventar:
--    menos de 3 notas → «insufficient»; si no, última − media de hasta 3 anteriores: ≥ +2 sube, ≤ −2 baja, si no estable.
-- No toca ninguna RPC central. Idempotente. No borra datos.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 0. margen de red común
/** Margen para la red: una respuesta enviada justo al acabarse el tiempo sigue contando. */
create or replace function public._delf_grace()
returns interval language sql immutable set search_path = '' as $$ select interval '30 seconds' $$;
revoke all on function public._delf_grace() from public, anon, authenticated;

-- ------------------------------------------------------------------ 1. entrega de la Production écrite
/**
 * Crea el texto de Écrire del examen y lo enlaza (completed_at). p_timed_out = entrega automática por tiempo:
 * no se exige el número de palabras (se entrega lo que haya). Texto vacío → no hay texto y la prueba vale 0.
 * Sin XP (como el resto del DELF). La corrección real la hace después Écrire (evaluate-writing).
 */
create or replace function public._delf_writing_finalize(p_attempt public.delf_attempts, p_text text, p_timed_out boolean)
returns public.delf_attempts language plpgsql security definer set search_path = '' as $$
declare
  e       public.delf_exams;
  w       public.writing_prompts;
  v_text  text := btrim(left(coalesce(p_text, ''), 4000));
  v_words int;
  v_id    uuid;
  a       public.delf_attempts;
begin
  select * into e from public.delf_exams where id = p_attempt.exam_id;
  select * into w from public.writing_prompts where slug = e.parts->>'writing';
  if w.id is null then raise exception 'Este examen no tiene Production écrite'; end if;
  v_words := public._count_words(v_text);
  if not p_timed_out and w.word_target_mode = 'required' and (v_words < w.min_words or v_words > w.max_words) then
    raise exception 'WORDS_REQUIRED';
  end if;
  if v_text <> '' then
    insert into public.writing_submissions (user_id, prompt_id, level, text, word_count)
    values (p_attempt.user_id, w.id, w.level, v_text, v_words) returning id into v_id;
  end if;
  update public.delf_attempts
  set parts = parts || jsonb_build_object('writing', coalesce(parts->'writing', '{}'::jsonb) || jsonb_build_object(
        'submission_id', v_id, 'completed_at', now(), 'timed_out', p_timed_out, 'empty', v_id is null,
        'words', v_words, 'draft', v_text))
  where id = p_attempt.id returning * into a;
  return a;
end; $$;
revoke all on function public._delf_writing_finalize(public.delf_attempts, text, boolean) from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. cierre automático (examen blanco)
/**
 * El servidor cierra lo que el tiempo ya cerró, aunque el alumno no vuelva a la pantalla:
 * comprensión → se cierra la parte (lo no respondido cuenta 0) · escrito → se entrega el borrador guardado ·
 * oral → si la producción terminó hace más de 5 min sin grabación enlazada, la prueba queda «missed» (0).
 */
create or replace function public._delf_autoclose(p_attempt public.delf_attempts)
returns public.delf_attempts language plpgsql security definer set search_path = '' as $$
declare a public.delf_attempts := p_attempt; p text;
begin
  if a.mode <> 'mock' or a.status <> 'in_progress' then return a; end if;
  foreach p in array array['listening', 'reading'] loop
    if a.parts ? p and (a.parts->p->>'finished_at') is null and (a.parts->p->>'deadline') is not null
       and now() > (a.parts->p->>'deadline')::timestamptz + public._delf_grace() then
      perform public.finish_delf_part(a.id, p);
      select * into a from public.delf_attempts where id = a.id;
    end if;
  end loop;
  if (a.parts->'writing'->>'started_at') is not null and (a.parts->'writing'->>'completed_at') is null
     and now() > (a.parts->'writing'->>'deadline')::timestamptz + public._delf_grace() then
    a := public._delf_writing_finalize(a, a.parts->'writing'->>'draft', true);
  end if;
  if (a.parts->'speaking'->>'prep_started_at') is not null and (a.parts->'speaking'->>'attempt_id') is null
     and coalesce((a.parts->'speaking'->>'missed')::boolean, false) = false
     and now() > (a.parts->'speaking'->>'deadline')::timestamptz + interval '5 minutes' then
    update public.delf_attempts set parts = jsonb_set(parts, '{speaking,missed}', 'true') where id = a.id returning * into a;
  end if;
  return a;
end; $$;
revoke all on function public._delf_autoclose(public.delf_attempts) from public, anon, authenticated;

-- ------------------------------------------------------------------ 3. estado de cada parte (con relojes)
create or replace function public._delf_part_state(a public.delf_attempts)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listening', jsonb_build_object('started', a.parts ? 'listening', 'done', (a.parts->'listening'->>'finished_at') is not null,
                                    'deadline', a.parts->'listening'->>'deadline'),
    'reading', jsonb_build_object('started', a.parts ? 'reading', 'done', (a.parts->'reading'->>'finished_at') is not null,
                                  'deadline', a.parts->'reading'->>'deadline'),
    'writing', jsonb_build_object(
      'started', (a.parts->'writing'->>'started_at') is not null,
      'started_at', a.parts->'writing'->>'started_at', 'deadline', a.parts->'writing'->>'deadline',
      'submission_id', a.parts->'writing'->>'submission_id',
      -- hecho = hay texto enlazado o la entrega ya se cerró (también vacía)
      'done', (a.parts->'writing'->>'submission_id') is not null or (a.parts->'writing'->>'completed_at') is not null,
      'timed_out', coalesce((a.parts->'writing'->>'timed_out')::boolean, false),
      'empty', coalesce((a.parts->'writing'->>'empty')::boolean, false),
      'evaluated', coalesce((a.parts->'writing'->>'empty')::boolean, false)
                   or exists (select 1 from public.writing_evaluations ev
                              where ev.submission_id = public._uuid_or_null(a.parts->'writing'->>'submission_id'))),
    'speaking', jsonb_build_object(
      'started', (a.parts->'speaking'->>'prep_started_at') is not null,
      'prep_deadline', a.parts->'speaking'->>'prep_deadline', 'deadline', a.parts->'speaking'->>'deadline',
      'production_started_at', a.parts->'speaking'->>'production_started_at',
      'phase', case when (a.parts->'speaking'->>'attempt_id') is not null or coalesce((a.parts->'speaking'->>'missed')::boolean, false) then 'done'
                    when (a.parts->'speaking'->>'prep_started_at') is null then 'not_started'
                    when (a.parts->'speaking'->>'deadline') is null then 'open'
                    when (a.parts->'speaking'->>'production_started_at') is null and now() < (a.parts->'speaking'->>'prep_deadline')::timestamptz then 'prep'
                    when now() <= (a.parts->'speaking'->>'deadline')::timestamptz then 'production'
                    else 'over' end,
      'missed', coalesce((a.parts->'speaking'->>'missed')::boolean, false),
      'done', (a.parts->'speaking'->>'attempt_id') is not null or coalesce((a.parts->'speaking'->>'missed')::boolean, false),
      'evaluated', coalesce((a.parts->'speaking'->>'missed')::boolean, false)
                   or exists (select 1 from public.speaking_attempts sa
                              where sa.id = public._uuid_or_null(a.parts->'speaking'->>'attempt_id')
                                and jsonb_typeof(sa.evaluation->'task_completion') = 'number')));
$$;
revoke all on function public._delf_part_state(public.delf_attempts) from public, anon, authenticated;

-- ------------------------------------------------------------------ 4. resultado: entrega vacía / sin grabación = 0
/**
 * Igual que la V1 (reglas documentadas en 20261011110000_v10_delf.sql) y además: en el examen blanco, un escrito
 * entregado vacío por tiempo vale 0 y una prueba oral empezada y no grabada a tiempo vale 0. Son notas reales
 * (no se ha producido nada), no estimaciones. Una prueba que ni se empezó sigue sin nota → no hay total.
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
  select * into v_wr from public.writing_evaluations where submission_id = public._uuid_or_null(a.parts->'writing'->>'submission_id');
  if v_wr.submission_id is not null then v_pe := round(v_wr.overall_score / 4.0, 1);
  elsif coalesce((a.parts->'writing'->>'empty')::boolean, false) then v_pe := 0;
  end if;
  select * into v_sp from public.speaking_attempts where id = public._uuid_or_null(a.parts->'speaking'->>'attempt_id') and user_id = a.user_id;
  if v_sp.id is not null and jsonb_typeof(v_sp.evaluation->'task_completion') = 'number' then
    v_po := round(((v_sp.evaluation->>'task_completion')::numeric + coalesce((v_sp.evaluation->>'grammar')::numeric, 0)
                   + coalesce((v_sp.evaluation->>'vocabulary')::numeric, 0)) / 12.0, 1);
  elsif v_sp.id is null and coalesce((a.parts->'speaking'->>'missed')::boolean, false) then v_po := 0;
  end if;

  if v_co is not null and v_ce is not null and v_pe is not null and v_po is not null then
    v_total := v_co + v_ce + v_pe + v_po;
    v_est := case when v_total >= 70 and least(v_co, v_ce, v_pe, v_po) >= 12.5 then 'solid'
                  when v_total >= 50 and least(v_co, v_ce, v_pe, v_po) >= 5 then 'close'
                  else 'not_yet' end;
  end if;

  if v_co >= 17.5 then v_strong := v_strong || '"listening"'::jsonb; end if;
  if v_ce >= 17.5 then v_strong := v_strong || '"reading"'::jsonb; end if;
  if v_pe >= 17.5 then v_strong := v_strong || '"writing"'::jsonb; end if;
  if v_po >= 17.5 then v_strong := v_strong || '"speaking"'::jsonb; end if;
  if (v_wr.vocabulary >= 70 or (v_sp.evaluation->>'vocabulary')::numeric >= 70) then v_strong := v_strong || '"vocabulary"'::jsonb; end if;
  if (v_wr.grammar >= 70 or (v_sp.evaluation->>'grammar')::numeric >= 70) then v_strong := v_strong || '"grammar"'::jsonb; end if;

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
    'writing', case when v_wr.submission_id is not null then jsonb_build_object('submission_id', v_wr.submission_id, 'score', v_wr.overall_score)
                    when (a.parts->'writing'->>'submission_id') is not null then jsonb_build_object('submission_id', a.parts->'writing'->>'submission_id', 'score', null) end,
    'writing_timed_out', coalesce((a.parts->'writing'->>'timed_out')::boolean, false),
    'speaking_missed', coalesce((a.parts->'speaking'->>'missed')::boolean, false),
    'speaking', case when v_sp.id is not null then jsonb_build_object('attempt_id', v_sp.id, 'transcript', left(v_sp.transcript, 600),
        'evaluated', v_po is not null, 'feedback', v_sp.evaluation->>'task_feedback_es',
        'errors', coalesce(v_sp.evaluation->'errors', '[]'::jsonb)) end);
end; $$;
revoke all on function public._delf_result(public.delf_attempts) from public, anon, authenticated;

create or replace function public._delf_attempt_json(a public.delf_attempts)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', a.id, 'mode', a.mode, 'status', a.status, 'started_at', a.started_at, 'finished_at', a.finished_at,
    -- hora del servidor: el cliente calcula el tiempo restante con su diferencia respecto a su reloj
    'server_now', now(),
    'exam', public._delf_exam_json(e, public._support_lang(a.user_id)),
    'parts', public._delf_part_state(a),
    'result', case when a.status = 'finished' then a.result
                   when a.mode = 'training' then public._delf_result(a) end)
  from public.delf_exams e where e.id = a.exam_id;
$$;
revoke all on function public._delf_attempt_json(public.delf_attempts) from public, anon, authenticated;

-- get_delf_attempt / start_delf_attempt pasan a cerrar lo que el tiempo ya cerró (por eso dejan de ser stable)
create or replace function public.get_delf_attempt(p_attempt_id uuid)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare a public.delf_attempts;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = auth.uid() for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  a := public._delf_autoclose(a);
  return public._delf_attempt_json(a);
end; $$;

create or replace function public.start_delf_attempt(p_exam_id bigint, p_mode text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_mode not in ('training', 'mock') then raise exception 'Modo no válido'; end if;
  if not exists (select 1 from public.delf_exams where id = p_exam_id) then raise exception 'Examen no encontrado'; end if;
  -- Retomar SIEMPRE el intento abierto (con su reloj): un examen blanco no se reinicia empezando otro
  select * into a from public.delf_attempts where user_id = v_user and exam_id = p_exam_id and mode = p_mode and status = 'in_progress'
  order by started_at desc limit 1 for update;
  if a.id is null then
    insert into public.delf_attempts (user_id, exam_id, mode) values (v_user, p_exam_id, p_mode) returning * into a;
  end if;
  a := public._delf_autoclose(a);
  return public._delf_attempt_json(a);
end; $$;

-- ------------------------------------------------------------------ 5. Production écrite / orale con reloj
/** Estado de una producción para su pantalla (incluye el borrador guardado y la hora del servidor). */
create or replace function public._delf_production_json(a public.delf_attempts, p_part text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'attempt_id', a.id, 'part', p_part, 'mode', a.mode, 'server_now', now(),
    'minutes', (e.minutes->>p_part)::int, 'prep_minutes', coalesce((e.minutes->>'speaking_prep')::int, 0),
    'state', public._delf_part_state(a)->p_part,
    'draft', case when p_part = 'writing' then coalesce(a.parts->'writing'->>'draft', '') end,
    'draft_at', case when p_part = 'writing' then a.parts->'writing'->>'draft_at' end,
    -- bloqueado = el examen blanco ya no admite cambios en esta parte
    'locked', coalesce(a.mode = 'mock' and (
      (p_part = 'writing' and ((a.parts->'writing'->>'completed_at') is not null
                               or now() > (a.parts->'writing'->>'deadline')::timestamptz + public._delf_grace()))
      or (p_part = 'speaking' and ((a.parts->'speaking'->>'attempt_id') is not null or coalesce((a.parts->'speaking'->>'missed')::boolean, false)
                                   or now() > (a.parts->'speaking'->>'deadline')::timestamptz + public._delf_grace()))), false),
    'prompt_id', case p_part when 'writing' then (select id from public.writing_prompts where slug = e.parts->>'writing')
                             else (select id from public.speaking_prompts where slug = e.parts->>'speaking') end)
  from public.delf_exams e where e.id = a.exam_id;
$$;
revoke all on function public._delf_production_json(public.delf_attempts, text) from public, anon, authenticated;

/**
 * Empieza (o retoma) la Production écrite u orale. Examen blanco: la primera llamada fija el reloj y las siguientes
 * devuelven el MISMO (salir y volver no lo para ni lo reinicia). Entrenamiento: sin reloj; si la prueba ya se hizo,
 * empezar de nuevo abre un borrador nuevo (el texto anterior sigue en Écrire).
 */
create or replace function public.start_delf_production(p_attempt_id uuid, p_part text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; e public.delf_exams; v_prep int; v_min int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_part not in ('writing', 'speaking') then raise exception 'Parte no válida'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then raise exception 'El intento ya terminó'; end if;
  a := public._delf_autoclose(a);
  select * into e from public.delf_exams where id = a.exam_id;
  v_min := coalesce((e.minutes->>p_part)::int, 20);
  v_prep := coalesce((e.minutes->>'speaking_prep')::int, 0);
  if p_part = 'writing' then
    if (a.parts->'writing'->>'started_at') is null
       or (a.mode = 'training' and (a.parts->'writing'->>'completed_at') is not null) then
      update public.delf_attempts set parts = parts || jsonb_build_object('writing', jsonb_build_object(
        'started_at', now(), 'deadline', case when a.mode = 'mock' then now() + make_interval(mins => v_min) end,
        'draft', '', 'draft_at', null,
        -- entrenamiento: el texto anterior sigue enlazado hasta que se entregue el nuevo
        'submission_id', case when a.mode = 'training' then a.parts->'writing'->>'submission_id' end))
      where id = a.id returning * into a;
    end if;
  else
    if (a.parts->'speaking'->>'prep_started_at') is null
       or (a.mode = 'training' and (a.parts->'speaking'->>'attempt_id') is not null) then
      update public.delf_attempts set parts = parts || jsonb_build_object('speaking', jsonb_build_object(
        'prep_started_at', now(),
        'prep_deadline', case when a.mode = 'mock' then now() + make_interval(mins => v_prep) end,
        -- si no se pulsa «Empezar a hablar», la producción empieza sola al acabar la preparación
        'deadline', case when a.mode = 'mock' then now() + make_interval(mins => v_prep + v_min) end,
        'attempt_id', case when a.mode = 'training' then a.parts->'speaking'->>'attempt_id' end))
      where id = a.id returning * into a;
    end if;
  end if;
  return public._delf_production_json(a, p_part);
end; $$;

/** Production orale: termina la preparación antes de tiempo y empieza la producción (el reloj de producción arranca ahora). */
create or replace function public.begin_delf_speaking(p_attempt_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; e public.delf_exams;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if (a.parts->'speaking'->>'prep_started_at') is null then raise exception 'DELF_NOT_STARTED'; end if;
  select * into e from public.delf_exams where id = a.exam_id;
  if a.mode = 'mock' and (a.parts->'speaking'->>'production_started_at') is null
     and now() < (a.parts->'speaking'->>'prep_deadline')::timestamptz then
    update public.delf_attempts set parts = parts || jsonb_build_object('speaking', (parts->'speaking') || jsonb_build_object(
      'production_started_at', now(), 'deadline', now() + make_interval(mins => coalesce((e.minutes->>'speaking')::int, 10))))
    where id = a.id returning * into a;
  elsif (a.parts->'speaking'->>'production_started_at') is null then
    -- entrenamiento, o la preparación ya terminó sola: se anota cuándo empezó la producción
    update public.delf_attempts set parts = jsonb_set(parts, '{speaking,production_started_at}',
      to_jsonb(least(now(), coalesce((parts->'speaking'->>'prep_deadline')::timestamptz, now()))))
    where id = a.id returning * into a;
  end if;
  return public._delf_production_json(a, 'speaking');
end; $$;

/**
 * Guarda el borrador en el servidor (autoguardado). Examen blanco fuera de tiempo: NO se sobrescribe (se conserva lo
 * último guardado a tiempo) y se devuelve locked = true; la pantalla bloquea la edición y entrega.
 */
create or replace function public.save_delf_draft(p_attempt_id uuid, p_text text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; v_saved boolean := false;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if (a.parts->'writing'->>'started_at') is null then raise exception 'DELF_NOT_STARTED'; end if;
  if a.status = 'in_progress' and (a.parts->'writing'->>'completed_at') is null
     and (a.mode = 'training' or now() <= (a.parts->'writing'->>'deadline')::timestamptz + public._delf_grace()) then
    update public.delf_attempts set parts = jsonb_set(jsonb_set(parts, '{writing,draft}', to_jsonb(left(coalesce(p_text, ''), 4000))),
                                                      '{writing,draft_at}', to_jsonb(now()))
    where id = a.id returning * into a;
    v_saved := true;
  end if;
  a := public._delf_autoclose(a);
  return json_build_object('saved', v_saved, 'production', public._delf_production_json(a, 'writing'));
end; $$;

/**
 * Entrega la Production écrite. A tiempo: el texto enviado (con el número de palabras obligatorio).
 * Fuera de tiempo (examen blanco): se entrega el borrador guardado a tiempo y se ignora lo enviado después.
 * Devuelve el texto creado (submission_id, null si estaba vacío) para lanzar la corrección de Écrire.
 */
create or replace function public.submit_delf_writing(p_attempt_id uuid, p_text text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; v_late boolean;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then raise exception 'El intento ya terminó'; end if;
  if (a.parts->'writing'->>'started_at') is null then raise exception 'DELF_NOT_STARTED'; end if;
  if (a.parts->'writing'->>'completed_at') is not null then
    if a.mode = 'mock' then raise exception 'DELF_PART_DONE'; end if;
    raise exception 'DELF_NOT_STARTED';   -- entrenamiento: hay que abrir un borrador nuevo
  end if;
  v_late := a.mode = 'mock' and now() > (a.parts->'writing'->>'deadline')::timestamptz + public._delf_grace();
  a := public._delf_writing_finalize(a, case when v_late then a.parts->'writing'->>'draft' else p_text end, v_late);
  return json_build_object('submission_id', a.parts->'writing'->>'submission_id', 'timed_out', v_late,
                           'empty', coalesce((a.parts->'writing'->>'empty')::boolean, false),
                           'word_count', (a.parts->'writing'->>'words')::int, 'attempt', public._delf_attempt_json(a));
end; $$;

/**
 * Enlaza la grabación de Parler. Examen blanco: la prueba tiene que estar empezada, la grabación hecha antes del
 * final del tiempo (+ margen de subida y transcripción) y su duración no puede superar el tiempo de producción.
 * La Production écrite del examen blanco solo se entrega con submit_delf_writing (no se puede saltar el reloj).
 */
create or replace function public.link_delf_production(p_attempt_id uuid, p_part text, p_ref uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; e public.delf_exams; sa public.speaking_attempts;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_part not in ('writing', 'speaking') then raise exception 'Parte no válida'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then raise exception 'El intento ya terminó'; end if;
  select * into e from public.delf_exams where id = a.exam_id;
  if p_part = 'writing' then
    if a.mode = 'mock' then raise exception 'DELF_TIMED_PART'; end if;
    if not exists (select 1 from public.writing_submissions s join public.writing_prompts w on w.id = s.prompt_id
                   where s.id = p_ref and s.user_id = v_user and w.slug = e.parts->>'writing') then
      raise exception 'Texto no válido para este examen';
    end if;
    update public.delf_attempts set parts = parts || jsonb_build_object('writing', coalesce(parts->'writing', '{}'::jsonb)
      || jsonb_build_object('submission_id', p_ref, 'completed_at', now(), 'empty', false, 'timed_out', false))
    where id = a.id returning * into a;
    return public._delf_attempt_json(a);
  end if;

  select s.* into sa from public.speaking_attempts s join public.speaking_prompts p on p.id = s.prompt_id
  where s.id = p_ref and s.user_id = v_user and p.slug = e.parts->>'speaking';
  if sa.id is null then raise exception 'Grabación no válida para este examen'; end if;
  if a.mode = 'mock' then
    if (a.parts->'speaking'->>'prep_started_at') is null then raise exception 'DELF_NOT_STARTED'; end if;
    if (a.parts->'speaking'->>'attempt_id') is not null or coalesce((a.parts->'speaking'->>'missed')::boolean, false) then
      raise exception 'DELF_PART_DONE';
    end if;
    if sa.created_at < (a.parts->'speaking'->>'prep_started_at')::timestamptz
       or sa.created_at > (a.parts->'speaking'->>'deadline')::timestamptz + interval '3 minutes'
       or coalesce(sa.duration_s, 0) > 60 * coalesce((e.minutes->>'speaking')::int, 10) + 15 then
      raise exception 'DELF_TIME_UP';
    end if;
  end if;
  update public.delf_attempts set parts = parts || jsonb_build_object('speaking', coalesce(parts->'speaking', '{}'::jsonb)
    || jsonb_build_object('attempt_id', p_ref, 'at', now()))
  where id = a.id returning * into a;
  return public._delf_attempt_json(a);
end; $$;

/** Termina el intento: cierra antes lo que el tiempo cerró y las partes abiertas, y guarda el resultado. */
create or replace function public.finish_delf_attempt(p_attempt_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.delf_attempts; p text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.delf_attempts where id = p_attempt_id and user_id = v_user for update;
  if a.id is null then raise exception 'Intento no encontrado'; end if;
  if a.status = 'finished' then return public._delf_attempt_json(a); end if;
  a := public._delf_autoclose(a);
  foreach p in array array['listening', 'reading'] loop
    if a.parts ? p and (a.parts->p->>'finished_at') is null then perform public.finish_delf_part(a.id, p); end if;
  end loop;
  select * into a from public.delf_attempts where id = p_attempt_id;
  -- Examen blanco: un escrito empezado se entrega con lo que haya (borrador del servidor) y un oral empezado y no
  -- grabado queda «missed»: terminar antes de tiempo equivale a entregar.
  if a.mode = 'mock' and (a.parts->'writing'->>'started_at') is not null and (a.parts->'writing'->>'completed_at') is null then
    a := public._delf_writing_finalize(a, a.parts->'writing'->>'draft', true);
  end if;
  if a.mode = 'mock' and (a.parts->'speaking'->>'prep_started_at') is not null and (a.parts->'speaking'->>'attempt_id') is null then
    update public.delf_attempts set parts = jsonb_set(parts, '{speaking,missed}', 'true') where id = a.id returning * into a;
  end if;
  update public.delf_attempts set status = 'finished', finished_at = now(), result = public._delf_result(a) where id = a.id returning * into a;
  return public._delf_attempt_json(a);
end; $$;

-- ------------------------------------------------------------------ 6. «Mes examens»: historial y tendencias
/** Tendencia de una serie de notas en orden cronológico (reglas fijas; null = sin datos suficientes). */
create or replace function public._delf_trend(p_scores numeric[])
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v_n int := coalesce(cardinality(p_scores), 0); v_last numeric; v_prev numeric; v_delta numeric;
begin
  if v_n < 3 then return jsonb_build_object('trend', 'insufficient', 'n', v_n, 'delta', null); end if;
  v_last := p_scores[v_n];
  select avg(x) into v_prev from unnest(p_scores[greatest(1, v_n - 3):v_n - 1]) x;
  v_delta := round(v_last - v_prev, 1);
  return jsonb_build_object('trend', case when v_delta >= 2 then 'up' when v_delta <= -2 then 'down' else 'stable' end,
                            'n', v_n, 'delta', v_delta);
end; $$;
revoke all on function public._delf_trend(numeric[]) from public, anon, authenticated;

/**
 * Historial del alumno: intentos terminados por nivel y modo. Cada intento se compara SOLO con el anterior del mismo
 * nivel y modo que tenga total (delta_total). Tendencias por prueba (y del total) por nivel y modo con _delf_trend.
 */
create or replace function public.get_delf_history()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object('level', g.level, 'mode', g.mode, 'attempts', g.attempts, 'trends', g.trends)
                    order by array_position(array['A2', 'B1', 'B2'], g.level), g.mode)
    from (
      select h.level, h.mode,
        json_agg(json_build_object('id', h.id, 'exam_title', h.title, 'finished_at', h.finished_at, 'total', h.total,
                                   'estimation', h.estimation, 'scores', h.scores,
                                   'previous_total', h.prev_total, 'delta_total', round(h.total - h.prev_total, 1))
                 order by h.finished_at desc) as attempts,
        json_build_object(
          'total', public._delf_trend(array_agg(h.total order by h.finished_at) filter (where h.total is not null)),
          'listening', public._delf_trend(array_agg((h.scores->>'listening')::numeric order by h.finished_at) filter (where h.scores->>'listening' is not null)),
          'reading', public._delf_trend(array_agg((h.scores->>'reading')::numeric order by h.finished_at) filter (where h.scores->>'reading' is not null)),
          'writing', public._delf_trend(array_agg((h.scores->>'writing')::numeric order by h.finished_at) filter (where h.scores->>'writing' is not null)),
          'speaking', public._delf_trend(array_agg((h.scores->>'speaking')::numeric order by h.finished_at) filter (where h.scores->>'speaking' is not null))
        ) as trends
      from (
        select a.id, e.level, a.mode, e.title, a.finished_at, (a.result->>'total')::numeric as total,
               a.result->>'estimation' as estimation, a.result->'scores' as scores,
               (select (b.result->>'total')::numeric from public.delf_attempts b join public.delf_exams eb on eb.id = b.exam_id
                where b.user_id = a.user_id and b.status = 'finished' and b.mode = a.mode and eb.level = e.level
                  and b.finished_at < a.finished_at and (b.result->>'total') is not null
                order by b.finished_at desc limit 1) as prev_total
        from public.delf_attempts a join public.delf_exams e on e.id = a.exam_id
        where a.user_id = v_user and a.status = 'finished'
      ) h
      group by h.level, h.mode
    ) g), '[]'::json);
end; $$;

revoke all on function public.start_delf_production(uuid, text), public.begin_delf_speaking(uuid), public.save_delf_draft(uuid, text),
  public.submit_delf_writing(uuid, text), public.get_delf_history() from public, anon;
grant execute on function public.start_delf_production(uuid, text), public.begin_delf_speaking(uuid), public.save_delf_draft(uuid, text),
  public.submit_delf_writing(uuid, text), public.get_delf_history() to authenticated;

commit;
