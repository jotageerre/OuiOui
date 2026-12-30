-- =====================================================================
-- OuiOui · Test v20 · get_home_summary / get_home con C1 sin romper A2, B1 ni B2
--   H1  el resumen devuelve 4 niveles (A2, B1, B2, C1) y los totales coinciden con los nodos reales de cada nivel
--   H2  un alumno con nivel actual C1 recibe su fila C1 en get_home (current_level = C1)
--   H3  el progreso se refleja: completar un nodo C1 sube «completed» de C1 y no cambia los demás niveles
--   H4  la firma y la seguridad de get_home_summary no cambian (SECURITY DEFINER, search_path vacío)
-- Usuario temporal y transacción con ROLLBACK. No exige que haya contenido C1 aplicado (total puede ser 0).
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000c2001', 'authenticated', 'authenticated', 'k20-a@ouioui.invalid', '{"username":"Kléo"}');

do $$
declare n_a2 int; n_b1 int; n_b2 int; n_c1 int; r json; c json; pc text;
begin
  select count(*) filter (where s.level = 'A2'), count(*) filter (where s.level = 'B1'), count(*) filter (where s.level = 'B2'), count(*) filter (where s.level = 'C1')
    into n_a2, n_b1, n_b2, n_c1
  from public.lesson_nodes n join public.course_units u on u.id = n.unit_id join public.course_sections s on s.id = u.section_id;
  create temp table t_expected on commit drop as select n_a2 a2, n_b1 b1, n_b2 b2, n_c1 c1;
  grant select on t_expected to authenticated;
  select prosecdef::text || '|' || coalesce(array_to_string(proconfig, ','), '') into pc from pg_proc where pronamespace = 'public'::regnamespace and proname = 'get_home_summary';
  assert pc = 'true|search_path=""', 'H4: SECURITY DEFINER y search_path intactos: ' || pc;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c2001","role":"authenticated"}';
do $$
declare s json; e record; row_c1 json; home json; done_before int; done_after int; v_node bigint; v_b2_before int; v_b2_after int;
begin
  s := public.get_home_summary();
  select * into e from t_expected;
  assert json_array_length(s) = 4, 'H1: el resumen debe tener 4 niveles, tiene ' || json_array_length(s);
  assert (select array_agg(x->>'level' order by x->>'level') from json_array_elements(s) x) = array['A2', 'B1', 'B2', 'C1'], 'H1: niveles A2, B1, B2, C1';
  assert (select (x->>'total')::int from json_array_elements(s) x where x->>'level' = 'A2') = e.a2, 'H1: total A2';
  assert (select (x->>'total')::int from json_array_elements(s) x where x->>'level' = 'B1') = e.b1, 'H1: total B1';
  assert (select (x->>'total')::int from json_array_elements(s) x where x->>'level' = 'B2') = e.b2, 'H1: total B2';
  assert (select (x->>'total')::int from json_array_elements(s) x where x->>'level' = 'C1') = e.c1, 'H1: total C1 = nodos C1 reales (' || e.c1 || ')';

  -- H2: nivel actual C1
  perform public.update_preferences(p_current_level => 'C1');
  home := public.get_home();
  assert home->>'current_level' = 'C1', 'H2: get_home devuelve current_level C1';
  row_c1 := (select x from json_array_elements(home->'levels') x where x->>'level' = 'C1');
  assert row_c1 is not null, 'H2: get_home incluye la fila C1';
  assert (row_c1->>'total')::int = e.c1, 'H2: total C1 en get_home';
  assert (row_c1->>'completed')::int = 0, 'H2: sin progreso todavía';
  if e.c1 > 0 then
    assert row_c1->'next' is not null and (row_c1->'next'->>'node_id') is not null, 'H2: con contenido C1 hay un «siguiente nodo»';
  end if;

  -- H3: el progreso de un nodo C1 solo cambia C1 (se inserta como el propio alumno vía RPC solo si hay contenido)
  if e.c1 > 0 then
    v_node := (row_c1->'next'->>'node_id')::bigint;
    select (x->>'completed')::int into v_b2_before from json_array_elements(home->'levels') x where x->>'level' = 'B2';
    reset role;
    insert into public.user_node_progress (user_id, node_id, status, best_score, best_total, mastery, attempts)
      values ('00000000-0000-4000-8000-0000000c2001', v_node, 'completed', 1, 1, 100, 1);
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c2001","role":"authenticated"}';
    home := public.get_home();
    assert (select (x->>'completed')::int from json_array_elements(home->'levels') x where x->>'level' = 'C1') = 1, 'H3: C1 suma 1 nodo completado';
    select (x->>'completed')::int into v_b2_after from json_array_elements(home->'levels') x where x->>'level' = 'B2';
    assert v_b2_before = v_b2_after, 'H3: B2 no cambia';
  end if;
end $$;
reset role;

select 'C1 HOME SUMMARY TESTS PASSED' as result;
rollback;
