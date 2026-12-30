-- OuiOui · Test de reportes de testers (transacción con ROLLBACK, usuarios temporales)
--   F1 reporte válido · F2 el cliente no puede insertar directamente · F3 categoría inválida · F4 saneado (ref/pantalla inválidas se descartan)
--   F5 límite diario · F6 RLS: cada persona solo ve lo suyo, anon nada · F7 borrar la cuenta limpia los reportes
begin;
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000f3001', 'authenticated', 'authenticated', 'f3-a@ouioui.invalid'),
  ('00000000-0000-4000-8000-0000000f3002', 'authenticated', 'authenticated', 'f3-b@ouioui.invalid');
create function pg_temp.as_user(p_user uuid) returns void language plpgsql as
$$ begin perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.as_anon() returns void language plpgsql as
$$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;

do $$
declare a uuid := '00000000-0000-4000-8000-0000000f3001'; b uuid := '00000000-0000-4000-8000-0000000f3002'; r json; n int; ok boolean;
begin
  perform pg_temp.as_user(a);
  r := public.submit_tester_feedback('conjugation', 'conjugator/index', 'finir', 'B1', 'Falta una forma', '1.0.0', 'android', '14');
  assert (r->>'ok')::boolean, 'F1 reporte válido';
  begin insert into public.tester_feedback (user_id, category) values (a, 'technical'); ok := false; exception when others then ok := true; end;
  assert ok, 'F2 el cliente no puede insertar directamente';
  begin perform public.submit_tester_feedback('hack'); ok := false; exception when others then ok := true; end;
  assert ok, 'F3 categoría inválida';
  r := public.submit_tester_feedback('technical', '<script>', 'x y z', 'Z9', 'linea' || chr(7) || 'uno' || chr(10) || 'tres', 'v', 'windows', 'os');
  assert (r->>'ok')::boolean, 'F4 se guarda con campos saneados';
  perform set_config('role', 'postgres', true);
  assert (select screen is null and item_id is null and level is null and platform is null and comment not like E'%\n%' from public.tester_feedback where category = 'technical' and user_id = a), 'F4 campos inválidos descartados';
  perform pg_temp.as_user(a);
  for i in 1..30 loop r := public.submit_tester_feedback('suggestion', null, null, null, 'otra ' || i); end loop;
  assert (r->>'error') = 'RATE_LIMITED', 'F5 límite diario';
  perform pg_temp.as_user(b);
  select count(*) into n from public.tester_feedback; assert n = 0, 'F6 b no ve lo de a';
  perform pg_temp.as_anon();
  begin perform count(*) from public.tester_feedback; ok := false; exception when others then ok := true; end;
  assert ok, 'F6 anon sin acceso';
  begin perform public.submit_tester_feedback('technical'); ok := false; exception when others then ok := true; end;
  assert ok, 'F6 anon no puede enviar';
  perform set_config('role', 'postgres', true);
  delete from auth.users where id = a;
  assert (select count(*) from public.tester_feedback where user_id = a) = 0, 'F7 borrar la cuenta limpia los reportes';
end $$;
select 'TESTER FEEDBACK TESTS PASSED' as result;
rollback;
