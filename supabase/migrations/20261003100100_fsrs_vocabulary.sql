-- =====================================================================
-- OuiOui · Migración 005: Vocabulario + repetición espaciada (FSRS-6)
--
-- Planificador: port fiel a PL/pgSQL de ts-fsrs 5.4.2 (FSRS-6, parámetros
-- por defecto, pasos de aprendizaje 1m/10m, reaprendizaje 10m, sin fuzz).
-- Se ejecuta en el SERVIDOR: la app no puede fijar sus propios intervalos.
-- La paridad con ts-fsrs se comprueba en supabase/tests/fsrs_parity.test.sql.
--
-- Modelo:
--   vocabulary_cards   banco global de tarjetas (sin datos personales, reutilizable)
--   vocabulary_decks   mazos: de OuiOui (owner_id null) o privados de cada usuario
--   deck_cards         tarjetas de cada mazo
--   user_card_state    estado FSRS por usuario y tarjeta (compartido entre mazos)
--   card_review_logs   historial de repasos
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. FSRS-6
-- Estados: 0 New · 1 Learning · 2 Review · 3 Relearning
-- Ratings: 1 Again · 2 Hard · 3 Good · 4 Easy
-- ---------------------------------------------------------------------
do $$ begin
  create type public.fsrs_card as (
    state          smallint,
    due            timestamptz,
    stability      float8,
    difficulty     float8,
    elapsed_days   int,
    scheduled_days int,
    reps           int,
    lapses         int,
    learning_steps int,
    last_review    timestamptz
  );
exception when duplicate_object then null; end $$;

-- Parámetros por defecto de FSRS-6 (default_w de ts-fsrs 5.4.2). Índices SQL = índice JS + 1.
create or replace function public._fsrs_w()
returns float8[] language sql immutable set search_path = '' as $$
  select array[0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
               1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542]::float8[];
$$;

-- roundTo(x, 8) de ts-fsrs
create or replace function public._fsrs_r8(x float8)
returns float8 language sql immutable set search_path = '' as $$
  select round(x::numeric, 8)::float8;
$$;

create or replace function public._fsrs_clamp(x float8, lo float8, hi float8)
returns float8 language sql immutable set search_path = '' as $$
  select least(greatest(x, lo), hi);
$$;

-- R(t, S): probabilidad de recordar tras t días
create or replace function public._fsrs_forgetting_curve(t float8, s float8)
returns float8 language sql immutable set search_path = '' as $$
  with k as (select -(public._fsrs_w())[21] as decay)
  select public._fsrs_r8(power(1 + public._fsrs_r8(exp(ln(0.9) / k.decay) - 1) * t / s, k.decay)) from k;
$$;

-- I(r=0.9, S): con retención 0.9 el modificador es 1 → intervalo = S redondeado
create or replace function public._fsrs_interval_modifier()
returns float8 language sql immutable set search_path = '' as $$
  with k as (select -(public._fsrs_w())[21] as decay)
  select public._fsrs_r8((power(0.9, 1 / k.decay) - 1) / public._fsrs_r8(exp(ln(0.9) / k.decay) - 1)) from k;
$$;

create or replace function public._fsrs_next_interval(s float8)
returns int language sql immutable set search_path = '' as $$
  -- Math.round de JS (mitades hacia arriba) = round(numeric) para valores positivos
  select least(greatest(1, round((s * public._fsrs_interval_modifier())::numeric)::int), 36500);
$$;

create or replace function public._fsrs_init_stability(g int)
returns float8 language sql immutable set search_path = '' as $$
  select greatest((public._fsrs_w())[g], 0.1);
$$;

create or replace function public._fsrs_init_difficulty(g int)
returns float8 language sql immutable set search_path = '' as $$
  select public._fsrs_r8((public._fsrs_w())[5] - exp((g - 1) * (public._fsrs_w())[6]) + 1);
$$;

create or replace function public._fsrs_next_difficulty(d float8, g int)
returns float8 language plpgsql immutable set search_path = '' as $$
declare
  w float8[] := public._fsrs_w();
  delta_d float8 := -w[7] * (g - 3);
  next_d float8 := d + public._fsrs_r8(delta_d * (10 - d) / 9);  -- linear damping
begin
  return public._fsrs_clamp(
    public._fsrs_r8(w[8] * public._fsrs_init_difficulty(4) + (1 - w[8]) * next_d),  -- mean reversion
    1, 10);
end; $$;

