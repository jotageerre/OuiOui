-- =====================================================================
-- OuiOui · v20 · get_home_summary admite C1 (resumen del Inicio). NO contiene contenido. Requiere v19.
--
-- get_home_summary() recorría una lista fija «(values ('A2'), ('B1'), ('B2'))» que v19 no reescribe (usa otra sintaxis). Sin la fila C1, la pantalla de Inicio
-- (home.levels.find(l => l.level === nivel_del_alumno)) no mostraría progreso ni «siguiente nodo» a un alumno con nivel actual C1.
-- Se reescribe DESDE SU DEFINICIÓN ACTUAL (pg_get_functiondef) cambiando SOLO esa lista: cuerpo, SECURITY DEFINER, search_path y permisos quedan idénticos.
-- Si la lista no se encuentra, la migración falla entera (nada a medias). Idempotente. No toca filas de usuarios ni progreso. get_home() la consume sin cambios.
-- Los clientes ya distribuidos solo buscan la fila de su propio nivel con find(), así que una fila más no les afecta.
-- NO se tocan start_diagnostic / _diagnostic_result (el test de nivel sigue colocando como máximo en B2).
-- Reversión: volver a poner la lista de tres niveles en la función (no afecta a datos).
-- =====================================================================
begin;

do $$
declare
  r record; v_src text; v_def text;
  v_old constant text := '(values (''A2''), (''B1''), (''B2''))';
  v_new constant text := '(values (''A2''), (''B1''), (''B2''), (''C1''))';
begin
  for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'get_home_summary' loop
    v_src := pg_get_functiondef(r.oid);
    if position(v_new in v_src) > 0 then continue; end if;               -- ya aceptada (idempotente)
    v_def := replace(v_src, v_old, v_new);
    if v_def = v_src then raise exception 'v20: get_home_summary no contiene la lista de niveles esperada'; end if;
    execute v_def;
  end loop;
  raise notice 'v20: get_home_summary acepta C1';
end $$;

commit;
