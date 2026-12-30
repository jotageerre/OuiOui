-- =====================================================================
-- OuiOui · Test de integración de la ruta y el motor de ejercicios
--
-- Se ejecuta contra la base real DENTRO de una transacción que termina
-- en ROLLBACK: crea un usuario temporal, recorre el flujo completo y no
-- deja nada guardado.
--
--   supabase db query --linked -f supabase/tests/learning_path.test.sql
--
-- Si algo falla, se lanza una excepción con el motivo. Si todo va bien,
-- devuelve una fila con "ALL TESTS PASSED".
-- =====================================================================
begin;

-- Usuario temporal (el trigger crea su perfil)
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-00000000a11c', 'authenticated', 'authenticated',
        'path-test@ouioui.invalid', '{"username":"tester"}', now(), now());

-- Soluciones, preparadas como superusuario para que el test pueda responder bien
create temp table t_answers on commit drop as select id, answer from public.exercises;
grant select on t_answers to authenticated;

-- Corrección de respuestas escritas (funciones internas, solo como superusuario)
do $$
declare v public.exercises;
begin
  select * into v from public.exercises where slug = 'a2-u1-n2-e3';          -- t'appelles
  assert public._grade(v, '{"text":"T’appelles"}') = 'correct', 'apóstrofo tipográfico y mayúsculas';
  assert public._grade(v, '{"text":"  t''appelles !"}') = 'correct', 'espacios y puntuación';
  assert public._grade(v, '{"text":"t''apelles"}') = 'wrong', 'falta ortográfica';
  assert public._grade(v, '{}') = 'wrong', 'respuesta vacía';

  select * into v from public.exercises where slug = 'b1-u1-n2-e3';          -- est allée
  assert public._grade(v, '{"text":"est allee"}') = 'accent', 'sin acento → aviso de acentos';

  select * into v from public.exercises where type = 'MATCH_PAIRS' limit 1;
  assert public._grade(v, jsonb_build_object('pairs', v.answer->'pairs')) = 'correct', 'parejas correctas';
  assert public._grade(v, jsonb_build_object('pairs', '[["a","b"]]'::jsonb)) = 'wrong', 'parejas incorrectas';

  select * into v from public.exercises where answer ? 'index' limit 1;
  assert public._grade(v, jsonb_build_object('index', (v.answer->>'index')::int)) = 'correct', 'índice correcto';
  assert public._grade(v, '{"index":"0"}') = 'wrong', 'índice con tipo incorrecto';
end $$;

-- Integridad del contenido: todo ejercicio aprobado debe poder resolverse en la app
do $$
declare
  v_bad text;