create or replace function public._fsrs_recall_stability(d float8, s float8, r float8, g int)
returns float8 language plpgsql immutable set search_path = '' as $$
declare
  w float8[] := public._fsrs_w();
  hard_penalty float8 := case when g = 2 then w[16] else 1 end;
  easy_bound   float8 := case when g = 4 then w[17] else 1 end;
begin
  return public._fsrs_r8(public._fsrs_clamp(
    s * (1 + exp(w[9]) * (11 - d) * power(s, -w[10]) * (exp((1 - r) * w[11]) - 1) * hard_penalty * easy_bound),
    0.001, 36500));
end; $$;

create or replace function public._fsrs_forget_stability(d float8, s float8, r float8)
returns float8 language plpgsql immutable set search_path = '' as $$
declare w float8[] := public._fsrs_w();
begin
  return public._fsrs_r8(public._fsrs_clamp(
    w[12] * power(d, -w[13]) * (power(s + 1, w[14]) - 1) * exp((1 - r) * w[15]),
    0.001, 36500));
end; $$;

create or replace function public._fsrs_short_term_stability(s float8, g int)
returns float8 language plpgsql immutable set search_path = '' as $$
declare
  w float8[] := public._fsrs_w();
  sinc float8 := power(s, -w[20]) * exp(w[18] * (g - 3 + w[19]));
begin
  if g >= 2 then sinc := greatest(sinc, 1); end if;
  return public._fsrs_r8(public._fsrs_clamp(s * sinc, 0.001, 36500));
end; $$;

-- next_state(): nueva dificultad y estabilidad
create or replace function public._fsrs_next_ds(d float8, s float8, t int, g int, r float8 default null,
                                                out new_d float8, out new_s float8)
language plpgsql immutable set search_path = '' as $$
declare
  w float8[] := public._fsrs_w();
  s_after_fail float8;
begin
  if d = 0 and s = 0 then
    new_d := public._fsrs_clamp(public._fsrs_init_difficulty(g), 1, 10);
    new_s := public._fsrs_init_stability(g);
    return;
  end if;
  r := coalesce(r, public._fsrs_forgetting_curve(t, s));
  if t = 0 then
    new_s := public._fsrs_short_term_stability(s, g);
  elsif g = 1 then
    s_after_fail := public._fsrs_forget_stability(d, s, r);
    new_s := public._fsrs_clamp(public._fsrs_r8(s / exp(w[18] * w[19])), 0.001, s_after_fail);
  else
    new_s := public._fsrs_recall_stability(d, s, r, g);
  end if;
  new_d := public._fsrs_next_difficulty(d, g);
end; $$;

-- BasicLearningStepsStrategy: minutos y siguiente paso (null = se gradúa a Review)
create or replace function public._fsrs_step(strategy_state int, cur_step int, g int,
                                             out minutes int, out next_step int)
language plpgsql immutable set search_path = '' as $$
declare
  steps int[] := case when strategy_state in (2, 3) then array[10] else array[1, 10] end;
  len int := array_length(steps, 1);
begin
  minutes := null; next_step := null;
  if cur_step >= len then return; end if;
  if strategy_state = 2 then
    if g = 1 then minutes := steps[greatest(0, cur_step) + 1]; next_step := 0; end if;
    return;
  end if;
  if g = 1 then
    minutes := steps[1]; next_step := 0;
  elsif g = 2 then
    minutes := case when len = 1 then round(steps[1] * 1.5) else round((steps[1] + steps[2]) / 2.0) end;
    next_step := cur_step;
  elsif g = 3 and cur_step + 1 < len then
    minutes := steps[cur_step + 2]; next_step := cur_step + 1;
  end if;
end; $$;

-- Aplica el paso de aprendizaje o gradúa la tarjeta (applyLearningSteps)
create or replace function public._fsrs_apply_steps(c public.fsrs_card, now_ts timestamptz, g int,
                                                    strategy_state int, cur_step int, to_state int)
returns public.fsrs_card language plpgsql immutable set search_path = '' as $$
declare
  st record;
  ivl int;
begin
  select * into st from public._fsrs_step(strategy_state, cur_step, g);
  if st.minutes is not null and st.minutes > 0 and st.minutes < 1440 then
    c.learning_steps := st.next_step;
    c.scheduled_days := 0;
    c.state := to_state;
    c.due := now_ts + make_interval(mins => st.minutes);
  else
    c.state := 2;
    c.learning_steps := 0;
    ivl := public._fsrs_next_interval(c.stability);
    c.scheduled_days := ivl;
    c.due := now_ts + make_interval(days => ivl);
  end if;
  return c;
end; $$;

