-- =====================================================================
-- OuiOui v5 · Contenido en varias lenguas de apoyo (ES base + EN)
--
-- La lengua que se aprende es siempre el francés. La lengua de apoyo
-- (enunciados, explicaciones, traducciones, significados) sigue la
-- interfaz del usuario: profiles.interface_language ('es-ES' | 'en').
--
-- Diseño:
--  · El español sigue en las columnas base (nada se borra ni se duplica).
--  · Cada tabla de contenido gana `i18n jsonb` = { "en": { campo: valor } }.
--    Añadir alemán, italiano… = añadir otra clave, sin copiar el currículo.
--  · El servidor localiza: _tr()/_localize_exercise() eligen el idioma del
--    usuario autenticado; si falta una traducción, se usa el español.
--  · La corrección de TRANSLATION_FR_ES usa las respuestas de la lengua de
--    apoyo (reglas inglesas: contracciones, ortografía GB/US, números).
--  · Los nombres de tipo TRANSLATION_FR_ES / TRANSLATION_ES_FR se conservan
--    por compatibilidad y significan FR→apoyo / apoyo→FR.
-- Idempotente; no borra datos ni progreso.
-- =====================================================================

-- ------------------------------------------------------------------ columnas
do $$
declare t text;
begin
  foreach t in array array[
    'course_sections', 'course_units', 'lesson_nodes', 'exercises', 'grammar_topics', 'writing_prompts',
    'speaking_prompts', 'vocabulary_decks', 'vocabulary_cards', 'learning_concepts', 'conversation_scenarios',
    'achievements', 'lessons', 'vocabulary_items', 'grammar_sections', 'audio_questions'] loop
    execute format('alter table public.%I add column if not exists i18n jsonb not null default ''{}''::jsonb', t);
    begin
      execute format('alter table public.%I add constraint %I check (jsonb_typeof(i18n) = ''object'')', t, t || '_i18n_object');
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ------------------------------------------------------------------ helpers
/** Clave de contenido de la lengua de apoyo de un usuario: 'es' (base) o 'en'. */
create or replace function public._support_lang(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case (select interface_language from public.profiles where id = p_user)
    when 'en' then 'en' else 'es' end;
$$;

/** Texto localizado: i18n->lang->campo, o el valor base (español). */
create or replace function public._tr(p_i18n jsonb, p_field text, p_base text, p_lang text)
returns text language sql immutable set search_path = '' as $$
  select case when p_lang is null or p_lang = 'es' then p_base
              else coalesce(p_i18n -> p_lang ->> p_field, p_base) end;
$$;

create or replace function public._trj(p_i18n jsonb, p_field text, p_base jsonb, p_lang text)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_lang is null or p_lang = 'es' then p_base
              else coalesce(p_i18n -> p_lang -> p_field, p_base) end;
$$;

create or replace function public._tra(p_i18n jsonb, p_field text, p_base text[], p_lang text)
returns text[] language sql immutable set search_path = '' as $$
  select case when p_lang is null or p_lang = 'es' or not coalesce(p_i18n -> p_lang ? p_field, false) then p_base
              else array(select jsonb_array_elements_text(p_i18n -> p_lang -> p_field)) end;
$$;

/** ¿El contenido existe en esa lengua? (el español siempre). Evita mezclar ES y EN. */
create or replace function public._has_lang(p_i18n jsonb, p_lang text)
returns boolean language sql immutable set search_path = '' as $$
  select p_lang is null or p_lang = 'es' or coalesce(p_i18n ? p_lang, false);
$$;

/**
 * Ejercicio con los campos de la lengua de apoyo sustituidos (enunciado, explicación,
 * opciones, contenido y respuestas). content.support_language indica la lengua a la corrección.
 */
create or replace function public._localize_exercise(p_ex public.exercises, p_lang text)
returns public.exercises language plpgsql immutable set search_path = '' as $$
declare o jsonb;
begin
  if p_lang is null or p_lang = 'es' then return p_ex; end if;
  o := p_ex.i18n -> p_lang;
  if o is null then return p_ex; end if;
  p_ex.prompt := coalesce(o ->> 'prompt', p_ex.prompt);
  p_ex.instructions := coalesce(o ->> 'instructions', p_ex.instructions);
  p_ex.explanation := coalesce(o ->> 'explanation', p_ex.explanation);
  if o ? 'options' then p_ex.options := o -> 'options'; end if;
  if o ? 'content' then p_ex.content := o -> 'content'; end if;
  if o ? 'answer' then p_ex.answer := o -> 'answer'; end if;
  if o ? 'accepted_answers' then
    p_ex.accepted_answers := array(select jsonb_array_elements_text(o -> 'accepted_answers'));
  end if;
  p_ex.content := coalesce(p_ex.content, '{}'::jsonb) || jsonb_build_object('support_language', p_lang);
  return p_ex;
end; $$;

revoke execute on function public._support_lang(uuid), public._tr(jsonb, text, text, text), public._trj(jsonb, text, jsonb, text),
  public._tra(jsonb, text, text[], text), public._has_lang(jsonb, text), public._localize_exercise(public.exercises, text)
  from public, anon, authenticated;

-- ------------------------------------------------------------------ ejercicio público
create or replace function public._public_exercise(p_ex public.exercises)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_lang text := public._support_lang(auth.uid());
  e public.exercises := public._localize_exercise(p_ex, v_lang);
  v_support text := case v_lang when 'en' then 'en' else 'es' end;
begin
  return json_build_object(
    'id', e.id, 'type', e.type, 'level', e.level, 'skill', e.skill,
    'prompt', e.prompt, 'instructions', e.instructions, 'content', e.content,
    'options', e.options, 'difficulty', e.difficulty, 'audio_url', e.audio_url,
    'support_language', v_support,
    -- Dirección de la traducción (los nombres de tipo se conservan por compatibilidad)
    'source_language', case e.type when 'TRANSLATION_FR_ES' then 'fr' when 'TRANSLATION_ES_FR' then v_support end,
    'target_language', case e.type when 'TRANSLATION_FR_ES' then v_support when 'TRANSLATION_ES_FR' then 'fr' end);
end; $$;
revoke execute on function public._public_exercise(public.exercises) from public, anon, authenticated;

-- ------------------------------------------------------------------ corrección en inglés
/** Forma canónica inglesa (sobre texto ya normalizado): contracciones y ortografía GB/US. */
create or replace function public._en_canon(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare s text := coalesce(p, '');
begin
  s := ' ' || s || ' ';
  s := replace(s, ' cannot ', ' can not ');
  s := replace(s, ' can t ', ' can not ');
  s := replace(s, ' won t ', ' will not ');
  s := replace(s, ' shan t ', ' shall not ');
  s := regexp_replace(s, '([a-z])n t ', '\1 not ', 'g');           -- don t → do not, isn t → is not
  s := replace(s, ' i m ', ' i am ');
  s := regexp_replace(s, ' (you|we|they|who|what) re ', ' \1 are ', 'g');
  s := regexp_replace(s, ' (i|you|we|they|who|would|could|should|might|must) ve ', ' \1 have ', 'g');
  s := regexp_replace(s, ' (i|you|he|she|it|we|they|that|there|who) ll ', ' \1 will ', 'g');
  s := regexp_replace(s, ' (i|you|he|she|it|we|they|that|there|who) d ', ' \1 would ', 'g');
  s := regexp_replace(s, ' (it|he|she|that|there|what|who|where|here|how) s ', ' \1 is ', 'g');
  s := replace(s, ' let s ', ' let us ');
  -- Ortografía británica → americana (se aceptan las dos)
  s := regexp_replace(s, ' (neighb|col|fav|behavi|hon|flav|harb|lab|hum|rum|savi)our', ' \1or', 'g');
  s := regexp_replace(s, ' (cent|theat|met|lit)re(s?) ', ' \1er\2 ', 'g');
  s := regexp_replace(s, ' (organi|reali|recogni|apologi|speciali|summari|emphasi|minimi|prioriti|memori|criti|analy)s(e|es|ed|ing|ation|ations)? ', ' \1z\2 ', 'g');
  s := regexp_replace(s, ' practis(e|es|ed|ing) ', ' practic\1 ', 'g');
  s := regexp_replace(s, ' (travel|cancel|model|label|fuel|level)l(ed|ing|er|ers) ', ' \1\2 ', 'g');
  s := replace(s, ' programme ', ' program ');
  s := replace(s, ' programmes ', ' programs ');
  s := regexp_replace(s, ' (learn|spell|dream|burn)t ', ' \1ed ', 'g');
  s := replace(s, ' mum ', ' mom ');
  s := replace(s, ' till ', ' until ');
  return btrim(regexp_replace(s, '\s+', ' ', 'g'));
end; $$;

-- Cifras sueltas (0–100) → palabras, en español, francés o inglés. Se aplica a ambos lados.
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
  en_units text[] := array['zero','one','two','three','four','five','six','seven','eight','nine','ten',
    'eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
  en_tens  text[] := array['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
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
      elsif p_lang = 'en' then
        -- «twenty-one» → «twenty one» tras _normalize_answer
        w := case when n = 100 then 'one hundred' when n < 20 then en_units[n + 1]
                  when n % 10 = 0 then en_tens[n / 10 + 1]
                  else en_tens[n / 10 + 1] || ' ' || en_units[n % 10 + 1] end;
      else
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

/**
 * { grade: 'correct'|'accent'|'wrong', matched, equivalent } SIN la política de acentos.
 * Lengua de la respuesta: francés, o la de apoyo (content.support_language) en FR→apoyo.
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

  v_lang := case when p_ex.type = 'TRANSLATION_FR_ES' then coalesce(p_ex.content->>'support_language', 'es') else 'fr' end;
  v_given := public._normalize_answer(p_answer->>'text');
  if v_given = '' then return jsonb_build_object('grade', 'wrong', 'matched', null, 'equivalent', false); end if;
  if v_lang = 'en' then v_given := public._en_canon(v_given); end if;
  v_given_n := public._numbers_to_words(v_given, v_lang);
  if v_lang = 'es' then
    v_allowed := public._fr_subjects_as_es(p_ex.content->>'source');
  end if;

  foreach v_cand in array array_prepend(p_ex.answer->>'text', p_ex.accepted_answers) loop
    v_cand_n := public._normalize_answer(v_cand);
    if v_lang = 'en' then v_cand_n := public._en_canon(v_cand_n); end if;
    v_cand_n := public._numbers_to_words(v_cand_n, v_lang);
    if v_lang = 'es' then
      -- Pronombres que añade el alumno: deben estar en la solución o justificarlos el francés
      v_ok := public._es_subjects_in(v_given_n) <@ (public._es_subjects_in(v_cand_n) || v_allowed);
      v_g := public._es_drop_subjects(v_given_n);
      v_c := public._es_drop_subjects(v_cand_n);
    else
      -- Inglés y francés: el sujeto es obligatorio, no se elimina nada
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

revoke execute on function public._en_canon(text), public._numbers_to_words(text, text), public._grade_detail(public.exercises, jsonb)
  from public, anon, authenticated;

-- ------------------------------------------------------------------ submit_answer v5 (localizado)
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session public.practice_sessions;
  v_ex      public.exercises;
  v_res     jsonb;
  v_correct boolean;
  v_hearts  int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' or length(p_answer::text) > 4000 then
    raise exception 'Respuesta no válida';
  end if;

  select * into v_session from public.practice_sessions where id = p_session_id and user_id = v_user for update;
  if not found then raise exception 'Sesión no encontrada'; end if;
  if v_session.finished_at is not null then raise exception 'La sesión ya terminó'; end if;
  if not (p_exercise_id = any (v_session.exercise_ids)) then raise exception 'El ejercicio no pertenece a la sesión'; end if;

  select * into v_ex from public.exercises where id = p_exercise_id;
  -- Mismo idioma que el enunciado que vio el usuario: respuestas, explicación y solución
  v_ex := public._localize_exercise(v_ex, public._support_lang(v_user));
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
    'correct_answer', public._correct_display(v_ex),
    'explanation', v_ex.explanation,
    'xp', case when v_correct then v_session.xp_per_correct else 0 end,
    'hearts', v_hearts,
    'heart_lost', not v_correct and v_session.competitive,
    'out_of_hearts', v_session.competitive and v_hearts <= 0
  );
end; $$;
revoke execute on function public.submit_answer(uuid, bigint, jsonb) from public, anon;
grant execute on function public.submit_answer(uuid, bigint, jsonb) to authenticated;

-- ------------------------------------------------------------------ ruta
create or replace function public.get_level_path(p_level text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_lang   text := public._support_lang(auth.uid());
  v_result json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_level not in ('A2', 'B1', 'B2') then raise exception 'Nivel no válido'; end if;

  with pn as (select * from public._path_nodes(v_user, p_level))
  select json_build_object(
    'level', p_level,
    'next_node_id', (select node_id from pn where status in ('available', 'in_progress') order by rn limit 1),
    'completed', (select count(*) from pn where status in ('completed', 'perfect')),
    'total', (select count(*) from pn),
    'sections', coalesce((
      select json_agg(json_build_object(
        'id', s.id, 'title', public._tr(s.i18n, 'title', s.title, v_lang),
        'description', public._tr(s.i18n, 'description', s.description, v_lang), 'position', s.position,
        'units', coalesce((
          select json_agg(json_build_object(
            'id', u.id, 'title', public._tr(u.i18n, 'title', u.title, v_lang),
            'description', public._tr(u.i18n, 'description', u.description, v_lang), 'position', u.position,
            'nodes', coalesce((
              select json_agg(json_build_object(
                'id', n.id, 'kind', n.kind, 'title', public._tr(n.i18n, 'title', n.title, v_lang),
                'description', public._tr(n.i18n, 'description', n.description, v_lang),
                'position', n.position, 'grammar_topic_id', n.grammar_topic_id,
                'status', pn.status, 'mastery', pn.mastery) order by n.position)
              from public.lesson_nodes n join pn on pn.node_id = n.id
              where n.unit_id = u.id), '[]'::json)
          ) order by u.position)
          from public.course_units u where u.section_id = s.id), '[]'::json)
      ) order by s.position)
      from public.course_sections s where s.level = p_level), '[]'::json)
  ) into v_result;

  return v_result;
end; $$;

create or replace function public.get_home_summary()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_agg(json_build_object(
      'level', l.level,
      'total', (select count(*) from public._path_nodes(v_user, l.level)),
      'completed', (select count(*) from public._path_nodes(v_user, l.level) where status in ('completed', 'perfect')),
      'next', (
        select json_build_object('node_id', n.id, 'node_title', public._tr(n.i18n, 'title', n.title, v_lang), 'kind', n.kind,
                                 'grammar_topic_id', n.grammar_topic_id,
                                 'unit_title', public._tr(u.i18n, 'title', u.title, v_lang), 'unit_position', u.position,
                                 'section_title', public._tr(s.i18n, 'title', s.title, v_lang))
        from public._path_nodes(v_user, l.level) pn
        join public.lesson_nodes n on n.id = pn.node_id
        join public.course_units u on u.id = n.unit_id
        join public.course_sections s on s.id = u.section_id
        where pn.status in ('available', 'in_progress')
        order by pn.rn limit 1),
      'last_activity', (
        select max(ps.started_at) from public.practice_sessions ps
        join public.lesson_nodes n on n.id = ps.node_id
        join public.course_units u on u.id = n.unit_id
        join public.course_sections s on s.id = u.section_id
        where ps.user_id = v_user and s.level = l.level)
    ) order by l.level)
    from (values ('A2'), ('B1'), ('B2')) as l(level)
  );
end; $$;

create or replace function public._current_unit(p_user uuid, p_level text)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select json_build_object('id', u.id, 'slug', u.slug, 'title', public._tr(u.i18n, 'title', u.title, public._support_lang(p_user)),
                              'position', u.position)
     from public._path_nodes(p_user, p_level) pn
     join public.lesson_nodes n on n.id = pn.node_id
     join public.course_units u on u.id = n.unit_id
     where pn.status in ('available', 'in_progress') order by pn.rn limit 1),
    (select json_build_object('id', u.id, 'slug', u.slug, 'title', public._tr(u.i18n, 'title', u.title, public._support_lang(p_user)),
                              'position', u.position)
     from public.course_units u join public.course_sections s on s.id = u.section_id
     where s.level = p_level and exists (select 1 from public.lesson_nodes n where n.unit_id = u.id)
     order by s.position desc, u.position desc limit 1));
$$;

-- Sugerencias de temas: los curados en la lengua de apoyo; las de IA se guardan por lengua (context_key|lang)
create or replace function public.get_topic_suggestions(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_lang  text := public._support_lang(auth.uid());
  v_level text;
  v_unit  json;
  v_ai    public.ai_topic_suggestions;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_level := coalesce(p_level, (select current_level from public.profiles where id = v_user), 'A2');
  if v_level not in ('A2', 'B1', 'B2') then raise exception 'Nivel no válido'; end if;
  v_unit := public._current_unit(v_user, v_level);
  select * into v_ai from public.ai_topic_suggestions
  where level = v_level and context_key = (v_unit->>'slug') || case when v_lang = 'es' then '' else '|' || v_lang end;

  return json_build_object(
    'level', v_level,
    'unit', v_unit,
    'curated', coalesce((
      select json_agg(t order by ord) from (
        select x as t, row_number() over () as ord
        from (
          select public._trj(u.i18n, 'vocab_topics', u.vocab_topics, v_lang) as vocab_topics
          from public.course_units u join public.course_sections s on s.id = u.section_id
          where s.level = v_level and jsonb_array_length(u.vocab_topics) > 0
            and (s.position, u.position) >= (
              select s2.position, u2.position from public.course_units u2
              join public.course_sections s2 on s2.id = u2.section_id
              where u2.id = (v_unit->>'id')::bigint)
          order by s.position, u.position limit 3
        ) units, jsonb_array_elements(units.vocab_topics) x
      ) q
      where not exists (select 1 from public.vocabulary_decks d
                        where d.owner_id = v_user and d.topic_norm = public._normalize_topic(q.t->>'fr'))
    ), '[]'::json),
    'ai', case when v_ai.id is null then null else v_ai.suggestions end,
    'ai_fresh', v_ai.id is not null and v_ai.created_at > now() - interval '14 days',
    'studied', coalesce((select json_agg(distinct d.topic) from public.vocabulary_decks d where d.owner_id = v_user), '[]'::json)
  );
end; $$;

-- ------------------------------------------------------------------ conceptos débiles y errores
create or replace function public._weak_concepts(p_user uuid, p_limit int default 3)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select c.key as concept, public._tr(c.i18n, 'label', c.label, public._support_lang(p_user)) as label,
           t.id as topic_id, public._tr(t.i18n, 'title', t.title, public._support_lang(p_user)) as topic_title,
           sum(e.count)::int as errors,
           (select m.mastery from public.user_skill_mastery m where m.user_id = p_user and m.concept = c.key) as mastery
    from public.user_errors e
    join public.learning_concepts c on c.key = e.concept
    join public.grammar_topics t on t.slug = c.topic_slug
    where e.user_id = p_user and e.last_seen_at > now() - interval '30 days'
    group by c.key, c.label, c.i18n, t.id, t.title, t.i18n
    order by sum(e.count) desc, max(e.last_seen_at) desc
    limit p_limit) x;
$$;

create or replace function public.get_errors_overview()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'concept', e.concept, 'label', public._tr(c.i18n, 'label', c.label, v_lang), 'category', c.category, 'error_type', e.error_type,
      'count', e.count, 'last_source', e.last_source, 'last_seen_at', e.last_seen_at, 'sample', e.sample,
      'topic_id', t.id, 'topic_title', public._tr(t.i18n, 'title', t.title, v_lang),
      'mastery', (select m.mastery from public.user_skill_mastery m where m.user_id = v_user and m.concept = e.concept))
      order by e.last_seen_at desc)
    from public.user_errors e
    join public.learning_concepts c on c.key = e.concept
    left join public.grammar_topics t on t.slug = c.topic_slug
    where e.user_id = v_user), '[]'::json);
end; $$;

-- ------------------------------------------------------------------ vocabulario
/** Tarjeta en la lengua de apoyo. «spanish»/«example_es» se mantienen como alias de compatibilidad. */
create or replace function public._card_json(c public.vocabulary_cards, p_lang text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'french', c.french,
    'meaning', public._tr(c.i18n, 'spanish', c.spanish, p_lang),
    'spanish', public._tr(c.i18n, 'spanish', c.spanish, p_lang),
    'ipa', c.ipa, 'part_of_speech', c.part_of_speech, 'gender', c.gender, 'example_fr', c.example_fr,
    'example_translation', public._tr(c.i18n, 'example_es', c.example_es, p_lang),
    'example_es', public._tr(c.i18n, 'example_es', c.example_es, p_lang),
    'notes', public._tr(c.i18n, 'notes', c.notes, p_lang),
    'audio_word_url', c.audio_word_url, 'audio_example_url', c.audio_example_url,
    'support_language', case when public._has_lang(c.i18n, p_lang) then coalesce(p_lang, 'es') else 'es' end);
$$;
revoke execute on function public._card_json(public.vocabulary_cards, text) from public, anon, authenticated;

create or replace function public.get_review_queue(p_deck_id bigint default null, p_limit int default 40, p_extra_new int default 0,
                                                   p_learn_ahead_minutes int default 0)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_lang   text := public._support_lang(auth.uid());
  v_tz     text;
  v_now    timestamptz := now();
  v_quota  int;
  v_rquota int;
  v_ahead  timestamptz;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_ahead := v_now + make_interval(mins => least(greatest(coalesce(p_learn_ahead_minutes, 0), 0), 30));
  if p_deck_id is not null and not exists (select 1 from public.vocabulary_decks where id = p_deck_id and owner_id = v_user) then
    raise exception 'Mazo no encontrado';
  end if;
  v_tz := public._user_tz(v_user);
  v_quota := greatest((select daily_new_cards from public.profiles where id = v_user) + least(greatest(p_extra_new, 0), 50) - (
    select count(*) from public.card_review_logs l
    where l.user_id = v_user and l.state_before = 0 and public._local_date(l.reviewed_at, v_tz) = public._local_date(v_now, v_tz)), 0);
  v_rquota := public._review_quota(v_user);

  return (
    with my_cards as (
      select dc.card_id, min(dc.deck_id) as deck_id, min(d.created_at) as deck_created, min(dc.position) as pos
      from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
      where d.owner_id = v_user and (p_deck_id is null or d.id = p_deck_id)
      group by dc.card_id
    ), due_all as (
      select m.card_id, m.deck_id, case when s.state = 2 then 0 else 1 end as prio, s.due as sort_key,
             row_number() over (partition by (s.state = 2) order by s.due) as rn
      from my_cards m join public.user_card_state s on s.card_id = m.card_id and s.user_id = v_user
      where (s.state in (1, 2, 3) and s.due <= v_now) or (s.state in (1, 3) and s.due <= v_ahead)
    ), due as (
      select card_id, deck_id, prio, sort_key from due_all where prio = 1 or v_rquota is null or rn <= v_rquota
    ), fresh as (
      select m.card_id, m.deck_id, 2 as prio, null::timestamptz as sort_key
      from my_cards m
      where not exists (select 1 from public.user_card_state s where s.card_id = m.card_id and s.user_id = v_user)
      order by m.deck_created, m.pos
      limit v_quota
    ), queue as (
      select * from (select * from due union all select * from fresh) q
      order by prio, sort_key nulls last
      limit greatest(least(p_limit, 100), 1)
    )
    select json_build_object(
      'counts', json_build_object(
        'review', (select count(*) from due where prio = 0),
        'learning', (select count(*) from due where prio = 1),
        'new', (select count(*) from fresh),
        'review_postponed', (select count(*) from due_all where prio = 0) - (select count(*) from due where prio = 0)),
      'cards', coalesce(json_agg(json_build_object(
        'card', public._card_json(c, v_lang),
        'deck_id', q.deck_id,
        'state', (s0.st).state,
        'mode', public._review_mode((s0.st).state, (s0.st).stability, (s0.st).reps,
                                    public._cloze(c.example_fr, c.french) is not null),
        'cloze', public._cloze(c.example_fr, c.french),
        -- Distractores en la misma lengua de apoyo (nunca se mezclan ES y EN)
        'choices', (
          select json_agg(x.meaning order by random()) from (
            select public._tr(c.i18n, 'spanish', c.spanish, v_lang) as meaning
            union all
            (select public._tr(o.i18n, 'spanish', o.spanish, v_lang) from public.vocabulary_cards o
             where o.id <> c.id and o.level = c.level and o.status <> 'reported'
               and public._has_lang(o.i18n, v_lang)
               and public._tr(o.i18n, 'spanish', o.spanish, v_lang) <> public._tr(c.i18n, 'spanish', c.spanish, v_lang)
             order by (exists (select 1 from public.deck_cards odc where odc.card_id = o.id and odc.deck_id = q.deck_id)) desc,
                      random()
             limit 3)) x),
        'preview', public._fsrs_preview(s0.st, v_now)
      ) order by q.prio, q.sort_key nulls last), '[]'::json)
    )
    from queue q
    join public.vocabulary_cards c on c.id = q.card_id
    cross join lateral (select public._card_state(v_user, q.card_id, v_now) as st) s0
  );
end; $$;

create or replace function public.get_deck(p_deck_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.vocabulary_decks where id = p_deck_id and (owner_id = v_user or owner_id is null)) then
    raise exception 'Mazo no encontrado';
  end if;
  return (
    select json_build_object(
      'deck', json_build_object('id', d.id, 'title', public._tr(o.i18n, 'title', d.title, v_lang),
                                'topic', public._tr(o.i18n, 'topic', d.topic, v_lang), 'level', d.level, 'emoji', d.emoji,
                                'source', d.source, 'owned', d.owner_id = v_user, 'created_at', d.created_at),
      'stats', public._deck_stats(v_user, d.id),
      'cards', coalesce((
        select json_agg(public._card_json(c, v_lang) || jsonb_build_object(
          'state', s.state, 'due', s.due, 'stability', s.stability) order by dc.position)
        from public.deck_cards dc
        join public.vocabulary_cards c on c.id = dc.card_id
        left join public.user_card_state s on s.card_id = c.id and s.user_id = v_user
        where dc.deck_id = d.id), '[]'::json))
    from public.vocabulary_decks d
    -- Un mazo copiado del catálogo usa las traducciones del original
    left join public.vocabulary_decks o on o.id = coalesce(d.origin_deck_id, d.id)
    where d.id = p_deck_id);
end; $$;

create or replace function public.get_vocabulary_home()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return json_build_object(
    'settings', (select json_build_object('daily_new_cards', daily_new_cards, 'show_ipa', show_ipa,
                                          'current_level', current_level)
                 from public.profiles where id = v_user),
    'my_decks', coalesce((
      select json_agg(json_build_object(
        'id', d.id, 'title', public._tr(o.i18n, 'title', d.title, v_lang), 'topic', public._tr(o.i18n, 'topic', d.topic, v_lang),
        'level', d.level, 'emoji', d.emoji,
        'source', d.source, 'created_at', d.created_at, 'stats', public._deck_stats(v_user, d.id))
        order by d.created_at desc)
      from public.vocabulary_decks d
      left join public.vocabulary_decks o on o.id = coalesce(d.origin_deck_id, d.id)
      where d.owner_id = v_user), '[]'::json),
    'catalog', coalesce((
      select json_agg(json_build_object(
        'id', d.id, 'title', public._tr(d.i18n, 'title', d.title, v_lang), 'level', d.level, 'emoji', d.emoji,
        'description', public._tr(d.i18n, 'description', d.description, v_lang),
        'card_count', (select count(*) from public.deck_cards x where x.deck_id = d.id))
        order by d.level, d.title)
      from public.vocabulary_decks d
      where d.owner_id is null
        and not exists (select 1 from public.vocabulary_decks m where m.owner_id = v_user and m.origin_deck_id = d.id)),
      '[]'::json)
  );
end; $$;

-- ------------------------------------------------------------------ Écrire / Parler
create or replace function public.get_writing_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'title', public._tr(p.i18n, 'title', p.title, v_lang), 'task_fr', p.task_fr,
      'task_es', public._tr(p.i18n, 'task_es', p.task_es, v_lang),
      'context_es', public._tr(p.i18n, 'context_es', p.context_es, v_lang),
      'objectives', public._tra(p.i18n, 'objectives', p.objectives, v_lang), 'hint_words', p.hint_words, 'min_words', p.min_words,
      'max_words', p.max_words, 'text_type', p.text_type, 'node_id', p.node_id,
      'attempts', (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id),
      'best_score', (select max(e.overall_score) from public.writing_evaluations e
                     join public.writing_submissions s on s.id = e.submission_id
                     where s.user_id = v_user and s.prompt_id = p.id))
      order by p.level, p.id)
    from public.writing_prompts p
    where (p_level is null or p.level = p_level) and public._has_lang(p.i18n, v_lang)), '[]'::json);
