-- =====================================================================
-- OuiOui v5 · Vocabulario: modo «traducir la frase» en el ciclo FSRS
-- Una sola tarjeta FSRS por palabra con varios modos: FR→apoyo (recall),
-- elegir significado, apoyo→FR (produce), hueco (cloze), escucha (listen)
-- y ahora traducir la frase de ejemplo (sentence). Los modos no crean
-- tarjetas nuevas ni cambian el algoritmo: solo la forma de preguntar.
-- Idempotente; no toca el historial ni el estado de las tarjetas.
-- =====================================================================
alter table public.card_review_logs drop constraint if exists card_review_logs_mode_check;
alter table public.card_review_logs add constraint card_review_logs_mode_check
  check (mode in ('recall', 'choice_meaning', 'produce', 'cloze', 'listen', 'sentence'));

create or replace function public._review_mode(p_state smallint, p_stability float8, p_reps int, p_has_cloze boolean)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_state is null or p_state <> 2 then 'recall'
    when p_stability < 4 then (array['recall', 'choice_meaning'])[1 + (p_reps % 2)]
    else case p_reps % 5
      when 0 then 'produce'
      when 1 then case when p_has_cloze then 'cloze' else 'produce' end
      when 2 then 'listen'
      when 3 then 'sentence'
      else 'recall' end
  end;
$$;

create or replace function public.review_card(
  p_card_id bigint, p_rating int, p_mode text default 'recall', p_correct boolean default null,
  p_duration_ms int default null, p_deck_id bigint default null
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_now    timestamptz := now();
  v_before public.fsrs_card;
  v_after  public.fsrs_card;
  v_rating int := p_rating;
  v_xp     int := 0;
  v_card   public.vocabulary_cards;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_rating not between 1 and 4 then raise exception 'Calificación no válida'; end if;
  if p_mode not in ('recall', 'choice_meaning', 'produce', 'cloze', 'listen', 'sentence') then raise exception 'Modo no válido'; end if;
  -- Solo tarjetas de mis mazos
  if not exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
                 where dc.card_id = p_card_id and d.owner_id = v_user) then
    raise exception 'Tarjeta no encontrada';
  end if;
  select * into v_card from public.vocabulary_cards where id = p_card_id;

  -- Si respondió mal en un modo comprobable, no puede marcar que lo recordaba
  if p_correct is false then v_rating := 1; end if;

  perform 1 from public.user_card_state where user_id = v_user and card_id = p_card_id for update;
  v_before := public._card_state(v_user, p_card_id, v_now);
  v_after  := public._fsrs_review(v_before, v_now, v_rating);

  insert into public.user_card_state as s
    (user_id, card_id, state, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
     learning_steps, last_review, last_rating)
  values (v_user, p_card_id, v_after.state, v_after.due, v_after.stability, v_after.difficulty, v_after.elapsed_days,
          v_after.scheduled_days, v_after.reps, v_after.lapses, v_after.learning_steps, v_after.last_review, v_rating)
  on conflict (user_id, card_id) do update set
    state = excluded.state, due = excluded.due, stability = excluded.stability, difficulty = excluded.difficulty,
    elapsed_days = excluded.elapsed_days, scheduled_days = excluded.scheduled_days, reps = excluded.reps,
    lapses = excluded.lapses, learning_steps = excluded.learning_steps, last_review = excluded.last_review,
    last_rating = excluded.last_rating;

  -- XP solo por tarjetas que tocaba repasar (nuevas o vencidas), con tope diario
  if v_before.state = 0 or v_before.due <= v_now then
    v_xp := public._add_daily_xp(v_user, 'review', 1, 60);
  end if;

  insert into public.card_review_logs
    (user_id, card_id, deck_id, rating, mode, correct, state_before, due_before, stability, difficulty,
     elapsed_days, scheduled_days, duration_ms, xp)
  values (v_user, p_card_id, p_deck_id, v_rating, p_mode, p_correct, v_before.state,
          case when v_before.state = 0 then null else v_before.due end, v_after.stability, v_after.difficulty,
          v_after.elapsed_days, v_after.scheduled_days,
          case when p_duration_ms between 0 and 600000 then p_duration_ms end, v_xp);

  perform public._record_learning(v_user, 'vocabulaire', v_rating > 1, 'vocabulary', 'vocabulary',
    case when v_rating = 1 then jsonb_build_object('wrong', null, 'right', v_card.french, 'note', v_card.spanish) end);

  return json_build_object(
    'card_id', p_card_id, 'rating', v_rating, 'state', v_after.state, 'due', v_after.due,
    'scheduled_days', v_after.scheduled_days, 'stability', v_after.stability, 'xp', v_xp);
end; $$;
