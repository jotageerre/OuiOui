-- =====================================================================
-- OuiOui · Test production readiness
--   R1–R5  estadísticas anónimas: sin identidad, lista cerrada, campos sensibles rechazados, cuota, nadie las lee
--   R6–R8  exportar mis datos: lo propio completo, nada de otra persona, sin anon
--   R9     borrar la cuenta borra en cascada TODO lo del alumno (también tablas v10–v12) y nada de otro
--   R10    higiene: funciones internas sin anon
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1501', 'authenticated', 'authenticated', 'c15-a@ouioui.invalid', '{"username":"Alix"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1502', 'authenticated', 'authenticated', 'c15-b@ouioui.invalid', '{"username":"Blaise"}', now(), now());
create temp table t_out (k text primary key, v jsonb) on commit drop;
grant select, insert on t_out to authenticated;
insert into t_out values ('ev0', to_jsonb((select count(*) from public.product_events)));

-- ------------------------------------------------------------------ R1–R5
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1501","role":"authenticated"}';
do $$
declare r json;
begin
  r := public.track_events(('[
    {"event": "screen_viewed", "props": {"route": "(app)/delf/[id]"}},
    {"event": "lesson_completed", "props": {"kind": "path", "total": 8, "correct": 6}},
    {"event": "evento_inventado", "props": {}},
    {"event": "writing_submitted", "props": {"full_writing_text": "Mon texte complet"}},
    {"event": "auth_error", "props": {"email": "a@b.c"}},
    {"event": "app_error", "props": {"access_token": "x"}},
    {"event": "network_error", "props": {"kind": "offline", "nested": {"a": 1}}},
    {"event": "app_error", "props": {"name": "TypeError", "message": "' || repeat('x', 200) || '"}}
  ]')::jsonb, 'android', '1.0.0');
  assert (r->>'accepted')::int = 2, 'R2/R3: solo los 2 eventos válidos: ' || r::text;
  -- R5: nadie las lee desde la app
  begin
    perform 1 from public.product_events limit 1;
    assert false, 'R5: product_events legible';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  -- R1: sin identidad
  assert (select count(*) from public.product_events) = (select (v #>> '{}')::int from t_out where k = 'ev0') + 2, 'R1: 2 eventos';
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'product_events'
                     and column_name in ('user_id', 'device_id', 'email', 'session_id')), 'R1: la tabla no tiene columnas de identidad';
  assert exists (select 1 from public.product_events where event = 'lesson_completed' and props = '{"kind": "path", "total": 8, "correct": 6}'
                 and platform = 'android' and app_version = '1.0.0'), 'R1: propiedades y versión';
  -- R4: cuota por hora
  update public.product_event_quota set n = 600 where user_id = '00000000-0000-4000-8000-0000000c1501';
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1501","role":"authenticated"}';
do $$
declare r json;
begin
  r := public.track_events('[{"event": "app_opened"}]'::jsonb);
  assert (r->>'accepted')::int = 0 and (r->>'quota')::boolean, 'R4: cuota alcanzada';
end $$;
reset role;

-- ------------------------------------------------------------------ R6–R8: exportar
do $$
begin
  insert into public.favorites (user_id, kind, text_fr, detail) values ('00000000-0000-4000-8000-0000000c1501', 'phrase', 'Je voudrais un café.', 'Querría un café.'),
    ('00000000-0000-4000-8000-0000000c1502', 'phrase', 'Secret de B', null);
  insert into public.notebook_entries (user_id, text_fr) values ('00000000-0000-4000-8000-0000000c1501', 'Il faut que je parte.');
  insert into public.learning_evidence (user_id, source, skill, concept, outcome, ref_table, ref_id)
  values ('00000000-0000-4000-8000-0000000c1501', 'practice', 'grammar', 'subjonctif', 0, 'test', 'r6');
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1501","role":"authenticated"}';
do $$
declare x json;
begin
  x := public.export_my_data();
  assert x->>'format' = 'ouioui-export-1' and x->'account'->>'email' = 'c15-a@ouioui.invalid', 'R6: cuenta propia';
  assert x->'profile'->>'username' = 'Alix', 'R6: perfil';
  assert json_array_length(x->'favorites') = 1 and x->'favorites'->0->>'text' = 'Je voudrais un café.', 'R6: favoritos';
  assert json_array_length(x->'notebook') = 1 and json_array_length(x->'learning_evidence') = 1, 'R6: carnet y evidencias';
  assert x::text not like '%Secret de B%' and x::text not like '%c15-b@%', 'R7: nada de otra persona';
  assert x::text !~* '(access_token|refresh_token|encrypted_password|service_role)', 'R7: sin secretos';
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.export_my_data()', 'execute'), 'R8: anon no exporta';
  assert not has_function_privilege('anon', 'public.track_events(jsonb, text, text)', 'execute'), 'R8: anon no envía eventos';
  assert not has_function_privilege('anon', 'public._goal_tags(text)', 'execute') and not has_function_privilege('anon', 'public._uuid_or_null(text)', 'execute'),
    'R10: funciones internas sin anon';
end $$;

-- ------------------------------------------------------------------ R9: borrar la cuenta (lo que hace delete-account con service role)
do $$
declare v_a uuid := '00000000-0000-4000-8000-0000000c1501'; v_b uuid := '00000000-0000-4000-8000-0000000c1502'; v_left int;
begin
  insert into public.delf_attempts (user_id, exam_id, mode) values (v_a, (select id from public.delf_exams limit 1), 'training');
  insert into public.notebook_corrections (user_id, entry_id, original_text)
  select v_a, id, text_fr from public.notebook_entries where user_id = v_a;
  delete from auth.users where id = v_a;
  select (select count(*) from public.profiles where id = v_a) + (select count(*) from public.favorites where user_id = v_a)
       + (select count(*) from public.notebook_entries where user_id = v_a) + (select count(*) from public.notebook_corrections where user_id = v_a)
       + (select count(*) from public.learning_evidence where user_id = v_a) + (select count(*) from public.delf_attempts where user_id = v_a)
       + (select count(*) from public.product_event_quota where user_id = v_a) into v_left;
  assert v_left = 0, 'R9: quedan ' || v_left || ' filas del alumno borrado';
  assert (select count(*) from public.favorites where user_id = v_b) = 1 and exists (select 1 from public.profiles where id = v_b), 'R9: B intacto';
end $$;

select 'READINESS TESTS PASSED' as result;
rollback;