end; $$;

create or replace function public.get_speaking_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'kind', p.kind, 'prompt_fr', p.prompt_fr,
      'instruction_es', public._tr(p.i18n, 'instruction_es', p.instruction_es, v_lang), 'target_text', p.target_text,
      'hint_words', p.hint_words, 'model_answer', p.model_answer, 'node_id', p.node_id,
      'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
      order by p.level, p.kind, p.id)
    from public.speaking_prompts p
    where (p_level is null or p.level = p_level) and public._has_lang(p.i18n, v_lang)), '[]'::json);
end; $$;

create or replace function public.get_writing_submission(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'id', s.id, 'text', s.text, 'word_count', s.word_count, 'status', s.status, 'level', s.level,
      'created_at', s.created_at, 'previous_id', s.previous_id, 'node_id', s.node_id,
      'prompt', json_build_object('id', p.id, 'title', public._tr(p.i18n, 'title', p.title, v_lang), 'task_fr', p.task_fr,
                                  'task_es', public._tr(p.i18n, 'task_es', p.task_es, v_lang),
                                  'min_words', p.min_words, 'max_words', p.max_words, 'hint_words', p.hint_words,
                                  'objectives', public._tra(p.i18n, 'objectives', p.objectives, v_lang),
                                  'context_es', public._tr(p.i18n, 'context_es', p.context_es, v_lang), 'level', p.level,
                                  'text_type', p.text_type, 'node_id', p.node_id),
      'evaluation', (select json_build_object(
          'overall_score', e.overall_score, 'task_completion', e.task_completion, 'grammar', e.grammar,
          'vocabulary', e.vocabulary, 'coherence', e.coherence, 'orthography', e.orthography,
          'result', e.result, 'model', e.model, 'created_at', e.created_at)
        from public.writing_evaluations e where e.submission_id = s.id),
      'previous', (select json_build_object('id', ps.id, 'text', ps.text, 'created_at', ps.created_at,
          'overall_score', (select overall_score from public.writing_evaluations where submission_id = ps.id))
        from public.writing_submissions ps where ps.id = s.previous_id and ps.user_id = v_user))
    from public.writing_submissions s join public.writing_prompts p on p.id = s.prompt_id
    where s.id = p_id and s.user_id = v_user);
