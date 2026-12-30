-- =====================================================================
-- OuiOui · Test: variedad y selección adaptativa
--   · primera vez en un nodo: sus propios ejercicios
--   · «Practicar otra vez»: selección nueva en ≥ 60 % (con banco suficiente)
--   · sin firmas repetidas en una sesión, como mucho la mitad de un mismo tipo
--   · historial por variante (trigger), sesión reanudable, conceptos débiles intercalados
--   · usuario EN: solo ejercicios con inglés
-- Transacción con ROLLBACK y usuarios temporales: no deja nada guardado.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000ada01', 'authenticated', 'authenticated', 'adaptive-es@ouioui.invalid', '{"username":"Ada"}', now(), now()),
  ('00000000-0000-4000-8000-0000000ada02', 'authenticated', 'authenticated', 'adaptive-en@ouioui.invalid',
   '{"username":"Ann","interface_language":"en"}', now(), now());

create temp table t_ex on commit drop as
  select id, type, node_id, concept, template_signature, answer, options, content, i18n from public.exercises;
grant select on t_ex to authenticated;

-- Respuesta correcta (o incorrecta) para un ejercicio, como la mandaría la app
create function pg_temp.answer_for(p_id bigint, p_right boolean) returns jsonb language sql as $$
  select case
    when not p_right then case when e.answer ? 'index' then jsonb_build_object('index', ((e.answer->>'index')::int + 1) % greatest(jsonb_array_length(e.options), 2))
                               else jsonb_build_object('text', 'zzz') end
    when e.answer ? 'index' then jsonb_build_object('index', (e.answer->>'index')::int)
    when e.answer ? 'pairs' then jsonb_build_object('pairs', e.answer->'pairs')
    when e.answer ? 'groups' then jsonb_build_object('text', e.content->>'model_answer')
    else jsonb_build_object('text', e.answer->>'text') end
  from t_ex e where e.id = p_id;
$$;
grant execute on function pg_temp.answer_for(bigint, boolean) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000ada01","role":"authenticated"}';

do $$
declare
  v_n1   bigint;   -- nodo 1 (vocabulario) y nodo 2 (pronominales) de la ruta A2
  v_n2   bigint;
  v_s    json;
  v_ids1 bigint[];
  v_ids2 bigint[];
  v_ids3 bigint[];
  v_id   bigint;
  v_r    json;
  v_size int;
  v_overlap int;
  v_res  json;
  v_poss bigint;
