-- =====================================================================
-- OuiOui · Actividad de práctica (Cartes express, conjugador, expresión libre, À la une): XP, logros y registro idempotente
--
-- ESTADO: PREPARADA, NO APLICADA, SIN VALIDAR EN UNA BASE DE DATOS (no hay Supabase local ni entorno de pruebas autorizado).
-- Antes de aplicarla: `npm run db:check-migration` (ejecuta esta migración y supabase/tests/practice_activity.test.sql dentro de
-- una transacción con ROLLBACK) y revisión humana. No usa DROP de datos: solo tablas nuevas, funciones nuevas y la ampliación
-- (create or replace) de _achievement_progress con TODOS sus casos anteriores.
--
-- Principios:
--  · Idempotente: una actividad se registra una sola vez por (usuario, tipo, referencia); repetir la llamada no da XP.
--  · No manipulable desde el cliente: el cliente no envía XP; el servidor lo calcula con valores fijos y topes diarios
--    (_add_daily_xp). La evaluación de expresión se registra SOLO con service_role (Edge Function), nunca desde la app.
--  · Compatible con XP, rachas y logros existentes (usa _add_daily_xp, point_events y _grant_new_achievements).
--  · RLS: cada usuario solo lee lo suyo; las escrituras pasan por funciones security definer.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ tablas
create table if not exists public.practice_activity_log (
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('cartes_session', 'verb_practice', 'expression', 'reading')),
  ref_id     text not null check (ref_id ~ '^[A-Za-z0-9:_.-]{3,80}$'),
  xp         int  not null default 0 check (xp between 0 and 50),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref_id)
);
create index if not exists practice_activity_log_user_time on public.practice_activity_log (user_id, created_at desc);

