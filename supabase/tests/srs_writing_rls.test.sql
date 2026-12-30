-- =====================================================================
-- OuiOui · Test de integración: vocabulario/SRS, errores, Écrire, Parler,
-- preferencias, XP y separación entre usuarios (RLS).
--
-- Se ejecuta DENTRO de una transacción que termina en ROLLBACK, con dos
-- usuarios temporales (A y B). No deja nada guardado.
--   supabase db query --linked -f supabase/tests/srs_writing_rls.test.sql
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000aa', 'authenticated', 'authenticated', 'srs-a@ouioui.invalid', '{"username":"Ana"}', now(), now()),
  ('00000000-0000-4000-8000-0000000000bb', 'authenticated', 'authenticated', 'srs-b@ouioui.invalid', '{"username":"Bea"}', now(), now());

-- Corrección de "Fais une phrase" (grupos de alternativas) como superusuario
do $$
declare v public.exercises;
begin
  select * into v from public.exercises where type = 'WRITING_SHORT' and content->>'model_answer' ilike '%acheté du pain%';
  assert v.id is not null, 'existe el ejercicio de frase libre';
  assert public._grade(v, '{"text":"Hier, j''ai acheté du pain."}') = 'correct', 'frase válida';
  assert public._grade(v, '{"text":"Hier j''ai achete du pain chez moi"}') = 'correct', 'sin acentos también vale';
  assert public._grade(v, '{"text":"pain"}') = 'wrong', 'demasiado corta';
  assert public._grade(v, '{"text":"Hier, j''ai mangé du fromage."}') = 'wrong', 'sin las palabras pedidas';
  assert public._correct_display(v) like '%acheté du pain%', 'se muestra la frase modelo';

  -- Normalización de lemas (anti-duplicados), igual que en _shared/french.ts
  assert public._normalize_lemma(' La Valise ') = 'valise', 'artículo y mayúsculas';
  assert public._normalize_lemma('l’avion') = 'avion', 'artículo elidido con apóstrofo tipográfico';
  assert public._normalize_lemma('lever') = 'lever', 'no recorta palabras que empiezan como un artículo';
  assert public._normalize_lemma('Week-end') = 'week end', 'guiones';
  assert public._normalize_lemma('se lever') = 'se lever', 'conserva el pronombre reflexivo';
end $$;

set local role authenticated;

-- ===================================================================== A
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000aa","role":"authenticated"}';
do $$
declare
  v_deck   bigint;
  v_q      json;
  v_card   bigint;
  v_r      json;
  v_blocked boolean;
  v_prefs  json;
  v_sub    json;
  v_home   json;
  v_stats  json;
  v_xp_before int;
