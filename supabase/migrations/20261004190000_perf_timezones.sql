-- =====================================================================
-- OuiOui v4 · Rendimiento: zona horaria
--
-- Medido: _safe_tz consultaba pg_timezone_names (una vista que lee ~600
-- ficheros de zonas horarias) y _local_date lo llamaba EN CADA FILA:
-- ~48 ms por llamada → get_game_status ≈ 520 ms y get_home ≈ 200 ms con un
-- usuario vacío. Ahora:
--   · _safe_tz valida con un intento de conversión (microsegundos).
--   · _local_date ya no revalida: la zona del perfil se valida al guardarla
--     (update_preferences) y al leerla (_user_tz, una vez por consulta).
-- Mismo resultado, sin cambios de datos. Idempotente.
-- =====================================================================

create or replace function public._safe_tz(p_tz text)
returns text language plpgsql stable set search_path = '' as $$
begin
  if p_tz is null or p_tz = '' or char_length(p_tz) > 64 then return 'UTC'; end if;
  perform now() at time zone p_tz;
  return p_tz;
exception when others then
  return 'UTC';
end; $$;

-- Sin search_path propio para que el planificador pueda integrarla en la consulta (función SQL simple)
create or replace function public._local_date(p_ts timestamptz, p_tz text)
returns date language sql stable as $$
  select (p_ts at time zone coalesce(p_tz, 'UTC'))::date;
$$;

create or replace function public._user_tz(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select public._safe_tz(coalesce((select timezone from public.profiles where id = p_user), 'UTC'));
$$;
