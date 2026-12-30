-- =====================================================================
-- OuiOui v4 · Equivalencia de respuestas y política de acentos
--
-- 1. accent_policy por ejercicio: 'ignore' | 'warn' | 'strict' (null = por tipo)
--      · DICTATION                → strict  (el dictado evalúa la ortografía)
--      · TRANSLATION_FR_ES        → ignore  (la respuesta está en español, lengua del alumno)
--      · resto (respuesta en francés) → warn: cuenta como acierto con aviso
-- 2. Reglas lingüísticas reutilizables (deterministas, sin IA):
--      · Español: pronombres sujeto opcionales («Nosotros nos mudamos…» = «Nos mudamos…»),
--        solo si el francés original los justifica (nous → nosotros/nosotras…).
--        «él» y «tú» solo con tilde (sin ella son artículo y posesivo).
--      · Números en cifras o en letras (10 = diez / dix).
--    Nunca cambian el tiempo verbal ni el contenido: «Nos mudaremos» sigue siendo incorrecto.
-- 3. submit_answer devuelve, además: accent_warning (según la política), matched
--    (forma correcta más cercana) y equivalent (aceptada por una regla).
-- Idempotente y sin borrar datos.
-- =====================================================================

alter table public.exercises add column if not exists accent_policy text;
do $$ begin
  alter table public.exercises add constraint exercises_accent_policy_check
    check (accent_policy is null or accent_policy in ('ignore', 'warn', 'strict'));
exception when duplicate_object then null; end $$;

create or replace function public._accent_policy(p_ex public.exercises)
returns text language sql immutable set search_path = '' as $$
  select coalesce(p_ex.accent_policy, case p_ex.type
    when 'DICTATION' then 'strict'
    when 'TRANSLATION_FR_ES' then 'ignore'
    else 'warn' end);
$$;