-- Tarjetas distintas superadas (id de tarjeta del banco o «vb:<verbo>:<tiempo>:<persona>»)
create table if not exists public.practice_cards_passed (
  user_id    uuid not null references auth.users(id) on delete cascade,
  card_id    text not null check (card_id ~ '^[A-Za-z0-9:_.-]{3,80}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, card_id)
);
create index if not exists practice_cards_passed_user_time on public.practice_cards_passed (user_id, created_at desc);

alter table public.practice_activity_log enable row level security;
alter table public.practice_cards_passed enable row level security;
drop policy if exists "practice log: lectura propia" on public.practice_activity_log;
create policy "practice log: lectura propia" on public.practice_activity_log for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "practice cards: lectura propia" on public.practice_cards_passed;
create policy "practice cards: lectura propia" on public.practice_cards_passed for select to authenticated using (user_id = (select auth.uid()));
revoke all on table public.practice_activity_log, public.practice_cards_passed from public, anon, authenticated;
grant select on table public.practice_activity_log, public.practice_cards_passed to authenticated;

-- ------------------------------------------------------------------ núcleo: XP idempotente (solo servidor)
create or replace function public._award_practice_xp(p_user uuid, p_kind text, p_ref text, p_xp int, p_cap int)
returns int language plpgsql security definer set search_path = '' as $$
declare v_rows int; v_add int;
begin
  insert into public.practice_activity_log (user_id, kind, ref_id) values (p_user, p_kind, p_ref) on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return 0; end if;               -- ya registrada: nada de XP otra vez
  v_add := public._add_daily_xp(p_user, 'practice_' || p_kind, least(greatest(p_xp, 0), 50), p_cap);
  update public.practice_activity_log set xp = v_add where user_id = p_user and kind = p_kind and ref_id = p_ref;
  return v_add;
end; $$;
revoke all on function public._award_practice_xp(uuid, text, text, int, int) from public, anon, authenticated;
grant execute on function public._award_practice_xp(uuid, text, text, int, int) to service_role;

-- ------------------------------------------------------------------ Edge Function de expresión (service_role): XP fijo, sin depender de la nota de la IA
create or replace function public.award_expression_xp(p_user uuid, p_attempt text, p_unrelated boolean)
returns json language plpgsql security definer set search_path = '' as $$
declare v_xp int := 0; v_new json := '[]'::json;
begin
  if p_attempt is null or p_attempt !~ '^[A-Za-z0-9:_.-]{3,80}$' then raise exception 'invalid_ref'; end if;
  if not coalesce(p_unrelated, false) then v_xp := public._award_practice_xp(p_user, 'expression', p_attempt, 5, 20); else
    insert into public.practice_activity_log (user_id, kind, ref_id) values (p_user, 'expression', p_attempt) on conflict do nothing;
  end if;
  v_new := public._grant_new_achievements(p_user);
  return json_build_object('xp', v_xp, 'new_achievements', v_new);
end; $$;
revoke all on function public.award_expression_xp(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.award_expression_xp(uuid, text, boolean) to service_role;

-- ------------------------------------------------------------------ app: registrar una actividad (el cliente NO envía XP)
create or replace function public.record_practice_activity(p_kind text, p_ref text, p_detail jsonb default '{}'::jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_passed int; v_score int; v_completed boolean; v_xp int := 0; v_cap int; v_base int; v_rows int; v_new json := '[]'::json;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_kind not in ('cartes_session', 'verb_practice', 'reading') then raise exception 'invalid_kind'; end if;   -- 'expression' solo la registra el servidor
  if p_ref is null or p_ref !~ '^[A-Za-z0-9:_.-]{3,80}$' then raise exception 'invalid_ref'; end if;
  v_passed    := least(greatest(coalesce(nullif(p_detail->>'passed', '')::int, 0), 0), 50);
  v_score     := least(greatest(coalesce(nullif(p_detail->>'score', '')::int, 0), 0), 100);
  v_completed := coalesce((p_detail->>'completed')::boolean, false);

  -- Valores FIJOS y topes diarios (referencias distintas no multiplican el XP sin límite)
  if p_kind = 'cartes_session' then
    if not v_completed then return json_build_object('xp', 0, 'duplicate', false, 'ignored', 'not_completed', 'new_achievements', '[]'::json); end if;
    v_base := least(10, 2 + v_passed / 5); v_cap := 30;
  elsif p_kind = 'verb_practice' then
    v_base := least(6, v_passed / 2); v_cap := 18;
  else  -- reading: el porcentaje decide solo entre dos valores
    v_base := case when v_score >= 70 then 5 else 2 end; v_cap := 15;
  end if;

  insert into public.practice_activity_log (user_id, kind, ref_id) values (v_user, p_kind, p_ref) on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then   -- misma actividad otra vez (doble toque, reintento, reinstalación): sin XP
    return json_build_object('xp', 0, 'duplicate', true, 'new_achievements', '[]'::json);
  end if;
  v_xp := public._add_daily_xp(v_user, 'practice_' || p_kind, v_base, v_cap);
  update public.practice_activity_log set xp = v_xp where user_id = v_user and kind = p_kind and ref_id = p_ref;
  v_new := public._grant_new_achievements(v_user);
  return json_build_object('xp', v_xp, 'duplicate', false, 'new_achievements', v_new);
end; $$;
revoke all on function public.record_practice_activity(text, text, jsonb) from public, anon;
grant execute on function public.record_practice_activity(text, text, jsonb) to authenticated;

-- Tarjetas distintas superadas (alimenta los logros «100 tarjetas» y «50 verbos»): tope diario contra inflado
create or replace function public.record_practice_cards(p_cards text[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_today int; v_room int; v_ins int;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_cards is null or cardinality(p_cards) = 0 then return 0; end if;
  if cardinality(p_cards) > 60 then raise exception 'too_many'; end if;
  select count(*) into v_today from public.practice_cards_passed where user_id = v_user and created_at >= now() - interval '1 day';
  v_room := greatest(150 - v_today, 0);
  with cand as (select distinct c from unnest(p_cards) c where c ~ '^[A-Za-z0-9:_.-]{3,80}$'),
       ins as (insert into public.practice_cards_passed (user_id, card_id)
               select v_user, c from cand order by c limit v_room on conflict do nothing returning 1)
  select count(*) into v_ins from ins;
  perform public._grant_new_achievements(v_user);
  return v_ins;
end; $$;
revoke all on function public.record_practice_cards(text[]) from public, anon;
grant execute on function public.record_practice_cards(text[]) to authenticated;

-- ------------------------------------------------------------------ logros
alter table public.achievements drop constraint if exists achievements_kind_check;
alter table public.achievements add constraint achievements_kind_check
  check (kind in ('points', 'sections', 'weekly_points', 'family_correct', 'family_structures', 'family_speaking',
                  'practice_cards', 'practice_verbs', 'practice_sessions', 'practice_expression', 'practice_days'));

-- Misma función que en 20261008100000_content_engine_v7.sql + los casos de práctica (create or replace: no se pierde ninguno)
create or replace function public._achievement_progress(p_user uuid, p_kind text, p_scope text)
returns int language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'family_correct' then (
      select count(*)::int from public.learning_evidence e join public.learning_concepts c on c.key = e.concept
      where e.user_id = p_user and c.family = p_scope and e.outcome >= 0.99)
    when 'family_structures' then (
      select count(distinct k)::int from public.learning_evidence e cross join lateral unnest(e.structures) k
      join public.learning_structures s on s.key = k and s.kind = 'structure'
      where e.user_id = p_user and s.family = p_scope)
    when 'family_speaking' then (
      select count(*)::int from public.learning_evidence e left join public.learning_concepts c on c.key = e.concept
      where e.user_id = p_user and e.skill = 'speaking' and e.source <> 'pronunciation'
        and (c.family = p_scope or exists (select 1 from unnest(e.structures) k join public.learning_structures s on s.key = k
                                           where s.family = p_scope)))
    when 'practice_cards'      then (select count(*)::int from public.practice_cards_passed where user_id = p_user and card_id not like 'vb:%')
    when 'practice_verbs'      then (select count(distinct split_part(card_id, ':', 2))::int from public.practice_cards_passed where user_id = p_user and card_id like 'vb:%')
    when 'practice_sessions'   then (select count(*)::int from public.practice_activity_log where user_id = p_user and kind = 'cartes_session')
    when 'practice_expression' then (select count(*)::int from public.practice_activity_log where user_id = p_user and kind = 'expression')
    when 'practice_days'       then (select count(distinct (created_at at time zone 'utc')::date)::int from public.practice_activity_log
                                     where user_id = p_user and created_at >= now() - interval '7 days')
    else 0 end;
$$;
revoke all on function public._achievement_progress(uuid, text, text) from public, anon, authenticated;

insert into public.achievements (id, title, description, icon, kind, scope, threshold, i18n) values
  ('primer_mazo',        'Primer mazo',                'Completa tu primera sesión de Cartes express.',            '🃏', 'practice_sessions',   null, 1,   '{"en":{"description":"Complete your first Cartes express session."}}'::jsonb),
  ('cent_cartes',        '100 tarjetas',               'Supera 100 tarjetas distintas.',                           '💯', 'practice_cards',      null, 100, '{"en":{"description":"Pass 100 different cards."}}'::jsonb),
  ('cinquante_verbes',   '50 verbos',                  'Practica 50 verbos distintos.',                            '🔤', 'practice_verbs',      null, 50,  '{"en":{"description":"Practise 50 different verbs."}}'::jsonb),
  ('dix_expressions',    '10 expresiones',             'Envía 10 respuestas de expresión libre evaluadas.',        '🗣️', 'practice_expression', null, 10,  '{"en":{"description":"Send 10 evaluated free-expression answers."}}'::jsonb),
  ('semaine_constante',  'Una semana constante',       'Practica con los modos nuevos 7 días distintos en una semana.', '📅', 'practice_days',  null, 7,   '{"en":{"description":"Practise with the new modes on 7 different days in a week."}}'::jsonb)
on conflict (id) do update set title = excluded.title, description = excluded.description, icon = excluded.icon, kind = excluded.kind,
  scope = excluded.scope, threshold = excluded.threshold, i18n = excluded.i18n;

commit;
