-- =====================================================================
-- OuiOui · Test: Missions, Histoires, Français réel, laboratorio de pronunciación y aislamiento
-- Usuarios temporales; las actividades con IA (Parler, Conversation) se simulan como las guardaría
-- su Edge Function. Transacción con ROLLBACK: no deja nada guardado.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-00000000a501', 'authenticated', 'authenticated', 'xp-a@ouioui.invalid', '{"username":"Ana"}', now() - interval '1 day', now()),
  ('00000000-0000-4000-8000-00000000a502', 'authenticated', 'authenticated', 'xp-b@ouioui.invalid', '{"username":"Ben","interface_language":"en"}', now(), now());

create temp table t_ex on commit drop as select id, slug, answer, options from public.exercises where context is not null;
grant select on t_ex to authenticated;
create temp table t_m on commit drop as select id, slug from public.missions;
grant select on t_m to authenticated;
create temp table t_state (mission bigint, started timestamptz) on commit drop;
grant select, insert on t_state to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000a501","role":"authenticated"}';

-- ------------------------------------------------------------------ Mission: pasos de ejercicios
do $$
declare
  v_mid bigint := (select id from t_m where slug = 'arriver-paris');
  v_m json; v_s json; v_id bigint; v_i int; v_list json;
begin
  v_list := public.get_missions();
  -- v10: los escenarios también son misiones (kind = 'scenario'); aquí se cuentan solo las misiones cortas
  assert (select count(*) from json_array_elements(v_list) x where coalesce(x->>'kind', 'mission') = 'mission') = 5, '5 misiones (4 de v6 + «Aide ton ami» de v7)';
  assert (select count(*) from json_array_elements(v_list) x where x->>'kind' = 'scenario') = 3, '3 escenarios (v10)';
  perform public.set_learning_goal('travel');
  assert (public.get_missions()->0->>'recommended')::boolean, 'con objetivo «viajar», una recomendada primero';

  v_m := public.open_mission(v_mid);
  assert json_array_length(v_m->'steps') = 5, '5 pasos';
  assert (select bool_and(x->>'status' = 'pending') from json_array_elements(v_m->'steps') x), 'todo pendiente';
  assert v_m->'steps'->2->>'speaking_prompt_id' is not null and v_m->'steps'->4->>'scenario_id' is not null, 'refs de Parler y Conversation';
  insert into t_state select v_mid, (select started_at from public.mission_progress where user_id = auth.uid() and mission_id = v_mid);

  -- Paso 1 (escucha): todo bien
  v_s := public.start_mission_step(v_mid, 0);
  assert json_array_length(v_s->'exercises') = 3, '3 ejercicios de escucha';
  foreach v_id in array (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x) loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, (select jsonb_build_object('index', (answer->>'index')::int) from t_ex where id = v_id));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);

  -- Paso 2 (lectura): falla el hueco de vocabulario (concepto «vocabulaire»)
  v_s := public.start_mission_step(v_mid, 1);
  v_i := 0;
  foreach v_id in array (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x) loop
    v_i := v_i + 1;
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id,
      (select jsonb_build_object('index', case when v_i = 4 then ((answer->>'index')::int + 1) % jsonb_array_length(options) else (answer->>'index')::int end) from t_ex where id = v_id));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);

  v_m := public.open_mission(v_mid);
  assert v_m->'steps'->0->>'status' = 'done' and (v_m->'steps'->0->>'score')::int = 100, 'paso 1 detectado (100)';
  assert v_m->'steps'->1->>'status' = 'done' and (v_m->'steps'->1->>'score')::int = 75, 'paso 2 detectado (75)';
  assert v_m->>'status' = 'in_progress', 'la misión sigue';

  -- Saltar solo se permite en pasos con IA
  begin perform public.skip_mission_step(v_mid, 0); assert false, 'no se salta un paso de ejercicios'; exception when raise_exception then null; end;
  perform public.skip_mission_step(v_mid, 3);   -- Écrire sin IA disponible