end; $$;

create or replace function public.get_writing_history(p_limit int default 30)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(x order by x.created_at desc) from (
      select s.id, s.created_at, s.word_count, s.status, s.level, public._tr(p.i18n, 'title', p.title, v_lang) as title,
             p.id as prompt_id, e.overall_score, left(s.text, 140) as excerpt
      from public.writing_submissions s
      join public.writing_prompts p on p.id = s.prompt_id
      left join public.writing_evaluations e on e.submission_id = s.id
      where s.user_id = v_user
      order by s.created_at desc
      limit least(greatest(p_limit, 1), 100)) x), '[]'::json);
end; $$;

-- ------------------------------------------------------------------ Conversation
create or replace function public.get_conversation_scenarios()
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'id', id, 'slug', slug, 'title_fr', title_fr,
    'title_es', public._tr(i18n, 'title_es', title_es, public._support_lang(auth.uid())), 'icon', icon,
    'user_role_es', public._tr(i18n, 'user_role_es', user_role_es, public._support_lang(auth.uid())),
    'goal_es', public._tr(i18n, 'goal_es', goal_es, public._support_lang(auth.uid())),
    'expressions', expressions) order by position), '[]'::json)
  from public.conversation_scenarios;
$$;

create or replace function public.get_conversation(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'id', c.id, 'level', c.level, 'mode', c.mode, 'status', c.status, 'user_turns', c.user_turns,
      'summary', c.summary, 'added_words', c.added_words, 'created_at', c.created_at,
      'scenario', json_build_object('id', s.id, 'slug', s.slug, 'title_fr', s.title_fr,
                                    'title_es', public._tr(s.i18n, 'title_es', s.title_es, v_lang), 'icon', s.icon,
                                    'user_role_es', public._tr(s.i18n, 'user_role_es', s.user_role_es, v_lang),
                                    'goal_es', public._tr(s.i18n, 'goal_es', s.goal_es, v_lang), 'expressions', s.expressions),
      'messages', (select coalesce(json_agg(json_build_object('id', m.id, 'role', m.role, 'content', m.content) order by m.id), '[]'::json)
                   from public.conversation_messages m where m.conversation_id = c.id))
    from public.conversations c join public.conversation_scenarios s on s.id = c.scenario_id
    where c.id = p_id and c.user_id = v_user);
