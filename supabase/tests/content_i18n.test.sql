-- =====================================================================
-- OuiOui · Test: contenido en la lengua de apoyo (ES / EN)
--
-- Dos usuarios temporales (A en español, B en inglés) aprenden lo mismo:
-- la ruta, las sesiones, la corrección, el vocabulario, Écrire y Conversation
-- llegan en su idioma sin mezclar ES y EN. Corrección FR→EN con reglas inglesas.
-- Transacción con ROLLBACK: no deja nada guardado.
--   supabase db query --linked -f supabase/tests/content_i18n.test.sql
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000018a1', 'authenticated', 'authenticated', 'i18n-es@ouioui.invalid',
   '{"username":"Lucia","interface_language":"es-ES"}', now(), now()),
  ('00000000-0000-4000-8000-0000000018b2', 'authenticated', 'authenticated', 'i18n-en@ouioui.invalid',
   '{"username":"Emma","interface_language":"en"}', now(), now());

-- Soluciones y traducciones, preparadas como superusuario
create temp table t_ex on commit drop as select id, type, answer, explanation, prompt, i18n from public.exercises;
create temp table t_cards on commit drop as select id, spanish, i18n from public.vocabulary_cards;
grant select on t_ex, t_cards to authenticated;

-- ------------------------------------------------------------------ superusuario: corrección
do $$
declare
  v public.exercises;
  l public.exercises;
begin
  assert (select interface_language from public.profiles where id = '00000000-0000-4000-8000-0000000018b2') = 'en',
    'el idioma elegido al registrarse se guarda en el perfil';

  -- Cobertura: todo el currículo curado tiene inglés
  assert not exists (select 1 from public.exercises where source = 'curated' and not (i18n ? 'en')), 'ejercicios curados sin inglés';
  assert not exists (select 1 from public.lesson_nodes where not (i18n ? 'en')), 'nodos sin inglés';
  assert not exists (select 1 from public.grammar_topics where not (i18n ? 'en')), 'temas sin inglés';
  assert not exists (select 1 from public.learning_concepts where not (i18n ? 'en')), 'conceptos sin inglés';

  -- FR → apoyo: «Je vais au travail en bus.»
  select * into v from public.exercises where type = 'TRANSLATION_FR_ES' and content->>'source' = 'Je vais au travail en bus.';
  assert v.id is not null, 'existe el ejercicio de traducción';
  l := public._localize_exercise(v, 'en');
  assert l.prompt = 'Translate into English', 'enunciado en inglés';
  assert l.content->>'support_language' = 'en', 'la corrección sabe que la respuesta es inglesa';
  assert l.content->>'source' = 'Je vais au travail en bus.', 'el francés no se traduce';
  assert (public._grade_final(l, '{"text":"I go to work by bus."}')->>'correct')::boolean, 'respuesta canónica en inglés';
  assert (public._grade_final(l, '{"text":"i take the bus to work"}')->>'correct')::boolean, 'alternativa aceptada';
  assert not (public._grade_final(l, '{"text":"Voy al trabajo en autobús."}')->>'correct')::boolean, 'el español no vale para EN';
  assert not (public._grade_final(l, '{"text":"Go to work by bus."}')->>'correct')::boolean, 'en inglés el sujeto es obligatorio';
  assert (public._grade_final(v, '{"text":"Voy al trabajo en autobús."}')->>'correct')::boolean, 'ES sigue igual';
  assert (public._grade_final(v, '{"text":"Nosotros… no: voy al trabajo en bus"}')->>'correct') is not null, 'ES no rompe';
  assert not (public._grade_final(v, '{"text":"I go to work by bus."}')->>'correct')::boolean, 'el inglés no vale para ES';
  assert public._localize_exercise(v, 'es') = v, 'ES = columnas base';

  -- Contracciones y ortografía GB/US
  select * into v from public.exercises where i18n->'en'->'answer'->>'text' = 'Claire didn''t give in.';
  assert v.id is not null, 'existe «Claire didn''t give in»';
  l := public._localize_exercise(v, 'en');
  assert (public._grade_final(l, '{"text":"Claire did not give in"}')->>'correct')::boolean, 'contracción expandida';
  assert (public._grade_final(l, '{"text":"Claire didn’t give in."}')->>'correct')::boolean, 'apóstrofo tipográfico';
  assert public._en_canon(public._normalize_answer('I''m sure it''s my neighbour''s')) = 'i am sure it is my neighbor s', 'canon inglés';
  assert public._en_canon('we can t') = 'we can not' and public._en_canon('we won t') = 'we will not', 'can''t / won''t';
  assert public._numbers_to_words('i was 21', 'en') = 'i was twenty one', 'números en inglés';
  assert public._numbers_to_words(public._normalize_answer('twenty-one'), 'en') = 'twenty one', 'guion de los números';

  -- Parejas y opciones localizadas, mismo índice correcto
  select * into v from public.exercises where type = 'MATCH_PAIRS' and answer->'pairs' @> '[["le travail", "el trabajo"]]';
  l := public._localize_exercise(v, 'en');
  assert l.answer->'pairs' @> '[["le travail", "work"]]', 'parejas en inglés';
  assert (public._grade_final(l, jsonb_build_object('pairs', l.answer->'pairs'))->>'correct')::boolean, 'parejas EN correctas';
  assert not (public._grade_final(l, jsonb_build_object('pairs', v.answer->'pairs'))->>'correct')::boolean, 'parejas ES no valen en EN';

  select * into v from public.exercises where prompt = '¿Qué significa «le quartier»?';
  l := public._localize_exercise(v, 'en');
  assert l.prompt = 'What does «le quartier» mean?', 'pregunta traducida';
  assert l.options->>((l.answer->>'index')::int) = 'the neighbourhood', 'la opción correcta sigue en el mismo índice';
  assert l.explanation like '%neighbourhood%', 'explicación en inglés';