begin
  -- ORDER_WORDS: la respuesta se puede formar con las fichas (multiconjunto de palabras normalizadas;
  -- puede haber fichas de sobra como distractores, p. ej. «de» en «Il faut boire plus d'eau»)
  select string_agg(slug, ', ') into v_bad
  from public.exercises e
  where type = 'ORDER_WORDS' and status = 'approved'
    and exists (
      select 1 from unnest(string_to_array(public._normalize_answer(e.answer->>'text'), ' ')) w
      group by w
      having count(*) > (select count(*) from jsonb_array_elements_text(e.options) o,
                           unnest(string_to_array(public._normalize_answer(o), ' ')) t where t = w));
  assert v_bad is null, 'ORDER_WORDS sin solución con sus fichas: ' || v_bad;

  -- MATCH_PAIRS: las columnas contienen exactamente los elementos de las parejas
  select string_agg(slug, ', ') into v_bad
  from public.exercises e
  where type = 'MATCH_PAIRS'
    and ((select array_agg(x order by x) from jsonb_array_elements_text(e.content->'left') x)
          <> (select array_agg(p->>0 order by p->>0) from jsonb_array_elements(e.answer->'pairs') p)
      or (select array_agg(x order by x) from jsonb_array_elements_text(e.content->'right') x)
          <> (select array_agg(p->>1 order by p->>1) from jsonb_array_elements(e.answer->'pairs') p));
  assert v_bad is null, 'MATCH_PAIRS incoherente: ' || v_bad;

  -- Opciones sin duplicados (en ORDER_WORDS las fichas sí pueden repetirse: "je … je")
  select string_agg(slug, ', ') into v_bad
  from public.exercises e
  where e.type <> 'ORDER_WORDS'
    and jsonb_array_length(options) <> (select count(distinct x) from jsonb_array_elements_text(e.options) x);
  assert v_bad is null, 'opciones repetidas: ' || v_bad;

  -- Ejercicios de audio con algo que escuchar
  select string_agg(slug, ', ') into v_bad
  from public.exercises
  where type in ('LISTEN_MULTIPLE_CHOICE', 'LISTEN_TRANSCRIBE', 'DICTATION')
    and audio_url is null and coalesce(content->>'tts_text', '') = '';
  assert v_bad is null, 'audio sin archivo ni texto: ' || v_bad;

  -- Huecos marcados en las frases que los necesitan
  select string_agg(slug, ', ') into v_bad
  from public.exercises
  where type in ('FILL_BLANK', 'CONJUGATION', 'AUXILIARY_CHOICE') and position('___' in coalesce(content->>'sentence', '')) = 0;
  assert v_bad is null, 'frase sin hueco ___: ' || v_bad;

  -- Cada nodo con ejercicios propios tiene al menos 3 (sesión mínima)
  select string_agg(n.slug, ', ') into v_bad
  from public.lesson_nodes n
  where n.kind not in ('review', 'exam', 'challenge', 'writing', 'speaking')
    and (select count(*) from public.exercises e where e.node_id = n.id and e.status = 'approved') < 3;
  assert v_bad is null, 'nodos con menos de 3 ejercicios: ' || v_bad;
end $$;

-- A partir de aquí, todo como el usuario autenticado (igual que la app)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000a11c","role":"authenticated"}';

do $$
declare
  v_path    json;
  v_first   bigint;
  v_second  bigint;
  v_start   json;
  v_session uuid;
  v_res     json;
  v_fin     json;
  v_ex      json;
  v_answer  jsonb;
  v_payload jsonb;
  v_n       int;
  v_blocked boolean;
begin
  -- 1. Ruta inicial: primer nodo disponible, segundo bloqueado
  v_path := public.get_level_path('A2');
  v_first  := (v_path->'sections'->0->'units'->0->'nodes'->0->>'id')::bigint;
  v_second := (v_path->'sections'->0->'units'->0->'nodes'->1->>'id')::bigint;
  assert (v_path->>'next_node_id')::bigint = v_first, 'el siguiente nodo debe ser el primero';
  assert v_path->'sections'->0->'units'->0->'nodes'->0->>'status' = 'available', 'primer nodo disponible';
  assert v_path->'sections'->0->'units'->0->'nodes'->1->>'status' = 'locked', 'segundo nodo bloqueado';
  assert json_array_length(v_path->'sections') >= 3, 'A2 tiene al menos 3 secciones';

  -- 2. No se puede empezar un nodo bloqueado
  v_blocked := false;
  begin
    perform public.start_session(v_second, null);
  exception when others then v_blocked := true;
  end;
  assert v_blocked, 'start_session debe rechazar un nodo bloqueado';

  -- 3. Las respuestas no son accesibles desde la app
  v_blocked := false;
  begin
    perform 1 from public.exercises limit 1;
  exception when insufficient_privilege then v_blocked := true;
  end;
  assert v_blocked, 'la tabla exercises no debe ser legible';

  -- 4. Sesión del primer nodo respondiendo todo bien
  v_start := public.start_session(v_first, null);
  v_session := (v_start->>'session_id')::uuid;
  v_n := json_array_length(v_start->'exercises');
  assert v_n between 3 and 8, 'tamaño de sesión';
  assert (v_start->>'xp_per_correct')::int = 2, '2 XP por acierto la primera vez';
  assert (v_start->'exercises'->0) ->> 'answer' is null, 'los ejercicios no incluyen la respuesta';

  for v_ex in select * from json_array_elements(v_start->'exercises') loop
    select answer into v_answer from t_answers where id = (v_ex->>'id')::bigint;
    v_res := public.submit_answer(v_session, (v_ex->>'id')::bigint, v_answer);
    assert (v_res->>'correct')::boolean, 'respuesta correcta aceptada';
    assert v_res->>'explanation' is not null, 'siempre hay explicación';
  end loop;

  -- 5. No se puede responder dos veces
  v_blocked := false;
  begin
    perform public.submit_answer(v_session, (v_start->'exercises'->0->>'id')::bigint, '{"index":0}');
  exception when others then v_blocked := true;
  end;
  assert v_blocked, 'no se puede responder dos veces';

  v_fin := public.finish_session(v_session);
  assert (v_fin->>'passed')::boolean and (v_fin->>'perfect')::boolean, 'sesión perfecta';
  assert (v_fin->>'xp_awarded')::int = v_n * 2 + 15, format('XP esperada %s, recibida %s', v_n * 2 + 15, v_fin->>'xp_awarded');
  assert (v_fin->>'next_node_id')::bigint = v_second, 'siguiente nodo desbloqueado';
  assert (select total_points from public.profiles where id = auth.uid()) = v_n * 2 + 15, 'XP sumada al perfil';
  assert json_array_length(v_fin->'new_achievements') >= 1, 'primera insignia (Premiers pas)';

  -- 6. Ruta tras completar: primero perfecto, segundo disponible
  v_path := public.get_level_path('A2');
  assert v_path->'sections'->0->'units'->0->'nodes'->0->>'status' = 'perfect', 'primer nodo perfecto';
  assert v_path->'sections'->0->'units'->0->'nodes'->1->>'status' = 'available', 'segundo nodo disponible';

  -- 7. Anti-farmeo: repetir el mismo nodo el mismo día no da XP
  v_start := public.start_session(v_first, null);
  assert (v_start->>'xp_per_correct')::int = 0, 'repetir hoy: 0 XP por acierto';
  for v_ex in select * from json_array_elements(v_start->'exercises') loop
    select answer into v_answer from t_answers where id = (v_ex->>'id')::bigint;
    perform public.submit_answer((v_start->>'session_id')::uuid, (v_ex->>'id')::bigint, v_answer);
  end loop;
  v_fin := public.finish_session((v_start->>'session_id')::uuid);
  assert (v_fin->>'xp_awarded')::int = 0, 'sin XP al repetir el mismo día';

  -- 8. Suspender: todo mal en el segundo nodo → sigue en curso, el tercero bloqueado
  v_start := public.start_session(v_second, null);
  for v_ex in select * from json_array_elements(v_start->'exercises') loop
    v_payload := '{"text":"respuesta equivocada","index":99,"pairs":[]}';
    v_res := public.submit_answer((v_start->>'session_id')::uuid, (v_ex->>'id')::bigint, v_payload);
    assert not (v_res->>'correct')::boolean, 'respuesta incorrecta rechazada';
    assert v_res->>'correct_answer' is not null, 'se muestra la solución';
  end loop;
  v_fin := public.finish_session((v_start->>'session_id')::uuid);
  assert not (v_fin->>'passed')::boolean, 'sesión suspendida';
  v_path := public.get_level_path('A2');
  assert v_path->'sections'->0->'units'->0->'nodes'->1->>'status' = 'in_progress', 'segundo nodo en curso';
  assert v_path->'sections'->0->'units'->0->'nodes'->2->>'status' = 'locked', 'tercer nodo sigue bloqueado';

  -- 9. Práctica libre de un tema de gramática
  v_start := public.start_session(null, (select id from public.grammar_topics where slug = 'a2-pronominaux'));
  assert json_array_length(v_start->'exercises') >= 5, 'práctica de gramática con ejercicios';

  -- 10. Home
  -- 3 niveles antes de v20 (C1 en el resumen del Inicio) y 4 después: los tres primeros son siempre A2, B1, B2
  assert json_array_length(public.get_home_summary()) in (3, 4), 'resumen de 3 niveles (o 4 con v20)';
  assert (select array_agg(x->>'level' order by x->>'level') from (select x from json_array_elements(public.get_home_summary()) x limit 3) q) = array['A2', 'B1', 'B2'], 'el resumen empieza por A2, B1, B2';

  -- 11. No se puede escribir progreso directamente
  v_blocked := false;
  begin
    insert into public.user_node_progress (user_id, node_id, status) values (auth.uid(), v_second, 'perfect');
  exception when insufficient_privilege then v_blocked := true;
  end;
  assert v_blocked, 'la app no puede escribir progreso directamente';
end $$;

rollback;

select 'ALL TESTS PASSED' as result;