end; $$;

-- ------------------------------------------------------------------ traducciones guardadas en la base de datos
-- (el currículo, los temas, los mazos y las consignas se traducen en content_v4, generado desde supabase/content)
update public.learning_concepts c set i18n = jsonb_build_object('en', jsonb_build_object('label', v.label))
from (values
  ('articles', 'Articles and partitives'), ('comprehension', 'Listening comprehension'), ('concession', 'Concession'),
  ('conditionnel_passe', 'Conditionnel passé and hypotheses'), ('connecteurs', 'Connectors and coherence'),
  ('connecteurs_logiques', 'Logical connectors and argumentation'), ('discours_indirect', 'Reported speech and sequence of tenses'),
  ('expression_orale', 'Speaking'), ('futur_anterieur', 'Futur antérieur'), ('genre_accord', 'Gender and adjective agreement'),
  ('gerondif', 'Gérondif and present participle'), ('hypotheses', 'Hypothesis and condition'),
  ('imparfait_formation', 'Imparfait: formation'), ('imparfait_usage', 'Imparfait: uses'),
  ('mise_en_relief', 'Emphasis (mise en relief)'), ('orthographe', 'Spelling and accents'),
  ('passif', 'Passive voice and nominalisation'), ('pc_accord', 'Past participle agreement'),
  ('pc_auxiliaire', 'Passé composé: avoir or être'), ('pc_formation', 'Passé composé: formation'),
  ('pc_negation', 'Negation in the passé composé'), ('pc_participe', 'Past participles'),
  ('pc_usages', 'Uses of the passé composé'), ('pc_vs_imparfait', 'Passé composé or imparfait'),
  ('possessifs', 'Possessive adjectives'), ('prepositions', 'Prepositions'), ('present', 'Present indicative'),
  ('pronominaux', 'Pronominal verbs'), ('pronoms', 'Pronouns (COD, COI, y, en)'), ('registre', 'Register (formal / informal)'),
  ('relatifs_composes', 'Compound relative pronouns'), ('subjonctif', 'Subjunctive'),
  ('subjonctif_opinion', 'Subjunctive after verbs of opinion and feeling'), ('syntaxe', 'Word order'),
  ('traduction', 'Translation'), ('vocabulaire', 'Vocabulary')
) as v(key, label)
where c.key = v.key;