-- ------------------------------------------------------------- números
-- Cifras sueltas (0–100) → palabras, en español o en francés. Se aplica a ambos lados.
create or replace function public._numbers_to_words(p text, p_lang text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  es_units text[] := array['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez',
    'once','doce','trece','catorce','quince','dieciséis','diecisiete','dieciocho','diecinueve','veinte',
    'veintiuno','veintidós','veintitrés','veinticuatro','veinticinco','veintiséis','veintisiete','veintiocho','veintinueve'];
  es_tens  text[] := array['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'];
  fr_units text[] := array['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix',
    'onze','douze','treize','quatorze','quinze','seize','dix sept','dix huit','dix neuf'];
  fr_tens  text[] := array['','','vingt','trente','quarante','cinquante','soixante','soixante','quatre vingt','quatre vingt'];
  tok text;
  n int;
  w text;
  out text[] := '{}';
begin
  if p is null or p = '' then return p; end if;
  foreach tok in array string_to_array(p, ' ') loop
    if tok ~ '^[0-9]{1,3}$' and tok::int <= 100 then
      n := tok::int;
      if p_lang = 'es' then
        w := case when n = 100 then 'cien' when n < 30 then es_units[n + 1]
                  when n % 10 = 0 then es_tens[n / 10 + 1]
                  else es_tens[n / 10 + 1] || ' y ' || es_units[n % 10 + 1] end;
      else
        -- francés: «-» ya es espacio tras _normalize_answer (dix-sept → dix sept)
        w := case when n = 100 then 'cent' when n < 20 then fr_units[n + 1]
                  when n < 70 or (n >= 80 and n < 90) then
                    fr_tens[n / 10 + 1] || case when n % 10 = 0 then case when n = 80 then 's' else '' end
                                                when n % 10 = 1 and n < 80 then ' et un'
                                                else ' ' || fr_units[n % 10 + 1] end
                  when n < 80 then 'soixante' || case when n = 71 then ' et onze' else ' ' || fr_units[n - 60 + 1] end
                  else 'quatre vingt ' || fr_units[n - 80 + 1] end;
      end if;
      out := out || w;
    else
      out := out || tok;
    end if;
  end loop;
  return array_to_string(out, ' ');
end; $$;

-- ------------------------------------------------------------- pronombres sujeto (español)
-- Tokens tras los que un pronombre NO es sujeto (con ella, para él, tú y yo…): se conservan.
create or replace function public._es_keep_before()
returns text[] language sql immutable set search_path = '' as $$
  select array['a','ante','bajo','con','contra','de','desde','en','entre','hacia','hasta','para','por','según','segun',
               'sin','sobre','tras','que','como','y','e','o','u','ni','excepto','salvo','incluso','menos'];
$$;

create or replace function public._es_subject_pronouns()
returns text[] language sql immutable set search_path = '' as $$
  select array['yo','tú','él','ella','usted','nosotros','nosotras','vosotros','vosotras','ellos','ellas','ustedes'];
$$;

/** Pronombres sujeto que aparecen en una frase española ya normalizada. */
create or replace function public._es_subjects_in(p text)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  toks text[] := string_to_array(p, ' ');
  out text[] := '{}';
  i int;
begin
  for i in 1 .. coalesce(array_length(toks, 1), 0) loop
    if toks[i] = any (public._es_subject_pronouns())
       and (i = 1 or not (toks[i - 1] = any (public._es_keep_before()))) then
      out := out || toks[i];
    end if;
  end loop;
  return out;
end; $$;

/** La frase sin pronombres sujeto (forma canónica para comparar). */
create or replace function public._es_drop_subjects(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  toks text[] := string_to_array(p, ' ');
  out text[] := '{}';
  i int;
begin
  for i in 1 .. coalesce(array_length(toks, 1), 0) loop
    if toks[i] = any (public._es_subject_pronouns())
       and (i = 1 or not (toks[i - 1] = any (public._es_keep_before()))) then
      continue;
    end if;
    out := out || toks[i];
  end loop;
  return array_to_string(out, ' ');
end; $$;

/**
 * Pronombres españoles que justifica un texto francés (nous → nosotros/nosotras…).
 * Solo cuentan los pronombres en posición de sujeto: «avec elle» no justifica «ella».
 */
create or replace function public._fr_subjects_as_es(p_fr text)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  toks text[] := string_to_array(public._normalize_answer(coalesce(p_fr, '')), ' ');
  keep text[] := array['avec','pour','chez','sans','de','à','que','et','ou','sur','sous','vers','entre','contre',
                       'comme','après','avant','derrière','devant','par','selon','envers'];
  t text;
  i int;
  out text[] := '{}';
begin
  for i in 1 .. coalesce(array_length(toks, 1), 0) loop
    t := toks[i];
    if i > 1 and toks[i - 1] = any (keep) then continue; end if;
    out := out || case t
      when 'je' then array['yo'] when 'j' then array['yo']
      when 'tu' then array['tú']
      when 'il' then array['él']
      when 'elle' then array['ella']
      when 'nous' then array['nosotros','nosotras'] when 'on' then array['nosotros','nosotras']
      when 'vous' then array['usted','ustedes','vosotros','vosotras']
      when 'ils' then array['ellos']
      when 'elles' then array['ellas']
      else array[]::text[] end;
  end loop;
  return out;
end; $$;

-- ------------------------------------------------------------- corrección detallada
/**
 * Devuelve { grade: 'correct'|'accent'|'wrong', matched, equivalent } SIN aplicar
 * la política de acentos ('accent' = igual salvo acentos).
 */
create or replace function public._grade_detail(p_ex public.exercises, p_answer jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_basic text := public._grade(p_ex, p_answer);  -- reglas originales (índice, parejas, grupos, lista)
  v_lang text;
  v_given text;
  v_given_n text;
  v_cand text;
  v_cand_n text;
  v_allowed text[];
  v_g text;
  v_c text;
  v_ok boolean;
begin
  if v_basic <> 'wrong' or not (p_ex.answer ? 'text') or p_ex.answer ? 'groups'
     or p_answer is null or jsonb_typeof(p_answer) <> 'object' then
    return jsonb_build_object('grade', v_basic, 'matched', null, 'equivalent', false);
  end if;

  v_lang := case when p_ex.type = 'TRANSLATION_FR_ES' then 'es' else 'fr' end;
  v_given := public._normalize_answer(p_answer->>'text');
  if v_given = '' then return jsonb_build_object('grade', 'wrong', 'matched', null, 'equivalent', false); end if;
  v_given_n := public._numbers_to_words(v_given, v_lang);
  if v_lang = 'es' then
    v_allowed := public._fr_subjects_as_es(p_ex.content->>'source');
  end if;

  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    v_cand_n := public._numbers_to_words(public._normalize_answer(v_cand), v_lang);
    if v_lang = 'es' then
      -- Pronombres que añade el alumno: deben estar en la solución o justificarlos el francés
      v_ok := public._es_subjects_in(v_given_n) <@ (public._es_subjects_in(v_cand_n) || v_allowed);
      v_g := public._es_drop_subjects(v_given_n);
      v_c := public._es_drop_subjects(v_cand_n);
    else
      v_ok := true;
      v_g := v_given_n;
      v_c := v_cand_n;
    end if;
    if v_ok and v_g = v_c then
      return jsonb_build_object('grade', 'correct', 'matched', v_cand, 'equivalent', true);
    end if;
    if v_ok and extensions.unaccent(v_g) = extensions.unaccent(v_c) then
      return jsonb_build_object('grade', 'accent', 'matched', v_cand, 'equivalent', true);
    end if;
  end loop;
  return jsonb_build_object('grade', 'wrong', 'matched', null, 'equivalent', false);
end; $$;

/** La forma aceptada que coincide salvo acentos (para el aviso «recuerda el acento»). */
create or replace function public._accent_match(p_ex public.exercises, p_answer jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_given text := extensions.unaccent(public._normalize_answer(p_answer->>'text'));
  v_cand text;
begin
  if not (p_ex.answer ? 'text') then return null; end if;
  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    if extensions.unaccent(public._normalize_answer(v_cand)) = v_given then return v_cand; end if;
  end loop;
  return null;
end; $$;

/**
 * Nota final con la política de acentos aplicada:
 *   { correct, accent_warning, matched, equivalent, accent_error }
 */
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
    'equivalent', coalesce((d->>'equivalent')::boolean, false) and v_grade = 'correct');
end; $$;

-- ------------------------------------------------------------- submit_answer v3
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_res     jsonb;
  v_correct boolean;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' or length(p_answer::text) > 4000 then
    raise exception 'Respuesta no válida';
  end if;

  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;
  if not (p_exercise_id = any (v_session.exercise_ids)) then raise exception 'El ejercicio no pertenece a la sesión'; end if;

  select * into v_ex from public.exercises where id = p_exercise_id;
  v_res := public._grade_final(v_ex, p_answer);
  v_correct := (v_res->>'correct')::boolean;

  insert into public.exercise_attempts (session_id, user_id, exercise_id, answer, is_correct)
  values (p_session_id, v_user, p_exercise_id, p_answer, v_correct)
  on conflict (session_id, exercise_id) do nothing;
  if not found then raise exception 'Este ejercicio ya se respondió'; end if;

  perform public._record_learning(
    v_user, public._exercise_concept(v_ex), v_correct,
    case when v_session.node_id is not null then 'path' else 'practice' end,
    case when (v_res->>'accent_error')::boolean then 'spelling' else public._exercise_error_type(v_ex) end,
    case when not v_correct then jsonb_build_object(
      'wrong', left(coalesce(
                 p_answer->>'text',
                 case when jsonb_typeof(p_answer->'index') = 'number'
                      then v_ex.options->>(floor((p_answer->>'index')::numeric)::int) end,
                 ''), 200),
      'right', public._correct_display(v_ex),
      'note', left(v_ex.explanation, 300)) end);

  return json_build_object(
    'correct', v_correct,
    'accent_warning', (v_res->>'accent_warning')::boolean,
    'accent_error', (v_res->>'accent_error')::boolean,
    'matched', v_res->>'matched',
    'equivalent', (v_res->>'equivalent')::boolean,
    'correct_answer', public._correct_display(v_ex),
    'explanation', v_ex.explanation,
    'xp', case when v_correct then v_session.xp_per_correct else 0 end
  );
end; $$;

revoke all on function public._accent_policy(public.exercises), public._numbers_to_words(text, text),
  public._es_keep_before(), public._es_subject_pronouns(), public._es_subjects_in(text), public._es_drop_subjects(text),
  public._fr_subjects_as_es(text), public._grade_detail(public.exercises, jsonb), public._accent_match(public.exercises, jsonb),
  public._grade_final(public.exercises, jsonb)
  from public, anon, authenticated;
grant execute on function public.submit_answer(uuid, bigint, jsonb) to authenticated;
