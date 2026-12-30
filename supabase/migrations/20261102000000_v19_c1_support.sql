-- =====================================================================
-- OuiOui · v19 · Compatibilidad con el nivel C1 (esquema y RPC). NO contiene contenido.
--
-- 1) Las restricciones CHECK de nivel ('A2','B1','B2') aceptan también 'C1' (19 tablas: perfiles, lecciones, secciones, temas, ejercicios, conceptos,
--    vocabulario, Écrire, Parler, conversaciones, misiones, historias, contenido real, estructuras, IA y simulacros de examen).
-- 2) Las RPC de cliente que validaban el nivel con la lista fija A2/B1/B2 aceptan C1: get_level_path, get_topic_suggestions, update_preferences, set_goal,
--    get_delf_overview y get_delf_history. Se reescriben a partir de su definición actual en la base de datos (pg_get_functiondef) cambiando SOLO esa lista:
--    así se conservan cuerpo, SECURITY DEFINER, search_path y permisos exactos. Si la lista no se encuentra, la migración falla (nada a medias).
-- 3) NO se tocan start_diagnostic / _diagnostic_result: el test de nivel sigue colocando como máximo en B2 (decisión de producto, documentada en docs/c1.md).
--
-- Idempotente (repetirla no cambia nada). No toca filas de usuarios ni progreso. Aplicar con db:check-migration y las suites críticas.
-- Reversión: volver a poner ('A2','B1','B2') en las mismas restricciones y funciones (solo si no existe ninguna fila C1).
-- =====================================================================
begin;

do $$
declare
  r record; v_def text; v_new text; v_cons int := 0; f text; v_fn int := 0; v_src text;
  v_old constant text := '''A2''::text, ''B1''::text, ''B2''::text]';
  v_add constant text := '''A2''::text, ''B1''::text, ''B2''::text, ''C1''::text]';
begin
  -- 1 · restricciones de nivel
  for r in
    select c.conrelid::regclass as tabla, c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%' || v_old || '%'
  loop
    v_new := replace(r.def, v_old, v_add);
    execute format('alter table %s drop constraint %I', r.tabla, r.conname);
    execute format('alter table %s add constraint %I %s', r.tabla, r.conname, v_new);
    v_cons := v_cons + 1;
  end loop;
  raise notice 'v19: % restricciones de nivel ampliadas a C1', v_cons;

  -- 2 · RPC con la lista fija de niveles
  foreach f in array array['get_level_path', 'get_topic_suggestions', 'update_preferences', 'set_goal', 'get_delf_overview', 'get_delf_history'] loop
    for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f loop
      v_src := pg_get_functiondef(r.oid);
      if v_src like '%''A2'', ''B1'', ''B2'', ''C1''%' then continue; end if;      -- ya aceptada (idempotente)
      v_def := replace(v_src, '''A2'', ''B1'', ''B2''', '''A2'', ''B1'', ''B2'', ''C1''');
      if v_def = v_src then raise exception 'v19: la función % no contiene la lista de niveles esperada', f; end if;
      execute v_def;
      v_fn := v_fn + 1;
    end loop;
  end loop;
  raise notice 'v19: % funciones actualizadas', v_fn;
end $$;

commit;
