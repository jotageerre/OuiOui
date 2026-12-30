-- =====================================================================
-- OuiOui · Test v19 · compatibilidad con C1 (restricciones y RPC) sin romper A2, B1 ni B2
--   K1  todas las restricciones de nivel aceptan C1 y siguen aceptando A2/B1/B2 (y rechazan otros)
--   K2  perfil: nivel actual y objetivo C1 por las RPC del cliente; niveles inválidos siguen rechazados
--   K3  get_level_path: C1 sin secciones aún (vacío, sin error) y A2/B1/B2 intactos
--   K4  simulacros: get_delf_overview / get_delf_history siguen funcionando con los simulacros existentes
--   K5  el test de nivel NO cambia (sigue colocando como máximo en B2)
-- Usuario temporal y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1901', 'authenticated', 'authenticated', 'k19-a@ouioui.invalid', '{"username":"Kléber"}', now(), now());

-- ------------------------------------------------------------------ K1 restricciones
do $$
declare n int; bad text;
begin
  select count(*) into n from pg_constraint c
  where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''A2''::text, ''B1''::text, ''B2''::text, ''C1''::text]%';
  assert n >= 19, 'K1: ' || n || ' restricciones con C1 (esperadas ≥ 19)';
  select string_agg(c.conrelid::regclass::text, ',') into bad from pg_constraint c
  where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''B2''::text]%';
  assert bad is null, 'K1: restricciones que aún no aceptan C1: ' || coalesce(bad, '');
  -- el perfil acepta A2..C1 y rechaza el resto
  update public.profiles set current_level = 'C1' where id = '00000000-0000-4000-8000-0000000c1901';
  assert (select current_level from public.profiles where id = '00000000-0000-4000-8000-0000000c1901') = 'C1', 'K1: perfil C1';
  update public.profiles set current_level = 'A2' where id = '00000000-0000-4000-8000-0000000c1901';
  begin update public.profiles set current_level = 'A1' where id = '00000000-0000-4000-8000-0000000c1901'; assert false, 'K1: A1 aceptado';
  exception when check_violation then null; end;
  begin update public.profiles set current_level = 'C2' where id = '00000000-0000-4000-8000-0000000c1901'; assert false, 'K1: C2 aceptado';
  exception when check_violation then null; end;
end $$;

-- ------------------------------------------------------------------ K2 - K4 con la sesión del alumno
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1901","role":"authenticated"}';
do $$
declare p json; d json; j json;
begin
  perform public.update_preferences(p_current_level => 'C1');
  assert (select current_level from public.profiles where id = '00000000-0000-4000-8000-0000000c1901') = 'C1', 'K2: update_preferences acepta C1';
  j := public.set_goal('delf', 'C1', null);
  assert j is not null and (select goal_level from public.profiles where id = '00000000-0000-4000-8000-0000000c1901') = 'C1', 'K2: set_goal acepta C1';
  begin perform public.set_goal('delf', 'C2', null); assert false, 'K2: C2 aceptado en set_goal';
  exception when others then assert sqlerrm = 'Nivel no válido', 'K2: mensaje de nivel inválido: ' || sqlerrm; end;
  begin perform public.update_preferences(p_current_level => 'A1'); assert false, 'K2: A1 aceptado en update_preferences';
  exception when others then assert sqlerrm = 'Nivel no válido', 'K2: mensaje A1: ' || sqlerrm; end;
  perform public.update_preferences(p_current_level => 'B1');

  -- K3 get_level_path
  p := public.get_level_path('C1');
  assert p is not null, 'K3: C1 devuelve un resultado (vacío mientras no haya secciones)';
  foreach d in array array[public.get_level_path('A2'), public.get_level_path('B1'), public.get_level_path('B2')] loop
    assert d is not null and d::text <> p::text, 'K3: A2/B1/B2 siguen devolviendo su ruta';
  end loop;
  begin perform public.get_level_path('A1'); assert false, 'K3: A1 aceptado';
  exception when others then assert sqlerrm = 'Nivel no válido', 'K3: mensaje A1: ' || sqlerrm; end;

  -- K4 simulacros
  assert public.get_delf_overview() is not null and public.get_delf_history() is not null, 'K4: simulacros siguen funcionando';
end $$;
reset role;

-- ------------------------------------------------------------------ K5 el test de nivel no cambia
do $$
begin
  assert (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('start_diagnostic', '_diagnostic_result')) >= 2, 'K5: las funciones del test de nivel existen';
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('start_diagnostic', '_diagnostic_result')
                       and pg_get_functiondef(p.oid) like '%''C1''%'), 'K5: el test de nivel no se ha tocado (máximo B2)';
end $$;

select 'C1 SUPPORT TESTS PASSED' as result;
rollback;