-- Repasa una tarjeta con una calificación y devuelve su nuevo estado
create or replace function public._fsrs_review(c public.fsrs_card, now_ts timestamptz, g int)
returns public.fsrs_card language plpgsql immutable set search_path = '' as $$
declare
  n public.fsrs_card := c;
  elapsed int := 0;
  ds record;
  r float8;
  s_hard float8; s_good float8; s_easy float8;
  d_hard float8; d_good float8; d_easy float8;
  i_hard int; i_good int; i_easy int;
begin
  if g not between 1 and 4 then raise exception 'Calificación no válida'; end if;
  if c.state <> 0 and c.last_review is not null then
    -- dateDiffInDays: diferencia de días naturales en UTC
    elapsed := (now_ts at time zone 'UTC')::date - (c.last_review at time zone 'UTC')::date;
  end if;
  n.last_review := now_ts;
  n.elapsed_days := elapsed;
  n.reps := coalesce(c.reps, 0) + 1;

  if c.state = 0 then
    select * into ds from public._fsrs_next_ds(0, 0, elapsed, g);
    n.difficulty := ds.new_d; n.stability := ds.new_s;
    return public._fsrs_apply_steps(n, now_ts, g, 0, coalesce(c.learning_steps, 0), 1);
  end if;

  if c.state in (1, 3) then
    select * into ds from public._fsrs_next_ds(c.difficulty, c.stability, elapsed, g);
    n.difficulty := ds.new_d; n.stability := ds.new_s;
    return public._fsrs_apply_steps(n, now_ts, g, c.state, coalesce(c.learning_steps, 0), c.state);
  end if;

  -- Review
  r := public._fsrs_forgetting_curve(elapsed, c.stability);
  if g = 1 then
    select * into ds from public._fsrs_next_ds(c.difficulty, c.stability, elapsed, 1, r);
    n.difficulty := ds.new_d; n.stability := ds.new_s;
    n := public._fsrs_apply_steps(n, now_ts, 1, 2, coalesce(c.learning_steps, 0), 3);
    n.lapses := coalesce(c.lapses, 0) + 1;
    return n;
  end if;

  select new_d, new_s into d_hard, s_hard from public._fsrs_next_ds(c.difficulty, c.stability, elapsed, 2, r);
  select new_d, new_s into d_good, s_good from public._fsrs_next_ds(c.difficulty, c.stability, elapsed, 3, r);
  select new_d, new_s into d_easy, s_easy from public._fsrs_next_ds(c.difficulty, c.stability, elapsed, 4, r);
  i_hard := public._fsrs_next_interval(s_hard);
  i_good := public._fsrs_next_interval(s_good);
  i_hard := least(i_hard, i_good);
  i_good := greatest(i_good, i_hard + 1);
  i_easy := greatest(public._fsrs_next_interval(s_easy), i_good + 1);

  n.state := 2;
  n.learning_steps := 0;
  if g = 2 then
    n.difficulty := d_hard; n.stability := s_hard; n.scheduled_days := i_hard;
  elsif g = 3 then
    n.difficulty := d_good; n.stability := s_good; n.scheduled_days := i_good;
  else
    n.difficulty := d_easy; n.stability := s_easy; n.scheduled_days := i_easy;
  end if;
  n.due := now_ts + make_interval(days => n.scheduled_days);
  return n;
end; $$;

-- Tarjeta nueva (createEmptyCard)
create or replace function public._fsrs_empty(now_ts timestamptz)
returns public.fsrs_card language sql immutable set search_path = '' as $$
  select row(0::smallint, now_ts, 0::float8, 0::float8, 0, 0, 0, 0, 0, null::timestamptz)::public.fsrs_card;
$$;

-- Vista previa: la fecha que daría cada botón (lo que se muestra bajo Otra vez / Difícil / Bien / Fácil)
create or replace function public._fsrs_preview(c public.fsrs_card, now_ts timestamptz)
returns json language sql immutable set search_path = '' as $$
  select json_build_object(
    'again', (public._fsrs_review(c, now_ts, 1)).due,
    'hard',  (public._fsrs_review(c, now_ts, 2)).due,
    'good',  (public._fsrs_review(c, now_ts, 3)).due,
    'easy',  (public._fsrs_review(c, now_ts, 4)).due);
$$;

