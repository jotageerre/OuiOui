-- =====================================================================
-- OuiOui · Test de actividad de práctica (XP, logros e idempotencia) — una transacción con ROLLBACK y usuarios temporales
-- ESTADO: ESCRITO, NO EJECUTADO (no hay base de datos de pruebas). Se ejecuta con `npm run db:check-migration` tras la migración.
--   P1  una sesión de Cartes express COMPLETADA da XP fijo; repetir la misma referencia no da nada; sin completar no da nada
--   P2  el cliente no puede pedir XP ni registrar 'expression' ni llamar a funciones internas
--   P3  topes diarios: muchas referencias distintas no superan el tope
--   P4  tarjetas distintas: se deduplican, tope diario, formato validado
--   P5  logros: primer mazo, 100 tarjetas, 50 verbos (sin duplicar)
--   P6  expresión (service_role): XP fijo idempotente; respuesta sin relación no da XP
--   P7  RLS: cada usuario solo ve lo suyo; anon sin acceso · P8 borrar la cuenta limpia las tablas
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000e2001', 'authenticated', 'authenticated', 'e20-a@ouioui.invalid', '{"username":"Aimé"}', now(), now()),
  ('00000000-0000-4000-8000-0000000e2002', 'authenticated', 'authenticated', 'e20-b@ouioui.invalid', '{"username":"Bérénice"}', now(), now());

create function pg_temp.as_user(p_user uuid) returns void language plpgsql as
$$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_service() returns void language plpgsql as
$$ begin perform set_config('role', 'service_role', true); end $$;

-- ------------------------------------------------------------------ P1
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001'; r json; before int; after int;
begin
  perform pg_temp.as_user(a);
  select total_points into before from public.profiles where id = a;
  r := public.record_practice_activity('cartes_session', 'sess-0001', '{"completed": true, "passed": 10}');
  assert (r->>'xp')::int = 4 and (r->>'duplicate')::boolean = false, 'P1: sesión completada = 2 + 10/5 = 4 XP, obtuve ' || r::text;
  select total_points into after from public.profiles where id = a;
  assert after = before + 4, 'P1: total_points sube exactamente lo concedido';
  r := public.record_practice_activity('cartes_session', 'sess-0001', '{"completed": true, "passed": 10}');
  assert (r->>'xp')::int = 0 and (r->>'duplicate')::boolean, 'P1: la misma sesión no da XP otra vez';
  r := public.record_practice_activity('cartes_session', 'sess-0002', '{"completed": false, "passed": 10}');
  assert (r->>'xp')::int = 0 and r->>'ignored' = 'not_completed', 'P1: sesión sin completar no da XP';
  assert not exists (select 1 from public.practice_activity_log where ref_id = 'sess-0002'), 'P1: tampoco se registra';
  select total_points into after from public.profiles where id = a;
  assert after = before + 4, 'P1: sin cambios tras los duplicados';
end $$;

-- ------------------------------------------------------------------ P2
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001'; ok boolean;
begin
  perform pg_temp.as_user(a);
  begin perform public.record_practice_activity('expression', 'e-0001', '{}'); ok := false; exception when others then ok := true; end;
  assert ok, 'P2: el cliente no puede registrar expression';
  begin perform public.record_practice_activity('cartes_session', 'a b c', '{"completed": true}'); ok := false; exception when others then ok := true; end;
  assert ok, 'P2: referencia inválida rechazada';
  begin perform public._award_practice_xp(a, 'expression', 'x-0001', 50, 999); ok := false; exception when others then ok := true; end;
  assert ok, 'P2: _award_practice_xp no es llamable por el cliente';
  begin perform public.award_expression_xp(a, 'x-0002', false); ok := false; exception when others then ok := true; end;
  assert ok, 'P2: award_expression_xp es solo del servidor';
  -- el cliente no puede escribir directamente
  begin insert into public.practice_activity_log (user_id, kind, ref_id, xp) values (a, 'reading', 'rd-direct', 50); ok := false; exception when others then ok := true; end;
  assert ok, 'P2: INSERT directo denegado';
  perform set_config('role', 'anon', true);
  begin perform public.record_practice_activity('reading', 'rd-anon', '{}'); ok := false; exception when others then ok := true; end;
  assert ok, 'P2: anon sin acceso';