end $$;

set local role authenticated;

-- ------------------------------------------------------------------ B (inglés)
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000018b2","role":"authenticated"}';
do $$
declare
  v_path  json;
  v_start json;
  v_ex    json;
  v_t     record;
  v_ans   jsonb;
  v_r     json;
  v_deck  bigint;
  v_q     json;
  c       json;
  v_w     json;
  v_sc    json;
begin
  v_path := public.get_level_path('A2');
  assert v_path->'sections'->0->>'title' = 'Mon quotidien', 'los títulos franceses se quedan en francés';
  assert v_path->'sections'->0->>'description' = 'Introduce yourself, talk about your family, your home and your daily life',
    'descripción de la sección en inglés';
  assert v_path->'sections'->0->'units'->0->>'description' like 'Talk about yourself%', 'unidad en inglés';

  v_start := public.start_session((v_path->>'next_node_id')::bigint, null);
  for v_ex in select * from json_array_elements(v_start->'exercises') loop
    select * into v_t from t_ex where id = (v_ex->>'id')::bigint;
    assert v_ex->>'support_language' = 'en', 'cada ejercicio declara la lengua de apoyo';
    assert v_ex->>'prompt' = v_t.i18n->'en'->>'prompt', 'enunciado en inglés: ' || (v_ex->>'prompt');
    if v_t.type = 'TRANSLATION_FR_ES' then
      assert v_ex->>'source_language' = 'fr' and v_ex->>'target_language' = 'en', 'dirección FR→EN';
    end if;
  end loop;

  -- Responder bien el primer ejercicio con la solución inglesa
  v_ex := v_start->'exercises'->0;
  select * into v_t from t_ex where id = (v_ex->>'id')::bigint;
  v_ans := coalesce(v_t.i18n->'en'->'answer', v_t.answer);
  v_ans := case
    when v_ans ? 'index' then jsonb_build_object('index', (v_ans->>'index')::int)
    when v_ans ? 'pairs' then jsonb_build_object('pairs', v_ans->'pairs')
    else jsonb_build_object('text', v_ans->>'text') end;
  if v_t.type <> 'WRITING_SHORT' then
    v_r := public.submit_answer((v_start->>'session_id')::uuid, (v_ex->>'id')::bigint, v_ans);
    assert (v_r->>'correct')::boolean, 'respuesta inglesa correcta';
    assert v_r->>'explanation' = v_t.i18n->'en'->>'explanation', 'explicación en inglés';
  end if;

  -- Vocabulario: significados y distractores en inglés
  v_deck := public.add_catalog_deck((select id from public.vocabulary_decks where slug = 'deck-a2-verbes-etre'));
  v_q := public.get_review_queue(v_deck, 10);
  assert json_array_length(v_q->'cards') > 0, 'hay tarjetas';
  for c in select * from json_array_elements(v_q->'cards') loop
    assert c->'card'->>'meaning' = (select i18n->'en'->>'spanish' from t_cards where id = (c->'card'->>'id')::bigint), 'significado EN';
    assert not exists (select 1 from json_array_elements_text(c->'choices') x
                       join t_cards k on k.spanish = x and k.i18n->'en'->>'spanish' <> k.spanish), 'distractores sin español';
  end loop;
  assert (public.get_deck(v_deck)->'cards'->0->>'meaning') = 'to go', 'mazo en inglés';
  assert exists (select 1 from json_array_elements(public.get_vocabulary_home()->'catalog') d
                 where d->>'description' = 'Common verbs with an irregular participle.'), 'catálogo en inglés';

  -- Écrire, Parler y Conversation
  select x into v_w from json_array_elements(public.get_writing_prompts('A2')) x where x->>'slug' = 'a2-mon-weekend';
  assert v_w->>'task_es' like 'Tell a friend about your last weekend%', 'consigna de escritura en inglés';
  assert v_w->>'task_fr' like 'Raconte%', 'la consigna francesa no cambia';
  assert v_w->'objectives'->>0 = 'Use the passé composé with avoir and with être', 'objetivos en inglés';
  select x into v_sc from json_array_elements(public.get_conversation_scenarios()) x where x->>'slug' = 'restaurant';
  assert v_sc->>'title_es' = 'At the restaurant' and v_sc->>'goal_es' like 'Ask for a table%', 'escenario en inglés';
  assert (select x->>'instruction_es' from json_array_elements(public.get_speaking_prompts('A2')) x limit 1) not like '%ó%',
    'consigna oral sin acentos españoles';

  -- Cambiar de idioma en Ajustes: el servidor responde en español al instante
  perform public.update_preferences(p_interface_language => 'es-ES');
  assert public.get_level_path('A2')->'sections'->0->>'description' like 'Presentarte%', 'tras cambiar a ES';
  perform public.update_preferences(p_interface_language => 'en');
end $$;

-- ------------------------------------------------------------------ A (español): mismo contenido, en español
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000018a1","role":"authenticated"}';
do $$
declare
  v_path  json;
  v_start json;
  v_ex    json;
  v_t     record;
begin
  v_path := public.get_level_path('A2');
  assert v_path->'sections'->0->>'description' = 'Presentarte, hablar de tu familia, tu casa y tu día a día', 'sección en español';
  v_start := public.start_session((v_path->>'next_node_id')::bigint, null);
  for v_ex in select * from json_array_elements(v_start->'exercises') loop
    select * into v_t from t_ex where id = (v_ex->>'id')::bigint;
    assert v_ex->>'support_language' = 'es', 'lengua de apoyo ES';
    assert v_ex->>'prompt' = v_t.prompt, 'enunciado en español';
  end loop;
  assert exists (select 1 from json_array_elements(public.get_conversation_scenarios()) x where x->>'title_es' = 'En el restaurante'),
    'escenario en español';
end $$;

select 'ALL TESTS PASSED' as result;
rollback;