-- ---------------------------------------------------------------------
-- 2. NORMALIZACIÓN (anti-duplicados). Misma lógica que supabase/functions/_shared/french.ts
-- ---------------------------------------------------------------------
create or replace function public._normalize_lemma(p text)
returns text language sql stable set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        extensions.unaccent(lower(translate(btrim(coalesce(p, '')), '’‘´`', ''''''''''))),
        '^((le|la|les|un|une|des|du|de la)\s+|l'')', ''),
      '[^a-z0-9 ]+', ' ', 'g'),
    '\s+', ' ', 'g'));
$$;

create or replace function public._normalize_topic(p text)
returns text language sql stable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(extensions.unaccent(lower(coalesce(p, ''))), '[^a-z0-9 ]+', ' ', 'g'), '\s+', ' ', 'g'));
$$;

-- ---------------------------------------------------------------------
-- 3. TABLAS
-- ---------------------------------------------------------------------
create table if not exists public.vocabulary_cards (
  id                        bigint generated always as identity primary key,
  french                    text not null check (char_length(french) between 1 and 80),
  french_norm               text not null,
  part_of_speech            text not null check (part_of_speech in
                              ('noun', 'verb', 'adjective', 'adverb', 'expression', 'preposition',
                               'pronoun', 'conjunction', 'interjection', 'other')),
  gender                    text check (gender in ('m', 'f', 'mf')),
  spanish                   text not null check (char_length(spanish) between 1 and 120),
  ipa                       text not null check (char_length(ipa) between 2 and 80),
  example_fr                text not null check (char_length(example_fr) between 3 and 220),
  example_es                text not null check (char_length(example_es) between 3 and 220),
  notes                     text check (char_length(notes) <= 300),
  level                     text not null check (level in ('A2', 'B1', 'B2')),
  difficulty                smallint not null default 2 check (difficulty between 1 and 5),
  tags                      text[] not null default '{}',
  audio_word_url            text,
  audio_example_url         text,
  source                    text not null default 'curated' check (source in ('curated', 'ai')),
  status                    text not null default 'approved' check (status in ('approved', 'generated', 'reported')),
  legacy_vocabulary_item_id bigint unique references public.vocabulary_items(id) on delete set null,
  created_at                timestamptz not null default now(),
  unique (french_norm, part_of_speech)
);

create table if not exists public.vocabulary_decks (
  id             bigint generated always as identity primary key,
  slug           text unique,                                                 -- solo mazos de OuiOui
  owner_id       uuid references public.profiles(id) on delete cascade,       -- null = mazo de OuiOui
  title          text not null check (char_length(title) between 1 and 80),
  topic          text not null,
  topic_norm     text not null,
  level          text not null check (level in ('A2', 'B1', 'B2')),
  emoji          text not null default '📚',
  description    text,
  source         text not null check (source in ('curated', 'ai')),
  origin_deck_id bigint references public.vocabulary_decks(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists vocabulary_decks_owner on public.vocabulary_decks (owner_id, created_at desc);
create index if not exists vocabulary_decks_cache on public.vocabulary_decks (topic_norm, level) where source = 'ai';

create table if not exists public.deck_cards (
  deck_id  bigint not null references public.vocabulary_decks(id) on delete cascade,
  card_id  bigint not null references public.vocabulary_cards(id) on delete cascade,
  position int not null default 0,
  primary key (deck_id, card_id)
);
create index if not exists deck_cards_card on public.deck_cards (card_id);

create table if not exists public.user_card_state (
  user_id        uuid   not null references public.profiles(id) on delete cascade,
  card_id        bigint not null references public.vocabulary_cards(id) on delete cascade,
  state          smallint not null check (state between 0 and 3),
  due            timestamptz not null,
  stability      float8 not null,
  difficulty     float8 not null,
  elapsed_days   int not null default 0,
  scheduled_days int not null default 0,
  reps           int not null default 0,
  lapses         int not null default 0,
  learning_steps int not null default 0,
  last_review    timestamptz,
  last_rating    smallint check (last_rating between 1 and 4),
  primary key (user_id, card_id)
);
create index if not exists user_card_state_due on public.user_card_state (user_id, due);

create table if not exists public.card_review_logs (
  id             bigint generated always as identity primary key,
  user_id        uuid   not null references public.profiles(id) on delete cascade,
  card_id        bigint not null references public.vocabulary_cards(id) on delete cascade,
  deck_id        bigint references public.vocabulary_decks(id) on delete set null,
  rating         smallint not null check (rating between 1 and 4),
  mode           text not null check (mode in ('recall', 'choice_meaning', 'produce', 'cloze', 'listen')),
  correct        boolean,                 -- en modos escritos/de elección
  state_before   smallint not null,
  due_before     timestamptz,
  stability      float8 not null,          -- tras el repaso
  difficulty     float8 not null,
  elapsed_days   int not null,
  scheduled_days int not null,
  duration_ms    int check (duration_ms between 0 and 600000),
  xp             int not null default 0,
  reviewed_at    timestamptz not null default now()
);
create index if not exists card_review_logs_user on public.card_review_logs (user_id, reviewed_at desc);

-- ---------------------------------------------------------------------
-- 4. RLS: el banco de tarjetas es contenido; mazos privados solo para su dueño
-- ---------------------------------------------------------------------
alter table public.vocabulary_cards enable row level security;
alter table public.vocabulary_decks enable row level security;
alter table public.deck_cards       enable row level security;
alter table public.user_card_state  enable row level security;
alter table public.card_review_logs enable row level security;

drop policy if exists "tarjetas legibles" on public.vocabulary_cards;
drop policy if exists "mazos visibles" on public.vocabulary_decks;
drop policy if exists "cartas de mazos visibles" on public.deck_cards;
drop policy if exists "solo el dueño" on public.user_card_state;
drop policy if exists "solo el dueño" on public.card_review_logs;

create policy "tarjetas legibles" on public.vocabulary_cards for select to authenticated using (status <> 'reported');
create policy "mazos visibles" on public.vocabulary_decks for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy "cartas de mazos visibles" on public.deck_cards for select to authenticated
  using (exists (select 1 from public.vocabulary_decks d where d.id = deck_id
                 and (d.owner_id is null or d.owner_id = (select auth.uid()))));
create policy "solo el dueño" on public.user_card_state  for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.card_review_logs for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.vocabulary_cards, public.vocabulary_decks, public.deck_cards,
  public.user_card_state, public.card_review_logs from anon, authenticated;
grant select on public.vocabulary_cards, public.vocabulary_decks, public.deck_cards,
  public.user_card_state, public.card_review_logs to authenticated;

-- ---------------------------------------------------------------------
-- 5. FUNCIONES INTERNAS
-- ---------------------------------------------------------------------

-- Estado FSRS del usuario para una tarjeta (vacío si es nueva)
create or replace function public._card_state(p_user uuid, p_card bigint, p_now timestamptz)
returns public.fsrs_card language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select row(s.state, s.due, s.stability, s.difficulty, s.elapsed_days, s.scheduled_days,
                s.reps, s.lapses, s.learning_steps, s.last_review)::public.fsrs_card
     from public.user_card_state s where s.user_id = p_user and s.card_id = p_card),
    public._fsrs_empty(p_now));
$$;

-- XP acumulada en una fila diaria por fuente (evita miles de filas pequeñas)
create or replace function public._add_daily_xp(p_user uuid, p_source text, p_points int, p_daily_cap int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_tz    text := public._user_tz(p_user);
  v_today date := public._local_date(now(), v_tz);
  v_used  int;
  v_add   int;
  v_row   bigint;
begin
  select coalesce(sum(points), 0) into v_used from public.point_events
  where user_id = p_user and source = p_source and public._local_date(created_at, v_tz) = v_today;
  v_add := least(p_points, greatest(p_daily_cap - v_used, 0));
  if v_add <= 0 then return 0; end if;

  select id into v_row from public.point_events
  where user_id = p_user and source = p_source and public._local_date(created_at, v_tz) = v_today
    and points + v_add <= 100
  order by id desc limit 1 for update;
  if v_row is null then
    insert into public.point_events (user_id, lesson_id, source, points) values (p_user, null, p_source, v_add);
  else
    update public.point_events set points = points + v_add where id = v_row;
  end if;
  update public.profiles set total_points = total_points + v_add where id = p_user;
  return v_add;
end; $$;

-- Crea (o reutiliza) tarjetas a partir de JSON validado y devuelve sus ids en orden
create or replace function public._upsert_cards(p_cards jsonb, p_level text, p_source text)
returns bigint[] language plpgsql security definer set search_path = '' as $$
declare
  v_card jsonb;
  v_id   bigint;
  v_ids  bigint[] := '{}';
begin
  for v_card in select * from jsonb_array_elements(p_cards) loop
    insert into public.vocabulary_cards
      (french, french_norm, part_of_speech, gender, spanish, ipa, example_fr, example_es, notes, level, difficulty, tags, source,
       status)
    values (
      v_card->>'french', public._normalize_lemma(v_card->>'french'), v_card->>'part_of_speech',
      nullif(v_card->>'gender', ''), v_card->>'spanish', v_card->>'ipa', v_card->>'example_fr', v_card->>'example_es',
      nullif(v_card->>'notes', ''), p_level, coalesce((v_card->>'difficulty')::smallint, 2),
      coalesce(array(select jsonb_array_elements_text(v_card->'tags')), '{}'), p_source,
      case when p_source = 'ai' then 'generated' else 'approved' end)
    on conflict (french_norm, part_of_speech) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.vocabulary_cards
      where french_norm = public._normalize_lemma(v_card->>'french') and part_of_speech = v_card->>'part_of_speech';
    end if;
    if not (v_id = any (v_ids)) then v_ids := v_ids || v_id; end if;
  end loop;
  return v_ids;
end; $$;

-- Crea un mazo privado del usuario con las tarjetas indicadas
create or replace function public._create_user_deck(p_user uuid, p_title text, p_topic text, p_level text,
                                                    p_emoji text, p_source text, p_card_ids bigint[],
                                                    p_origin bigint default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_deck bigint;
begin
  insert into public.vocabulary_decks (owner_id, title, topic, topic_norm, level, emoji, source, origin_deck_id)
  values (p_user, left(p_title, 80), p_topic, public._normalize_topic(p_topic), p_level, coalesce(p_emoji, '📚'),
          p_source, p_origin)
  returning id into v_deck;
  insert into public.deck_cards (deck_id, card_id, position)
  select v_deck, c, ord::int from unnest(p_card_ids) with ordinality as t(c, ord)
  on conflict do nothing;
  return v_deck;
end; $$;

-- Caché de generación: un mazo IA existente del mismo tema y nivel con suficientes tarjetas
create or replace function public._find_cached_ai_deck(p_topic text, p_level text, p_count int)
returns bigint[] language sql stable security definer set search_path = '' as $$
  select (array_agg(dc.card_id order by dc.position))[1:p_count]
  from public.vocabulary_decks d join public.deck_cards dc on dc.deck_id = d.id
  where d.id = (
    select d2.id from public.vocabulary_decks d2
    where d2.source = 'ai' and d2.topic_norm = public._normalize_topic(p_topic) and d2.level = p_level
      and (select count(*) from public.deck_cards x where x.deck_id = d2.id) >= p_count
    order by d2.created_at desc limit 1)
  group by d.id;
$$;

-- Modo de estudio activo según la madurez de la tarjeta
create or replace function public._review_mode(p_state smallint, p_stability float8, p_reps int, p_has_cloze boolean)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_state is null or p_state <> 2 then 'recall'
    when p_stability < 4 then (array['recall', 'choice_meaning'])[1 + (p_reps % 2)]
    else case p_reps % 4
      when 0 then 'produce'
      when 1 then case when p_has_cloze then 'cloze' else 'produce' end
      when 2 then 'listen'
      else 'recall' end
  end;
$$;

-- Frase de ejemplo con la palabra oculta (si aparece tal cual)
create or replace function public._cloze(p_example text, p_french text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_word text := regexp_replace(btrim(p_french), '^((le|la|les|un|une|des)\s+|l['']\s*)', '', 'i');
  v_pos  int;
begin
  v_pos := position(lower(v_word) in lower(p_example));
  if v_word = '' or v_pos = 0 then return null; end if;
  return substr(p_example, 1, v_pos - 1) || '_____' || substr(p_example, v_pos + char_length(v_word));
end; $$;

-- ---------------------------------------------------------------------
-- 6. API PARA LA APP
-- ---------------------------------------------------------------------

-- Estadísticas de un conjunto de tarjetas para el usuario
create or replace function public._deck_stats(p_user uuid, p_deck bigint)
returns json language sql stable security definer set search_path = '' as $$
  with cards as (
    select dc.card_id, s.state, s.due, s.stability
    from public.deck_cards dc
    left join public.user_card_state s on s.card_id = dc.card_id and s.user_id = p_user
    where dc.deck_id = p_deck
  ), days as (
    select distinct public._local_date(l.reviewed_at, public._user_tz(p_user)) as d
    from public.card_review_logs l join public.deck_cards dc on dc.card_id = l.card_id and dc.deck_id = p_deck
    where l.user_id = p_user
  ), ranked as (
    -- días consecutivos: en orden descendente, d + nº de fila es constante dentro de cada racha
    select d, d + (row_number() over (order by d desc))::int as grp from days
  ), streak as (
    select case
      when (select max(d) from days) >= public._local_date(now(), public._user_tz(p_user)) - 1
      then (select count(*) from ranked where grp = (select grp from ranked order by d desc limit 1))
      else 0 end as n
  )
  select json_build_object(
    'total', count(*),
    'new', count(*) filter (where state is null or state = 0),
    'learning', count(*) filter (where state in (1, 3)),
    'due', count(*) filter (where state in (1, 2, 3) and due <= now()),
    'mastered', count(*) filter (where state = 2 and stability >= 21),
    'streak', (select n from streak))
  from cards;
$$;

-- Pantalla Vocabulario: mis mazos, catálogo de OuiOui, contadores y preferencias
create or replace function public.get_vocabulary_home()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return json_build_object(
    'settings', (select json_build_object('daily_new_cards', daily_new_cards, 'show_ipa', show_ipa,
                                          'current_level', current_level)
                 from public.profiles where id = v_user),
    'my_decks', coalesce((
      select json_agg(json_build_object(
        'id', d.id, 'title', d.title, 'topic', d.topic, 'level', d.level, 'emoji', d.emoji,
        'source', d.source, 'created_at', d.created_at, 'stats', public._deck_stats(v_user, d.id))
        order by d.created_at desc)
      from public.vocabulary_decks d where d.owner_id = v_user), '[]'::json),
    'catalog', coalesce((
      select json_agg(json_build_object(
        'id', d.id, 'title', d.title, 'level', d.level, 'emoji', d.emoji, 'description', d.description,
        'card_count', (select count(*) from public.deck_cards x where x.deck_id = d.id))
        order by d.level, d.title)
      from public.vocabulary_decks d
      where d.owner_id is null
        and not exists (select 1 from public.vocabulary_decks m where m.owner_id = v_user and m.origin_deck_id = d.id)),
      '[]'::json)
  );
end; $$;

-- Añadir un mazo de OuiOui a "Mis mazos"
create or replace function public.add_catalog_deck(p_deck_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_src  public.vocabulary_decks;
  v_id   bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_src from public.vocabulary_decks where id = p_deck_id and owner_id is null;
  if not found then raise exception 'Mazo no encontrado'; end if;
  select id into v_id from public.vocabulary_decks where owner_id = v_user and origin_deck_id = p_deck_id;
  if v_id is not null then return v_id; end if;
  return public._create_user_deck(v_user, v_src.title, v_src.topic, v_src.level, v_src.emoji, 'curated',
    array(select card_id from public.deck_cards where deck_id = p_deck_id order by position), p_deck_id);
end; $$;

create or replace function public.delete_deck(p_deck_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  delete from public.vocabulary_decks where id = p_deck_id and owner_id = auth.uid();
  if not found then raise exception 'Mazo no encontrado'; end if;
end; $$;

-- Detalle de un mazo (lista de palabras con su estado)
create or replace function public.get_deck(p_deck_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.vocabulary_decks where id = p_deck_id and (owner_id = v_user or owner_id is null)) then
    raise exception 'Mazo no encontrado';
  end if;
  return (
    select json_build_object(
      'deck', json_build_object('id', d.id, 'title', d.title, 'topic', d.topic, 'level', d.level, 'emoji', d.emoji,
                                'source', d.source, 'owned', d.owner_id = v_user, 'created_at', d.created_at),
      'stats', public._deck_stats(v_user, d.id),
      'cards', coalesce((
        select json_agg(json_build_object(
          'id', c.id, 'french', c.french, 'spanish', c.spanish, 'ipa', c.ipa, 'part_of_speech', c.part_of_speech,
          'gender', c.gender, 'example_fr', c.example_fr, 'example_es', c.example_es, 'notes', c.notes,
          'audio_word_url', c.audio_word_url, 'audio_example_url', c.audio_example_url,
          'state', s.state, 'due', s.due, 'stability', s.stability) order by dc.position)
        from public.deck_cards dc
        join public.vocabulary_cards c on c.id = dc.card_id
        left join public.user_card_state s on s.card_id = c.id and s.user_id = v_user
        where dc.deck_id = d.id), '[]'::json))
    from public.vocabulary_decks d where d.id = p_deck_id);
end; $$;

-- Contadores de repaso de hoy (Home, Repasar, insignia de la pestaña)
create or replace function public.get_review_counts()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_tz    text;
  v_quota int;
  v_new_avail int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_tz := public._user_tz(v_user);
  v_quota := greatest((select daily_new_cards from public.profiles where id = v_user) - (
    select count(*) from public.card_review_logs l
    where l.user_id = v_user and l.state_before = 0 and public._local_date(l.reviewed_at, v_tz) = public._local_date(now(), v_tz)), 0);
  select count(distinct dc.card_id) into v_new_avail
  from public.vocabulary_decks d join public.deck_cards dc on dc.deck_id = d.id
  where d.owner_id = v_user
    and not exists (select 1 from public.user_card_state s where s.user_id = v_user and s.card_id = dc.card_id);

  return (
    select json_build_object(
      'new', least(v_quota, v_new_avail),
      'new_available', v_new_avail,
      'learning', count(*) filter (where s.state in (1, 3) and s.due <= now()),
      'review', count(*) filter (where s.state = 2 and s.due <= now()),
      'reviewed_today', (select count(*) from public.card_review_logs l
                         where l.user_id = v_user and public._local_date(l.reviewed_at, v_tz) = public._local_date(now(), v_tz)),
      'learned', count(*) filter (where s.reps > 0),
      'mastered', count(*) filter (where s.state = 2 and s.stability >= 21))
    from public.user_card_state s
    where s.user_id = v_user
      and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
                  where dc.card_id = s.card_id and d.owner_id = v_user));
end; $$;

-- Cola de repaso: 1) vencidas, 2) falladas/en aprendizaje, 3) nuevas (con límite diario)
create or replace function public.get_review_queue(p_deck_id bigint default null, p_limit int default 40, p_extra_new int default 0)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_tz    text;
  v_now   timestamptz := now();
  v_quota int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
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
      where s.state in (1, 2, 3) and s.due <= v_now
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

-- Registra un repaso: el servidor calcula FSRS, guarda el historial, XP y errores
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
  if p_mode not in ('recall', 'choice_meaning', 'produce', 'cloze', 'listen') then raise exception 'Modo no válido'; end if;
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

-- ---------------------------------------------------------------------
-- 7. PERMISOS
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public._fsrs_w()', 'public._fsrs_r8(float8)', 'public._fsrs_clamp(float8, float8, float8)',
    'public._fsrs_forgetting_curve(float8, float8)', 'public._fsrs_interval_modifier()', 'public._fsrs_next_interval(float8)',
    'public._fsrs_init_stability(int)', 'public._fsrs_init_difficulty(int)', 'public._fsrs_next_difficulty(float8, int)',
    'public._fsrs_recall_stability(float8, float8, float8, int)', 'public._fsrs_forget_stability(float8, float8, float8)',
    'public._fsrs_short_term_stability(float8, int)', 'public._fsrs_next_ds(float8, float8, int, int, float8)',
    'public._fsrs_step(int, int, int)', 'public._fsrs_apply_steps(public.fsrs_card, timestamptz, int, int, int, int)',
    'public._fsrs_review(public.fsrs_card, timestamptz, int)', 'public._fsrs_empty(timestamptz)',
    'public._fsrs_preview(public.fsrs_card, timestamptz)', 'public._normalize_lemma(text)', 'public._normalize_topic(text)',
    'public._card_state(uuid, bigint, timestamptz)', 'public._add_daily_xp(uuid, text, int, int)',
    'public._upsert_cards(jsonb, text, text)', 'public._create_user_deck(uuid, text, text, text, text, text, bigint[], bigint)',
    'public._find_cached_ai_deck(text, text, int)', 'public._review_mode(smallint, float8, int, boolean)',
    'public._cloze(text, text)', 'public._deck_stats(uuid, bigint)']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- La Edge Function de mazos (service_role) usa estas internas
grant execute on function public._upsert_cards(jsonb, text, text) to service_role;
grant execute on function public._create_user_deck(uuid, text, text, text, text, text, bigint[], bigint) to service_role;
grant execute on function public._find_cached_ai_deck(text, text, int) to service_role;
grant execute on function public._normalize_lemma(text) to service_role;
grant execute on function public._normalize_topic(text) to service_role;

revoke execute on function public.get_vocabulary_home()                          from public, anon;
revoke execute on function public.add_catalog_deck(bigint)                       from public, anon;
revoke execute on function public.delete_deck(bigint)                            from public, anon;
revoke execute on function public.get_deck(bigint)                               from public, anon;
revoke execute on function public.get_review_counts()                            from public, anon;
revoke execute on function public.get_review_queue(bigint, int, int)             from public, anon;
revoke execute on function public.review_card(bigint, int, text, boolean, int, bigint) from public, anon;
grant execute on function public.get_vocabulary_home()                           to authenticated;
grant execute on function public.add_catalog_deck(bigint)                        to authenticated;
grant execute on function public.delete_deck(bigint)                             to authenticated;
grant execute on function public.get_deck(bigint)                                to authenticated;
grant execute on function public.get_review_counts()                             to authenticated;
grant execute on function public.get_review_queue(bigint, int, int)              to authenticated;
grant execute on function public.review_card(bigint, int, text, boolean, int, bigint) to authenticated;