end $$;

-- ------------------------------------------------------------------ P3
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001'; i int; total int := 0; r json;
begin
  perform pg_temp.as_user(a);
  for i in 1..40 loop
    r := public.record_practice_activity('verb_practice', 'vp-' || i, '{"passed": 12}');
    total := total + (r->>'xp')::int;
  end loop;
  assert total = 18, 'P3: el tope diario de verb_practice es 18 XP, obtuve ' || total;
end $$;

-- ------------------------------------------------------------------ P4 / P5
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001'; n int; ids text[]; i int;
begin
  perform pg_temp.as_user(a);
  n := public.record_practice_cards(array['tr-001', 'tr-001', 'tr-002', 'mala id', 'vb:parler:present:0', 'vb:parler:imparfait:1', 'vb:finir:present:0']);
  assert n = 5, 'P4: deduplica y descarta formatos inválidos, obtuve ' || n;
  assert public.record_practice_cards(array['tr-001']) = 0, 'P4: repetir no suma';
  ids := array[]::text[];
  for i in 1..60 loop ids := ids || ('c' || lpad(i::text, 4, '0')); end loop;
  n := public.record_practice_cards(ids);
  n := n + public.record_practice_cards(array(select 'd' || lpad(g::text, 4, '0') from generate_series(1, 60) g));
  n := n + public.record_practice_cards(array(select 'e' || lpad(g::text, 4, '0') from generate_series(1, 60) g));
  assert (select count(*) from public.practice_cards_passed where user_id = a and created_at >= now() - interval '1 day') <= 150, 'P4: tope diario 150';
  assert (select count(*) from public.user_achievements where user_id = a and achievement_id = 'primer_mazo') = 1, 'P5: primer mazo concedido una vez';
  assert (select count(*) from public.user_achievements where user_id = a and achievement_id = 'cent_cartes') = 1, 'P5: 100 tarjetas';
  assert (select count(*) from public.user_achievements where user_id = a and achievement_id = 'cinquante_verbes') = 0, 'P5: 2 verbos no son 50';
  perform public.record_practice_cards(array['tr-001']);
  assert (select count(*) from public.user_achievements where user_id = a and achievement_id = 'cent_cartes') = 1, 'P5: sin duplicar logros';
end $$;

-- ------------------------------------------------------------------ P6
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001'; r json; before int; after int;
begin
  perform pg_temp.as_service();
  select total_points into before from public.profiles where id = a;
  r := public.award_expression_xp(a, 'attempt-0001', false);
  assert (r->>'xp')::int = 5, 'P6: expresión = 5 XP fijos';
  r := public.award_expression_xp(a, 'attempt-0001', false);
  assert (r->>'xp')::int = 0, 'P6: idempotente';
  r := public.award_expression_xp(a, 'attempt-0002', true);
  assert (r->>'xp')::int = 0, 'P6: respuesta sin relación no da XP';
  select total_points into after from public.profiles where id = a;
  assert after = before + 5, 'P6: solo 5 XP en total';
end $$;

-- ------------------------------------------------------------------ P7
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001'; b uuid := '00000000-0000-4000-8000-0000000e2002';
begin
  perform pg_temp.as_user(b);
  assert (select count(*) from public.practice_activity_log) = 0, 'P7: B no ve la actividad de A';
  assert (select count(*) from public.practice_cards_passed) = 0, 'P7: B no ve las tarjetas de A';
  perform pg_temp.as_service();
  assert (select count(*) from public.practice_activity_log where user_id = a) > 0, 'P7: A sí tiene registros';
end $$;

-- ------------------------------------------------------------------ P8
do $$
declare a uuid := '00000000-0000-4000-8000-0000000e2001';
begin
  perform pg_temp.as_service();
  delete from auth.users where id = a;
  assert (select count(*) from public.practice_activity_log where user_id = a) + (select count(*) from public.practice_cards_passed where user_id = a) = 0,
    'P8: borrar la cuenta limpia las tablas nuevas';
end $$;

select 'PRACTICE ACTIVITY TESTS PASSED' as result;
rollback;