end $$;

-- ------------------------------------------------------------------ Parler y Conversation (como los guardan sus Edge Functions)
reset role;
insert into public.speaking_attempts (user_id, prompt_id, transcript, duration_s, evaluation, status, created_at)
values ('00000000-0000-4000-8000-00000000a501', (select id from public.speaking_prompts where slug = 'mission-paris-chemin'),
        'Excusez-moi, je cherche le métro.', 6.5,
        '{"task_achieved": true, "task_completion": 90, "grammar": 80, "vocabulary": 70, "errors": [{"concept": "pc_auxiliaire", "original": "x", "correction": "y", "explanation_es": "z", "error_type": "auxiliary"}], "strengths": [], "improved_version": "Excusez-moi, je cherche le métro, s''il vous plaît.", "task_feedback_es": "Bien", "tip_es": "Bien"}',
        'evaluated', now());
insert into public.conversations (user_id, scenario_id, level, mode, status, user_turns, summary, finished_at, variant, created_at)
values ('00000000-0000-4000-8000-00000000a501', (select id from public.conversation_scenarios where slug = 'voyage'), 'A2', 'text', 'finished', 4,
        '{"did_well": ["x"], "to_improve": [{"concept": "articles", "original": "a", "correction": "b", "explanation_es": "c", "error_type": "article"}], "new_vocabulary": [], "useful_expressions": [], "overall_es": "Bien"}',
        now(), 'billet', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000a501","role":"authenticated"}';

do $$
declare
  v_mid bigint := (select mission from t_state);
  v_m json; v_xp int;
begin
  v_m := public.open_mission(v_mid);
  assert v_m->>'status' = 'completed', 'misión completada al detectar todos los pasos';
  assert v_m->'steps'->3->>'status' = 'skipped', 'paso saltado';
  assert (v_m->'steps'->2->>'score')::int = 80, 'nota de Parler (media de la evaluación)';
  assert (v_m->'results'->'skills')::jsonb ?& array['listening', 'reading', 'speaking'],
    'resultados por competencia desde las evidencias';
  assert (v_m->'results'->'skills'->>'listening')::int = 100, 'escucha perfecta';
  assert (select count(*) from json_array_elements(v_m->'results'->'to_review') x
          where x->>'concept' in ('vocabulaire', 'pc_auxiliaire', 'articles')) >= 2, '«À revoir» con los conceptos fallados';
  assert (v_m->'results'->>'xp')::int = 40, 'XP de la misión';
  v_xp := (select coalesce(sum(points), 0) from public.point_events where user_id = auth.uid() and source = 'mission');
  assert v_xp = 40, 'XP registrado';
  assert exists (select 1 from public.learning_evidence where user_id = auth.uid() and source = 'mission'), 'evidencias de la misión';
end $$;

-- En una transacción now() no avanza: lo hecho antes del reinicio se mueve 1 minuto atrás
reset role;
update public.practice_sessions set started_at = started_at - interval '1 minute' where user_id = '00000000-0000-4000-8000-00000000a501';
update public.speaking_attempts set created_at = created_at - interval '1 minute' where user_id = '00000000-0000-4000-8000-00000000a501';
update public.conversations set created_at = created_at - interval '1 minute' where user_id = '00000000-0000-4000-8000-00000000a501';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000a501","role":"authenticated"}';
do $$
declare
  v_mid bigint := (select mission from t_state);
  v_m json;
begin
  -- Repetir: el XP solo se gana una vez
  v_m := public.restart_mission(v_mid);
  assert v_m->>'status' = 'in_progress' and (v_m->>'attempts')::int = 2, 'misión reiniciada';
  assert (select bool_and(x->>'status' = 'pending') from json_array_elements(v_m->'steps') x), 'lo anterior no cuenta para el nuevo intento';
end $$;

-- ------------------------------------------------------------------ Histoires
do $$
declare
  v_sid bigint := (select (x->>'id')::bigint from json_array_elements(public.get_stories()) x where x->>'slug' = 'perdu-a-paris');
  v json; v_blocked boolean := false;
begin
  v := public.get_story(v_sid);
  assert v->>'node_id' = 'debut' and json_array_length(v->'node'->'choices') = 3, 'empieza con 3 opciones';
  v := public.story_choose(v_sid, 1);                       -- buscar el metro
  assert v->>'node_id' = 'metro' and (v->'node')::jsonb ? 'question', 'la elección cambia la historia';
  assert not ((v->'node'->'question')::jsonb ? 'answer'), 'la solución no sale del servidor';
  begin perform public.story_choose(v_sid, 0); exception when raise_exception then v_blocked := true; end;
  assert v_blocked, 'hay que responder la pregunta antes de seguir';
  v := public.story_answer(v_sid, 0);
  assert (v->>'correct')::boolean and v->>'explanation' like '%RATP%', 'respuesta corregida con explicación';
  assert exists (select 1 from public.learning_evidence where user_id = auth.uid() and source = 'story'), 'evidencia de comprensión';
  v := public.story_choose(v_sid, 0);                       -- Sacré-Cœur
  v := public.story_choose(v_sid, 0);                       -- entrar en el hotel → final
  assert (v->'node'->>'end')::boolean and (v->>'xp')::int = 15, 'final con XP';
  begin perform public.story_choose(v_sid, 7); assert false, 'opción inexistente'; exception when raise_exception then null; end;
end $$;

-- ------------------------------------------------------------------ Français réel y laboratorio
do $$
declare v json; v_id bigint; v_s json;
begin
  v := public.get_real_content();
  assert json_array_length(v) = 4 and v->0->>'body_fr' is null, 'lista sin el cuerpo';
  v_id := (select (x->>'id')::bigint from json_array_elements(v) x where x->>'slug' = 'a-la-boulangerie');
  v := public.get_real_content(v_id)->0;
  assert v->>'body_fr' like '%baguette%' and json_array_length(v->'vocabulary') = 4, 'detalle con vocabulario';
  v_s := public.start_content_session(v_id);
  assert json_array_length(v_s->'exercises') = 3 and v_s->>'kind' = 'content', 'preguntas con el motor de sesiones';
  v := public.get_pronunciation_lab();
  assert v->0->>'category' = 'u_ou' and json_array_length(v) = 6, '6 categorías en orden';
  assert not exists (select 1 from json_array_elements(public.get_speaking_prompts(null)) x where x->>'slug' like 'pron-%' or x->>'slug' like 'mission-%'),
    'las frases del laboratorio y de misiones no salen en Parler';
  assert not exists (select 1 from json_array_elements(public.get_writing_prompts(null)) x where x->>'slug' like 'mission-%'), 'ni en Écrire';
end $$;

-- ------------------------------------------------------------------ B (inglés): idioma y aislamiento
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000a502","role":"authenticated"}';
do $$
declare v json; v_blocked boolean := false;
begin
  assert (select count(*) from public.mission_progress) = 0 and (select count(*) from public.story_progress) = 0, 'B no ve el progreso de A';
  begin perform count(*) from public.stories; exception when insufficient_privilege then v_blocked := true; end;
  assert v_blocked, 'la tabla de historias (con soluciones) no se lee directamente';
  v := public.open_mission((select id from t_m where slug = 'chez-le-medecin'));
  assert v->>'description' like 'Explain your symptoms%', 'misión en inglés';
  assert v->'steps'->0->>'title' = 'Explain your symptoms', 'pasos en inglés';
  assert (public.get_story((select (x->>'id')::bigint from json_array_elements(public.get_stories()) x where x->>'slug' = 'premier-jour-bureau'))
          ->'node'->>'translation') like 'It''s your first day%', 'historia con traducción inglesa';
end $$;

select 'EXPERIENCES TESTS PASSED' as result;
rollback;