update public.conversation_scenarios s set i18n = jsonb_build_object('en', jsonb_build_object(
  'title_es', v.title, 'user_role_es', v.role, 'goal_es', v.goal))
from (values
  ('restaurant', 'At the restaurant', 'You are a customer who wants to have dinner.',
   'Ask for a table, choose a set menu, ask about a dish and ask for the bill.'),
  ('hotel', 'At the hotel', 'You are a guest arriving at the hotel.',
   'Check in, ask about breakfast and sort out a problem with the room.'),
  ('entretien', 'Job interview', 'You are a candidate for a job.',
   'Introduce yourself, talk about your experience and your strengths, and ask a question about the job.'),
  ('voyage', 'Travelling', 'You are a traveller who needs a ticket.',
   'Buy a ticket, ask about times and the platform, and deal with a delay.'),
  ('universite', 'At university', 'You are an exchange student who has just arrived.',
   'Ask about the courses, the library and life on campus.')
) as v(slug, title, role, goal)
where s.slug = v.slug;

update public.achievements a set i18n = jsonb_build_object('en', jsonb_build_object('description', v.description))
from (values
  ('first_steps', 'Complete your first section'), ('studious', 'Complete 10 sections'),
  ('points_100', 'Earn 100 points'), ('points_500', 'Earn 500 points'), ('points_1000', 'Earn 1000 points'),
  ('weekly_200', 'Earn 200 points in a single week')
) as v(id, description)
where a.id = v.id;

