-- =====================================================================
-- OuiOui v4 · Límites por usuario y día en tablas que reciben escrituras
-- (respaldo contra spam o bucles; los límites de IA están en las Edge Functions).
-- Se cuentan las filas del usuario en las últimas 24 h antes de insertar
-- (argumentos del trigger: máximo, columna del usuario, columna de fecha).
-- Idempotente.
-- =====================================================================
create or replace function public._row_rate_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_max  int := tg_argv[0]::int;
  v_col  text := tg_argv[1];
  v_time text := coalesce(tg_argv[2], 'created_at');
  v_user uuid;
  v_n    int;
begin
  execute format('select ($1).%I', v_col) into v_user using new;
  if v_user is null then return new; end if;
  execute format('select count(*) from %I.%I where %I = $1 and %I > now() - interval ''1 day''',
                 tg_table_schema, tg_table_name, v_col, v_time)
    into v_n using v_user;
  if v_n >= v_max then
    -- (un registro en security_events aquí se desharía junto con la excepción)
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  return new;
end; $$;
revoke all on function public._row_rate_limit() from public, anon, authenticated;

drop trigger if exists writing_submissions_rate on public.writing_submissions;
create trigger writing_submissions_rate before insert on public.writing_submissions
  for each row execute function public._row_rate_limit('60', 'user_id');

drop trigger if exists speaking_attempts_rate on public.speaking_attempts;
create trigger speaking_attempts_rate before insert on public.speaking_attempts
  for each row execute function public._row_rate_limit('150', 'user_id');

drop trigger if exists vocabulary_decks_rate on public.vocabulary_decks;
create trigger vocabulary_decks_rate before insert on public.vocabulary_decks
  for each row execute function public._row_rate_limit('40', 'owner_id');

drop trigger if exists practice_sessions_rate on public.practice_sessions;
create trigger practice_sessions_rate before insert on public.practice_sessions
  for each row execute function public._row_rate_limit('400', 'user_id', 'started_at');

drop trigger if exists conversations_rate on public.conversations;
create trigger conversations_rate before insert on public.conversations
  for each row execute function public._row_rate_limit('30', 'user_id');