begin
  select id into v_n1 from public.lesson_nodes where slug = 'a2-u1-n1';
  select id into v_n2 from public.lesson_nodes where slug = 'a2-u1-n2';

  -- Desbloquear el nodo 2: completar el nodo 1
  v_s := public.start_session(v_n1, null);
  foreach v_id in array (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x) loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, true));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);

  -- 1ª vez en el nodo de pronominales: mandan sus propios ejercicios
  v_s := public.start_session(v_n2, null);
  v_ids1 := (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x);
  v_size := cardinality(v_ids1);
  assert v_size between 5 and 12, 'sesión de 5–12 ejercicios';
  assert (select count(*) from t_ex where id = any (v_ids1) and node_id = v_n2) >= least(v_size - 1, (select count(*) from t_ex where node_id = v_n2)),
    'primera vez: los ejercicios del nodo';
  assert (select count(*) = count(distinct template_signature) from t_ex where id = any (v_ids1)), 'sin firmas repetidas';

  -- Historial: el trigger registra cada respuesta
  foreach v_id in array v_ids1[1:2] loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, true));
  end loop;
  assert (select count(*) from public.user_exercise_stats where user_id = auth.uid() and exercise_id = any (v_ids1)) = 2, 'historial por variante';

  -- Sesión estable: al volver se reanuda la misma
  v_r := public.start_session(v_n2, null);
  assert (v_r->>'resumed')::boolean and v_r->>'session_id' = v_s->>'session_id', 'se reanuda la sesión a medias';
  assert json_array_length(v_r->'answered') = 2, 'con las 2 respuestas dadas';

  foreach v_id in array v_ids1[3:] loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, true));
  end loop;
  v_res := public.finish_session((v_s->>'session_id')::uuid);
  assert (select status from public.user_node_progress where user_id = auth.uid() and node_id = v_n2) in ('completed', 'perfect'), 'nodo completado';

  -- «Practicar otra vez»: selección nueva (banco de 38 variantes de pronominales)
  v_s := public.start_session(v_n2, null);
  assert not (v_s->>'resumed')::boolean, 'sesión nueva';
  v_ids2 := (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x);
  v_overlap := (select count(*) from unnest(v_ids2) i where i = any (v_ids1));
  assert v_overlap <= ceil(cardinality(v_ids2) * 0.4), format('repetir el nodo: al menos 60 %% nuevo (repetidos %s de %s)', v_overlap, cardinality(v_ids2));
  assert (select count(*) = count(distinct template_signature) from t_ex where id = any (v_ids2)), 'sin firmas repetidas (2)';
  assert (select max(c) from (select count(*) c from t_ex where id = any (v_ids2) group by type) t) <= ceil(cardinality(v_ids2) * 0.5),
    'como mucho la mitad de un mismo tipo';
  foreach v_id in array v_ids2 loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, true));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);

  v_s := public.start_session(v_n2, null);
  v_ids3 := (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x);
  assert (select count(*) from unnest(v_ids3) i where i = any (v_ids2)) <= ceil(cardinality(v_ids3) * 0.4), 'tercera vez: también distinta';
  assert (select count(*) from unnest(v_ids3) i where i = any (v_ids1 || v_ids2)) < cardinality(v_ids3), 'sigue habiendo variantes nuevas';
  foreach v_id in array v_ids3 loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, true));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);

  -- Errores en posesivos (práctica del tema) → reaparecen intercalados al repetir otro nodo
  select id into v_poss from public.grammar_topics where slug = 'a2-possessifs';
  v_s := public.start_session(null, v_poss);
  foreach v_id in array (select array_agg((x->>'id')::bigint) from json_array_elements(v_s->'exercises') x) loop
    perform public.submit_answer((v_s->>'session_id')::uuid, v_id, pg_temp.answer_for(v_id, false));
  end loop;
  perform public.finish_session((v_s->>'session_id')::uuid);
  v_s := public.start_session(v_n2, null);
  assert (select count(*) from json_array_elements(v_s->'exercises') x join t_ex e on e.id = (x->>'id')::bigint
          where e.concept = 'possessifs') >= 1, 'los conceptos débiles se intercalan (≈20 %)';
  assert (select count(*) from json_array_elements(v_s->'exercises') x join t_ex e on e.id = (x->>'id')::bigint
          where e.concept = 'pronominaux') >= cardinality(v_ids1) / 2, 'el concepto del nodo sigue siendo la mayoría (≈70 %)';
end $$;

-- ------------------------------------------------------------------ usuario en inglés: nunca ejercicios sin inglés
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000ada02","role":"authenticated"}';
do $$
declare v_s json;
begin
  v_s := public.start_session(null, (select id from public.grammar_topics where slug = 'b2-subjonctif'));
  assert not exists (select 1 from json_array_elements(v_s->'exercises') x join t_ex e on e.id = (x->>'id')::bigint
                     where not (e.i18n ? 'en')), 'EN: solo ejercicios con inglés';
  assert (select count(*) from json_array_elements(v_s->'exercises') x where x->>'prompt' like 'Conjugate%' or x->>'prompt' like 'Complete%'
          or x->>'prompt' like 'Spot%' or x->>'prompt' like 'Transform%' or x->>'prompt' like 'Translate%' or x->>'prompt' like 'Choose%'
          or x->>'prompt' like 'What%' or x->>'prompt' like 'Which%' or x->>'prompt' like 'Put%' or x->>'prompt' like 'Être%'
          or x->>'prompt' like 'How%' or x->>'prompt' like 'Listen%' or x->>'prompt' like '«%') = json_array_length(v_s->'exercises'),
    'EN: enunciados en inglés';
end $$;

select 'ADAPTIVE TESTS PASSED' as result;
rollback;