-- Lecciones clásicas (pantallas antiguas)
update public.lessons l set i18n = jsonb_build_object('en', jsonb_build_object('description', v.description))
from (values
  ('Se présenter', 'Talk about yourself, your family and your routine'),
  ('Les voyages', 'Tell the story of a trip using the passé composé'),
  ('Le monde du travail', 'Express opinions and nuance with the subjunctive')
) as v(title, description)
where l.title = v.title;

update public.vocabulary_items i set i18n = jsonb_build_object('en', jsonb_build_object('translation_es', v.tr))
from (values
  ('la voisine', 'the neighbour'), ('le week-end', 'the weekend'), ('le quartier', 'the neighbourhood'),
  ('se lever', 'to get up'), ('le travail', 'work'), ('le frère', 'the brother'), ('rater', 'to miss (a train)'),
  ('la plage', 'the beach'), ('le séjour', 'the stay'), ('atterrir', 'to land'), ('le billet', 'the ticket'),
  ('la valise', 'the suitcase'), ('le patron', 'the boss'), ('l''embauche', 'hiring'), ('le télétravail', 'remote work'),
  ('démissionner', 'to resign'), ('le salaire', 'the salary'), ('l''entretien', 'the interview')
) as v(fr, tr)
where i.word_fr = v.fr;