begin
  -- Preferencias: solo valores permitidos
  v_prefs := public.update_preferences(10, 'Europe/Madrid', true, 'A2');
  assert (v_prefs->>'daily_new_cards')::int = 10, 'nuevas por día guardadas';
  v_blocked := false;
  begin perform public.update_preferences(7); exception when others then v_blocked := true; end;
  assert v_blocked, 'no se aceptan valores arbitrarios de nuevas por día';

  -- Añadir un mazo de OuiOui
  v_deck := public.add_catalog_deck((select id from public.vocabulary_decks where slug = 'deck-a2-verbes-etre'));
  assert v_deck is not null, 'mazo añadido';
  assert public.add_catalog_deck((select id from public.vocabulary_decks where slug = 'deck-a2-verbes-etre')) = v_deck, 'añadir dos veces no duplica';
  assert (public.get_review_counts()->>'new')::int = 10, 'límite diario de nuevas respetado (10 de 15)';

  -- Cola: solo nuevas, con la vista previa del planificador
  v_q := public.get_review_queue(v_deck, 40, 0);
  assert json_array_length(v_q->'cards') = 10, 'la cola respeta el límite de nuevas';
  assert (v_q->'cards'->0->>'mode') = 'recall', 'las tarjetas nuevas se estudian con recuerdo activo';
  assert (v_q->'cards'->0->'preview'->>'again')::timestamptz between now() + interval '59 seconds' and now() + interval '61 seconds',
    'Otra vez en una tarjeta nueva = 1 minuto';
  assert (v_q->'cards'->0->'preview'->>'easy')::timestamptz > now() + interval '7 days', 'Fácil gradúa a varios días';
  assert json_array_length(v_q->'cards'->0->'choices') = 4, 'opciones para el modo de elección';

  -- Repasar: Otra vez → aprendizaje, minuto 1; XP +1
  v_card := (v_q->'cards'->0->'card'->>'id')::bigint;
  v_xp_before := (select total_points from public.profiles where id = auth.uid());
  v_r := public.review_card(v_card, 1, 'recall', null, 4000, v_deck);
  assert (v_r->>'state')::int = 1, 'Otra vez → estado aprendizaje';
  assert (v_r->>'xp')::int = 1, 'XP por repasar una tarjeta que tocaba';
  assert (select total_points from public.profiles where id = auth.uid()) = v_xp_before + 1, 'XP sumada al perfil';
  assert exists (select 1 from public.user_errors where user_id = auth.uid() and concept = 'vocabulaire'), 'Otra vez registra un error de vocabulario';

  -- Repetir inmediatamente una tarjeta que aún no toca: sin XP
  v_r := public.review_card(v_card, 3, 'recall', null, 3000, v_deck);
  assert (v_r->>'xp')::int = 0, 'no hay XP por repasar antes de tiempo';

  -- Modo comprobable mal respondido → se fuerza Otra vez
  v_card := (v_q->'cards'->1->'card'->>'id')::bigint;
  v_r := public.review_card(v_card, 4, 'produce', false, 5000, v_deck);
  assert (v_r->>'rating')::int = 1, 'respuesta incorrecta fuerza Otra vez aunque se pulse Fácil';

  -- Tarjeta que no está en mis mazos → rechazada
  v_blocked := false;
  begin
    perform public.review_card((select c.id from public.vocabulary_cards c
      where not exists (select 1 from public.deck_cards dc where dc.card_id = c.id and dc.deck_id = v_deck) limit 1), 3);
  exception when others then v_blocked := true; end;
  assert v_blocked, 'no se puede repasar una tarjeta ajena a mis mazos';

  -- Escritura directa prohibida
  v_blocked := false;
  begin
    update public.user_card_state set due = now() + interval '1 year' where user_id = auth.uid();
  exception when insufficient_privilege then v_blocked := true; end;
  assert v_blocked, 'la app no puede modificar intervalos directamente';

  -- Écrire: el servidor cuenta las palabras
  v_sub := public.submit_writing((select id from public.writing_prompts where slug = 'a2-mon-enfance'),
    'Quand j''avais dix ans, j''habitais dans une petite maison avec mes parents et ma sœur. Le samedi, je jouais au foot.');
  assert (v_sub->>'word_count')::int = 21, format('recuento de palabras (%s)', v_sub->>'word_count');
  assert (v_sub->>'meets_min')::boolean is false, 'por debajo del mínimo de 40';
  assert public.get_writing_submission((v_sub->>'submission_id')::uuid) is not null, 'puedo ver mi texto';
  assert json_array_length(public.get_writing_history(10)) = 1, 'historial de escritos';

  -- Parler sin IA: autoevaluación
  assert (public.record_speaking_attempt((select id from public.speaking_prompts where slug = 'a2-rep-reserver'), 2)->>'attempt_id') is not null,
    'intento oral guardado';

  -- Home y perfil
  v_home := public.get_home();
  assert (v_home->>'streak')::int = 1, 'racha de 1 día';
  assert (v_home->'review'->>'learning')::int >= 0, 'contadores de repaso en Home';
  v_stats := public.get_profile_stats();
  assert (v_stats->>'reviews')::int = 3, 'repasos contados en el perfil';
  assert (v_stats->>'writings')::int = 1 and (v_stats->>'speaking_attempts')::int = 1, 'escritos e intentos orales en el perfil';
  assert json_array_length(public.get_errors_overview()) >= 1, 'Mis errores muestra los fallos';

  -- Mazo propio borrado no afecta a los de OuiOui
  perform public.delete_deck(v_deck);
  assert not exists (select 1 from public.vocabulary_decks where id = v_deck), 'mazo borrado';
  assert exists (select 1 from public.vocabulary_decks where slug = 'deck-a2-verbes-etre'), 'el mazo de OuiOui sigue';
  v_deck := public.add_catalog_deck((select id from public.vocabulary_decks where slug = 'deck-b1-voyage'));
end $$;

-- ===================================================================== B
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000bb","role":"authenticated"}';
do $$
declare
  v_blocked boolean;
  v_other_deck bigint;
begin
  -- B no ve nada privado de A
  assert (select count(*) from public.vocabulary_decks where owner_id is not null) = 0, 'B no ve mazos privados de A';
  assert (select count(*) from public.user_card_state) = 0, 'B no ve el estado SRS de A';
  assert (select count(*) from public.card_review_logs) = 0, 'B no ve los repasos de A';
  assert (select count(*) from public.writing_submissions) = 0, 'B no ve los escritos de A';
  assert (select count(*) from public.speaking_attempts) = 0, 'B no ve los intentos orales de A';
  assert (select count(*) from public.user_errors) = 0, 'B no ve los errores de A';
  assert json_array_length(public.get_writing_history(10)) = 0, 'historial vacío para B';

  -- B no puede usar el mazo de A aunque conozca su id
  select id into v_other_deck from public.vocabulary_decks where slug = 'deck-b1-voyage';
  v_blocked := false;
  begin
    perform public.get_review_queue((select max(id) from public.vocabulary_decks), 10, 0);
  exception when others then v_blocked := true; end;
  assert v_blocked, 'B no puede pedir la cola de un mazo que no es suyo';

  v_blocked := false;
  begin
    perform public.delete_deck((select max(id) from public.vocabulary_decks));
  exception when others then v_blocked := true; end;
  assert v_blocked, 'B no puede borrar mazos ajenos';

  -- Ni darse XP ni escribir progreso directamente
  v_blocked := false;
  begin
    update public.profiles set total_points = 99999 where id = auth.uid();
  exception when insufficient_privilege then v_blocked := true; end;
  assert v_blocked, 'nadie puede darse XP';

  v_blocked := false;
  begin
    insert into public.writing_evaluations (submission_id, user_id, overall_score, task_completion, grammar, vocabulary,
      coherence, orthography, result, model)
    values (gen_random_uuid(), auth.uid(), 100, 100, 100, 100, 100, 100, '{}', 'fake');
  exception when insufficient_privilege then v_blocked := true; end;
  assert v_blocked, 'nadie puede inventarse una evaluación';

  -- Las funciones internas no son accesibles desde la app
  v_blocked := false;
  begin
    perform public._add_daily_xp(auth.uid(), 'review', 50, 100);
  exception when insufficient_privilege then v_blocked := true; end;
  assert v_blocked, 'funciones internas bloqueadas';
end $$;

rollback;

select 'SRS / WRITING / RLS TESTS PASSED' as result;
