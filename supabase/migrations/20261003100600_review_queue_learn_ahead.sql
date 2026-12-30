-- =====================================================================
-- OuiOui · Migración 010: cola de repaso con "aprendizaje adelantado"
-- Al acabar la cola principal, la app puede pedir las tarjetas en pasos de
-- aprendizaje que vencen en los próximos minutos (como hace Anki), con su
-- vista previa recalculada en el servidor. Se reemplaza la firma anterior
-- (sin sobrecargas, para que PostgREST no tenga ambigüedad).
-- =====================================================================
drop function if exists public.get_review_queue(bigint, int, int);

-- Cola de repaso: 1) vencidas, 2) falladas/en aprendizaje, 3) nuevas (con límite diario)
create or replace function public.get_review_queue(p_deck_id bigint default null, p_limit int default 40, p_extra_new int default 0,
                                                   p_learn_ahead_minutes int default 0)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_tz    text;
  v_now   timestamptz := now();
  v_quota int;
  v_ahead timestamptz;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  -- Al terminar una sesión se pueden adelantar las tarjetas en aprendizaje (pasos de 1 y 10 min)
  v_ahead := v_now + make_interval(mins => least(greatest(coalesce(p_learn_ahead_minutes, 0), 0), 30));
  if p_deck_id is not null and not exists (select 1 from public.vocabulary_decks where id = p_deck_id and owner_id = v_user) then
    raise exception 'Mazo no encontrado';
  end if;
  v_tz := public._user_tz(v_user);
  v_quota := greatest((select daily_new_cards from public.profiles where id = v_user) + least(greatest(p_extra_new, 0), 50) - (
    select count(*) from public.card_review_logs l
    where l.user_id = v_user and l.state_before = 0 and public._local_date(l.reviewed_at, v_tz) = public._local_date(v_now, v_tz)), 0);

  return (
    with my_cards as (
      select dc.card_id, min(dc.deck_id) as deck_id, min(d.created_at) as deck_created, min(dc.position) as pos
      from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
      where d.owner_id = v_user and (p_deck_id is null or d.id = p_deck_id)
      group by dc.card_id
    ), due as (
      select m.card_id, m.deck_id, case when s.state = 2 then 0 else 1 end as prio, s.due as sort_key
      from my_cards m join public.user_card_state s on s.card_id = m.card_id and s.user_id = v_user
      where (s.state in (1, 2, 3) and s.due <= v_now) or (s.state in (1, 3) and s.due <= v_ahead)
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
        'new', (select count(*) from fresh)),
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

revoke execute on function public.get_review_queue(bigint, int, int, int) from public, anon;
grant execute on function public.get_review_queue(bigint, int, int, int) to authenticated;