update public.grammar_sections g set i18n = jsonb_build_object('en', jsonb_build_object(
  'title', v.title, 'explanation', v.explanation, 'examples', v.examples::jsonb))
from (values
  ('Los verbos pronominales', 'Pronominal verbs',
   'Verbs like se lever or s''appeler carry a pronoun that agrees with the subject: je me, tu te, il/elle se, nous nous, vous vous, ils/elles se.',
   '[{"fr": "Je me lève à 7 h.", "es": "I get up at 7."}, {"fr": "Nous nous appelons Léa et Tom.", "es": "Our names are Léa and Tom."}]'),
  ('Passé composé: avoir o être', 'Passé composé: avoir or être',
   'Most verbs use avoir. Verbs of movement (aller, partir, arriver, rester…) and pronominal verbs use être, and then the participle agrees with the subject.',
   '[{"fr": "Nous avons pris le train.", "es": "We took the train."}, {"fr": "Elle est partie en Bretagne.", "es": "She went to Brittany."}]'),
  ('El subjuntivo tras expresiones de necesidad y concesión', 'The subjunctive after expressions of necessity and concession',
   'Il faut que, bien que, pour que and avant que are followed by the subjunctive. It is formed with the present-tense ils stem + -e, -es, -e, -ions, -iez, -ent.',
   '[{"fr": "Il faut que tu finisses ce rapport.", "es": "You need to finish this report."}, {"fr": "Bien qu''il soit tard, je continue.", "es": "Even though it''s late, I''m carrying on."}]')
) as v(title_es, title, explanation, examples)
where g.title = v.title_es;

update public.audio_questions q set i18n = jsonb_build_object('en', jsonb_build_object('question', v.question, 'options', v.options::jsonb))
from (values
  ('¿A qué hora se levanta?', 'What time does she get up?', '["At 7", "At 6", "At 5"]'),
  ('¿Dónde trabaja?', 'Where does she work?', '["In a bakery", "In a bank", "In a school"]'),
  ('¿Dónde vive Julie?', 'Where does Julie live?', '["In Paris", "In Lyon", "In Marseille"]'),
  ('¿Cuántos días se quedaron?', 'How many days did they stay?', '["Seven", "Ten", "Fourteen"]'),
  ('¿Qué tiempo hizo al principio?', 'What was the weather like at first?', '["It rained", "It was sunny", "It snowed"]'),
  ('¿Cómo viajaron?', 'How did they travel?', '["By car", "By train", "By plane"]'),
  ('¿Qué deberían buscar las empresas?', 'What should companies look for?', '["More hours", "A balance between office and home", "Remote work only"]'),
  ('Según el audio, ¿qué echan de menos los empleados?', 'According to the audio, what do employees miss?', '["Their salary", "Contact with their colleagues", "Transport"]')
) as v(question_es, question, options)
where q.question = v.question_es;
