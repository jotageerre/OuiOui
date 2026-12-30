-- =====================================================================
-- OuiOui v4 · Límite diario de repasos (50 / 100 / 200 / sin límite)
--
-- Solo limita cuántas tarjetas en estado «repaso» (FSRS state 2) se muestran
-- al día. No toca el planificador: las que quedan fuera siguen vencidas y,
-- cuando se repasen, FSRS usa el tiempo real transcurrido. Las tarjetas en
-- aprendizaje (pasos de 1 y 10 min) nunca se limitan para no romper sus pasos.
-- Idempotente y sin borrar datos.
-- =====================================================================

alter table public.profiles add column if not exists daily_review_limit int;
do $$ begin
  alter table public.profiles add constraint profiles_daily_review_limit_check
    check (daily_review_limit is null or daily_review_limit in (50, 100, 200));
exception when duplicate_object then null; end $$;
grant select (daily_review_limit) on public.profiles to authenticated;

/** Repasos (state 2) que quedan hoy; null = sin límite. */
create or replace function public._review_quota(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select case when p.daily_review_limit is null then null else greatest(p.daily_review_limit - (
    select count(*) from public.card_review_logs l
    where l.user_id = p_user and l.state_before = 2
      and public._local_date(l.reviewed_at, public._user_tz(p_user)) = public._local_date(now(), public._user_tz(p_user))), 0) end
  from public.profiles p where p.id = p_user;
$$;
revoke all on function public._review_quota(uuid) from public, anon, authenticated;

-- Preferencias: nueva firma con el límite de repasos (0 = sin límite)
drop function if exists public.update_preferences(int, text, boolean, text);
create or replace function public.update_preferences(
  p_daily_new_cards int default null,
  p_timezone text default null,
  p_show_ipa boolean default null,
  p_current_level text default null,
  p_daily_review_limit int default null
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
  update public.profiles set
    daily_new_cards    = coalesce(p_daily_new_cards, daily_new_cards),
    timezone           = coalesce(case when p_timezone is null then null else public._safe_tz(p_timezone) end, timezone),
    show_ipa           = coalesce(p_show_ipa, show_ipa),
    current_level      = coalesce(p_current_level, current_level),
    daily_review_limit = case when p_daily_review_limit is null then daily_review_limit
                              when p_daily_review_limit = 0 then null else p_daily_review_limit end
  where id = v_user;
  return (select json_build_object('daily_new_cards', daily_new_cards, 'timezone', timezone, 'show_ipa', show_ipa,
                                   'current_level', current_level, 'daily_review_limit', daily_review_limit)
          from public.profiles where id = v_user);
end; $$;
revoke execute on function public.update_preferences(int, text, boolean, text, int) from public, anon;
grant execute on function public.update_preferences(int, text, boolean, text, int) to authenticated;

-- Cola de repaso con el límite de repasos
create or replace function public.get_review_queue(p_deck_id bigint default null, p_limit int default 40, p_extra_new int default 0,
                                                   p_learn_ahead_minutes int default 0)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_tz     text;
  v_now    timestamptz := now();
  v_quota  int;
  v_rquota int;
  v_ahead  timestamptz;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_ahead := v_now + make_interval(mins => least(greatest(coalesce(p_learn_ahead_minutes, 0), 0), 30));
  if p_deck_id is not null and not exists (select 1 from public.vocabulary_decks where id = p_deck_id and owner_id = v_user) then
    raise exception 'Mazo no encontrado';
  end if;
  v_tz := public._user_tz(v_user);
  v_quota := greatest((select daily_new_cards from public.profiles where id = v_user) + least(greatest(p_extra_new, 0), 50) - (
    select count(*) from public.card_review_logs l
    where l.user_id = v_user and l.state_before = 0 and public._local_date(l.reviewed_at, v_tz) = public._local_date(v_now, v_tz)), 0);
  v_rquota := public._review_quota(v_user);

  return (
    with my_cards as (
      select dc.card_id, min(dc.deck_id) as deck_id, min(d.created_at) as deck_created, min(dc.position) as pos
      from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
      where d.owner_id = v_user and (p_deck_id is null or d.id = p_deck_id)
      group by dc.card_id
    ), due_all as (
      select m.card_id, m.deck_id, case when s.state = 2 then 0 else 1 end as prio, s.due as sort_key,
             row_number() over (partition by (s.state = 2) order by s.due) as rn
      from my_cards m join public.user_card_state s on s.card_id = m.card_id and s.user_id = v_user
      where (s.state in (1, 2, 3) and s.due <= v_now) or (s.state in (1, 3) and s.due <= v_ahead)
    ), due as (
      -- Los repasos más atrasados primero, hasta el límite del día
      select card_id, deck_id, prio, sort_key from due_all where prio = 1 or v_rquota is null or rn <= v_rquota
    ), fresh as (
      select m.card_id, m.deck_id, 2 as prio, null::timestamptz as sort_key
      from my_cards m
      where not exists (select 1 from public.user_card_state s where s.card_id = m.card_id and s.user_id = v_user)
      order by m.deck_created, m.pos
      limit v_quota
    ), queue as (
      select * from (select * from due union all select * from fresh) q
      order by prio, sort_key nulls last
      limit greatest(least(p_limit, 100), 1)
    )
    select json_build_object(
      'counts', json_build_object(
        'review', (select count(*) from due where prio = 0),
        'learning', (select count(*) from due where prio = 1),
        'new', (select count(*) from fresh),
        'review_postponed', (select count(*) from due_all where prio = 0) - (select count(*) from due where prio = 0)),
      'cards', coalesce(json_agg(json_build_object(
        'card', json_build_object(
          'id', c.id, 'french', c.french, 'spanish', c.spanish, 'ipa', c.ipa, 'part_of_speech', c.part_of_speech,
          'gender', c.gender, 'example_fr', c.example_fr, 'example_es', c.example_es, 'notes', c.notes,
          'audio_word_url', c.audio_word_url, 'audio_example_url', c.audio_example_url),
        'deck_id', q.deck_id,
        'state', (s0.st).state,
        'mode', public._review_mode((s0.st).state, (s0.st).stability, (s0.st).reps,
                                    public._cloze(c.example_fr, c.french) is not null),
        'cloze', public._cloze(c.example_fr, c.french),
        'choices', (
          select json_agg(x.spanish order by random()) from (
            select c.spanish
            union all
            (select o.spanish from public.vocabulary_cards o
             where o.id <> c.id and o.level = c.level and o.spanish <> c.spanish and o.status <> 'reported'
             order by (exists (select 1 from public.deck_cards odc where odc.card_id = o.id and odc.deck_id = q.deck_id)) desc,
                      random()
             limit 3)) x),
        'preview', public._fsrs_preview(s0.st, v_now)
      ) order by q.prio, q.sort_key nulls last), '[]'::json)
    )
    from queue q
    join public.vocabulary_cards c on c.id = q.card_id
    cross join lateral (select public._card_state(v_user, q.card_id, v_now) as st) s0
  );
end; $$;

create or replace function public.get_review_counts()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_tz     text;
  v_quota  int;
  v_rquota int;
  v_new_avail int;
  v_due_review int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_tz := public._user_tz(v_user);
  v_quota := greatest((select daily_new_cards from public.profiles where id = v_user) - (
    select count(*) from public.card_review_logs l
    where l.user_id = v_user and l.state_before = 0 and public._local_date(l.reviewed_at, v_tz) = public._local_date(now(), v_tz)), 0);
  v_rquota := public._review_quota(v_user);
  select count(distinct dc.card_id) into v_new_avail
  from public.vocabulary_decks d join public.deck_cards dc on dc.deck_id = d.id
  where d.owner_id = v_user
    and not exists (select 1 from public.user_card_state s where s.user_id = v_user and s.card_id = dc.card_id);

  select count(*) into v_due_review from public.user_card_state s
  where s.user_id = v_user and s.state = 2 and s.due <= now()
    and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
                where dc.card_id = s.card_id and d.owner_id = v_user);

  return (
    select json_build_object(
      'new', least(v_quota, v_new_avail),
      'new_available', v_new_avail,
      'learning', count(*) filter (where s.state in (1, 3) and s.due <= now()),
      'review', case when v_rquota is null then v_due_review else least(v_due_review, v_rquota) end,
      'review_postponed', case when v_rquota is null then 0 else greatest(v_due_review - v_rquota, 0) end,
      'daily_review_limit', (select daily_review_limit from public.profiles where id = v_user),
      'reviewed_today', (select count(*) from public.card_review_logs l
                         where l.user_id = v_user and public._local_date(l.reviewed_at, v_tz) = public._local_date(now(), v_tz)),
      'learned', count(*) filter (where s.reps > 0),
      'mastered', count(*) filter (where s.state = 2 and s.stability >= 21))
    from public.user_card_state s
    where s.user_id = v_user
      and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
                  where dc.card_id = s.card_id and d.owner_id = v_user));
end; $$;
