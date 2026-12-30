-- =====================================================================
-- OuiOui v5 · Idioma de interfaz (idioma de apoyo)
--
-- Se aprende siempre francés. interface_language es el idioma de apoyo:
-- 'es-ES' (por defecto: los perfiles existentes se quedan en español) o 'en'.
-- Nuevos registros: el idioma elegido en el primer arranque llega en los
-- metadatos del registro (raw_user_meta_data.interface_language).
-- Idempotente y sin borrar datos.
-- =====================================================================

alter table public.profiles add column if not exists interface_language text not null default 'es-ES';
do $$ begin
  alter table public.profiles add constraint profiles_interface_language_check check (interface_language in ('es-ES', 'en'));
exception when duplicate_object then null; end $$;
grant select (interface_language) on public.profiles to authenticated;

/** Idioma de apoyo del usuario ('es-ES' | 'en'). */
create or replace function public._user_locale(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select interface_language from public.profiles where id = p_user), 'es-ES');
$$;
revoke all on function public._user_locale(uuid) from public, anon, authenticated;

-- Perfil nuevo: nombre validado + idioma elegido antes del registro
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, interface_language)
  values (
    new.id,
    coalesce(public._clean_username(new.raw_user_meta_data->>'username'), public._default_username()),
    case when new.raw_user_meta_data->>'interface_language' in ('es-ES', 'en')
         then new.raw_user_meta_data->>'interface_language' else 'es-ES' end);
  return new;
end; $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Preferencias: + idioma de interfaz
drop function if exists public.update_preferences(int, text, boolean, text, int);
create or replace function public.update_preferences(
  p_daily_new_cards int default null,
  p_timezone text default null,
  p_show_ipa boolean default null,
  p_current_level text default null,
  p_daily_review_limit int default null,
  p_interface_language text default null
) returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_daily_new_cards is not null and p_daily_new_cards not in (10, 20, 30, 50) then
    raise exception 'Valor de nuevas tarjetas no permitido';
  end if;
  if p_current_level is not null and p_current_level not in ('A2', 'B1', 'B2') then
    raise exception 'Nivel no válido';
  end if;
  if p_daily_review_limit is not null and p_daily_review_limit not in (0, 50, 100, 200) then
    raise exception 'Límite de repasos no permitido';
  end if;
  if p_interface_language is not null and p_interface_language not in ('es-ES', 'en') then
    raise exception 'Idioma no permitido';
  end if;
  update public.profiles set
    daily_new_cards    = coalesce(p_daily_new_cards, daily_new_cards),
    timezone           = coalesce(case when p_timezone is null then null else public._safe_tz(p_timezone) end, timezone),
    show_ipa           = coalesce(p_show_ipa, show_ipa),
    current_level      = coalesce(p_current_level, current_level),
    daily_review_limit = case when p_daily_review_limit is null then daily_review_limit
                              when p_daily_review_limit = 0 then null else p_daily_review_limit end,
    interface_language = coalesce(p_interface_language, interface_language)
  where id = v_user;
  return (select json_build_object('daily_new_cards', daily_new_cards, 'timezone', timezone, 'show_ipa', show_ipa,
                                   'current_level', current_level, 'daily_review_limit', daily_review_limit,
                                   'interface_language', interface_language)
          from public.profiles where id = v_user);
end; $$;
revoke execute on function public.update_preferences(int, text, boolean, text, int, text) from public, anon;
grant execute on function public.update_preferences(int, text, boolean, text, int, text) to authenticated;
