-- =====================================================================
-- OuiOui · Iteración 10 · vocabulario útil, favoritos y Mon carnet
--   · «Vocabulaire utile» de un audio / texto: tarjetas del catálogo que aparecen en el texto (sin IA)
--   · Guardar (⭐ favoritos) ≠ Añadir al repaso (FSRS): dos acciones y dos tablas distintas
--   · Mon carnet: frases propias del alumno; se pueden pasar al repaso como tarjeta personal
-- Tarjetas personales: vocabulary_cards.owner_id (solo las ve su dueño) y french_norm con prefijo propio,
-- para no chocar nunca con el catálogo (unique french_norm + part_of_speech) ni aparecer en sus búsquedas.
-- FSRS no cambia: las tarjetas entran por un mazo del alumno («Mis palabras guardadas»).
-- Idempotente. No borra datos.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 1. tarjetas y mazo personales
alter table public.vocabulary_cards add column if not exists owner_id uuid references public.profiles(id) on delete cascade;
-- El IPA es opcional: las tarjetas del glosario y las personales no lo tienen (la app solo lo muestra si existe)
alter table public.vocabulary_cards alter column ipa drop not null;
create index if not exists vocabulary_cards_owner on public.vocabulary_cards (owner_id) where owner_id is not null;
alter table public.vocabulary_cards drop constraint if exists vocabulary_cards_source_check;
alter table public.vocabulary_cards add constraint vocabulary_cards_source_check check (source in ('curated', 'ai', 'user'));
alter table public.vocabulary_cards drop constraint if exists vocabulary_cards_owner_check;
alter table public.vocabulary_cards add constraint vocabulary_cards_owner_check check ((source = 'user') = (owner_id is not null));
drop policy if exists "tarjetas legibles" on public.vocabulary_cards;
create policy "tarjetas legibles" on public.vocabulary_cards for select to authenticated
  using (status <> 'reported' and (owner_id is null or owner_id = (select auth.uid())));

alter table public.vocabulary_decks drop constraint if exists vocabulary_decks_source_check;
alter table public.vocabulary_decks add constraint vocabulary_decks_source_check check (source in ('curated', 'ai', 'mistakes', 'personal'));

/** Mazo personal del alumno («Mis palabras guardadas»): se crea la primera vez. */
create or replace function public._personal_deck(p_user uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_deck bigint;
begin
  select id into v_deck from public.vocabulary_decks where owner_id = p_user and source = 'personal' order by id limit 1;
  if v_deck is null then
    insert into public.vocabulary_decks (owner_id, title, topic, topic_norm, level, emoji, description, source, i18n)
    values (p_user, 'Mis palabras guardadas', 'Mis palabras', public._normalize_topic('Mis palabras'),
            coalesce((select current_level from public.profiles where id = p_user), 'A2'), '⭐',
            'Palabras y frases que has añadido al repaso', 'personal',
            jsonb_build_object('en', jsonb_build_object('title', 'My saved words', 'topic', 'My words',
                                                        'description', 'Words and phrases you have added to your reviews')))
    returning id into v_deck;
  end if;
  return v_deck;
end; $$;
revoke all on function public._personal_deck(uuid) from public, anon, authenticated;

/** ¿Está la tarjeta ya en el repaso del alumno (FSRS o un mazo suyo)? */
create or replace function public._card_in_review(p_user uuid, p_card bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_card_state s where s.user_id = p_user and s.card_id = p_card)
      or exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id
                 where dc.card_id = p_card and d.owner_id = p_user);
$$;
revoke all on function public._card_in_review(uuid, bigint) from public, anon, authenticated;

/** Añadir al repaso (FSRS) tarjetas del catálogo: entran en el mazo personal y FSRS las presenta como nuevas. */
create or replace function public.add_cards_to_review(p_card_ids bigint[])
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_deck bigint; v_n int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if cardinality(coalesce(p_card_ids, '{}')) = 0 or cardinality(p_card_ids) > 50 then raise exception 'Lista de tarjetas no válida'; end if;
  v_deck := public._personal_deck(v_user);
  insert into public.deck_cards (deck_id, card_id, position)
  select v_deck, c.id, coalesce((select max(position) from public.deck_cards where deck_id = v_deck), 0) + row_number() over (order by c.id)
  from public.vocabulary_cards c
  where c.id = any (p_card_ids) and c.status = 'approved' and (c.owner_id is null or c.owner_id = v_user)
    and not public._card_in_review(v_user, c.id)
  on conflict (deck_id, card_id) do nothing;
  get diagnostics v_n = row_count;
  return json_build_object('added', v_n, 'deck_id', v_deck);
end; $$;

/** Añadir al repaso una frase propia (Mon carnet, favoritos): crea una tarjeta personal (solo la ve su dueño). */
create or replace function public.add_phrase_to_review(p_text_fr text, p_translation text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_fr   text := btrim(coalesce(p_text_fr, ''));
  v_tr   text := btrim(coalesce(p_translation, ''));
  v_norm text;
  v_card bigint;
  v_deck bigint;
  v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if char_length(v_fr) > 80 then raise exception 'PHRASE_TOO_LONG'; end if;
  if char_length(v_fr) < 3 then raise exception 'El texto es demasiado corto'; end if;
  if char_length(v_tr) not between 3 and 120 then raise exception 'TRANSLATION_REQUIRED'; end if;
  v_lang := public._support_lang(v_user);
  v_norm := '~' || v_user::text || ' ' || public._normalize_lemma(v_fr);
  select id into v_card from public.vocabulary_cards where owner_id = v_user and french_norm = v_norm;
  if v_card is null then
    insert into public.vocabulary_cards (french, french_norm, part_of_speech, spanish, example_fr, example_es, level, difficulty, tags,
                                         source, status, owner_id, i18n)
    values (v_fr, v_norm, 'expression', v_tr, v_fr, v_tr,
            coalesce((select current_level from public.profiles where id = v_user), 'A2'), 3, array['personal'],
            'user', 'approved', v_user,
            case when v_lang = 'en' then jsonb_build_object('en', jsonb_build_object('spanish', v_tr, 'example_es', v_tr)) else '{}'::jsonb end)
    on conflict (french_norm, part_of_speech) do update set spanish = excluded.spanish
    returning id into v_card;
  end if;
  v_deck := public._personal_deck(v_user);
  insert into public.deck_cards (deck_id, card_id, position)
  values (v_deck, v_card, coalesce((select max(position) from public.deck_cards where deck_id = v_deck), 0) + 1)
  on conflict (deck_id, card_id) do nothing;
  return json_build_object('card_id', v_card, 'deck_id', v_deck);
end; $$;

drop trigger if exists vocabulary_cards_rate on public.vocabulary_cards;
create trigger vocabulary_cards_rate before insert on public.vocabulary_cards
  for each row execute function public._row_rate_limit('200', 'owner_id');

-- ------------------------------------------------------------------ 2. favoritos (⭐ Guardar)
create table if not exists public.favorites (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('word', 'phrase', 'rule', 'correction', 'example')),
  text_fr    text not null check (char_length(text_fr) between 1 and 400),
  detail     text check (char_length(detail) <= 600),          -- traducción, forma incorrecta o explicación
  card_id    bigint references public.vocabulary_cards(id) on delete set null,
  topic_id   bigint references public.grammar_topics(id) on delete set null,
  source     text check (char_length(source) <= 40),             -- listening, feedback, writing, grammar…
  created_at timestamptz not null default now(),
  unique (user_id, kind, text_fr)
);
create index if not exists favorites_user on public.favorites (user_id, created_at desc);
alter table public.favorites enable row level security;
drop policy if exists "solo el dueño" on public.favorites;
create policy "solo el dueño" on public.favorites for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.favorites from anon, authenticated;
grant select on public.favorites to authenticated;
drop trigger if exists favorites_rate on public.favorites;
create trigger favorites_rate before insert on public.favorites for each row execute function public._row_rate_limit('300', 'user_id');

-- ------------------------------------------------------------------ 3. vocabulaire utile
/**
 * Vocabulario útil de un texto: tarjetas del catálogo cuyo lema aparece en el texto (n-gramas de 1–3 palabras,
 * sin artículos ni acentos). Sin palabras gramaticales (pronombres, preposiciones, conjunciones) ni las más
 * frecuentes. Primero las expresiones más largas y las tarjetas más difíciles; una palabra incluida en una
 * expresión ya elegida no se repite. Máximo p_limit (3–6 habitualmente).
 */
create or replace function public._text_vocab(p_text text, p_limit int default 6)
returns table (card_id bigint, pos int)
language sql stable security definer set search_path = '' as $$
  with w as (
    select x.word, x.i::int as i
    from unnest(regexp_split_to_array(public._normalize_topic(coalesce(p_text, '')), ' ')) with ordinality as x(word, i)
    where x.word <> ''
  ), grams as (
    select w1.i as i, 1 as n, w1.word as g from w w1
    union all  -- plural regular (comprimés → comprimé, travaux se busca tal cual)
    select w1.i, 1, regexp_replace(w1.word, 's$', '') from w w1 where w1.word ~ '[a-z]{4,}s$'
    union all
    select w1.i, 2, w1.word || ' ' || w2.word from w w1 join w w2 on w2.i = w1.i + 1
    union all
    select w1.i, 3, w1.word || ' ' || w2.word || ' ' || w3.word from w w1 join w w2 on w2.i = w1.i + 1 join w w3 on w3.i = w1.i + 2
  ), hits as (
    select distinct on (c.id) c.id, g.i, g.n, c.difficulty
    from grams g join public.vocabulary_cards c on c.french_norm = g.g
    where c.owner_id is null and c.status = 'approved' and char_length(g.g) >= 3
      and c.part_of_speech not in ('pronoun', 'preposition', 'conjunction', 'interjection')
      and c.french_norm not in ('etre', 'avoir', 'faire', 'aller', 'oui', 'non', 'bonjour', 'merci', 'tres', 'bien', 'plus', 'tout')
      -- los verbos básicos sueltos del catálogo (prendre, venir, voir…) no son «vocabulario útil» de un audio
      and not (c.part_of_speech = 'verb' and g.n = 1 and not ('glossaire' = any (c.tags)))
    order by c.id, g.n desc, g.i
  ), ranked as (
    select h.*, row_number() over (order by h.n desc, h.difficulty desc, h.i) as r from hits h
  ), picked as (
    select r1.id, r1.i from ranked r1
    where not exists (select 1 from ranked r2 where r2.r < r1.r and r2.n > r1.n and r1.i between r2.i and r2.i + r2.n - 1)
    order by r1.r
    limit greatest(least(coalesce(p_limit, 6), 8), 1)
  )
  select id, i from picked order by i;
$$;
revoke all on function public._text_vocab(text, int) from public, anon, authenticated;

create or replace function public._vocab_items(p_user uuid, p_ids bigint[])
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
      'card_id', c.id, 'french', c.french,
      'meaning', public._tr(c.i18n, 'spanish', c.spanish, public._support_lang(p_user)),
      'example_fr', c.example_fr, 'audio_url', c.audio_word_url,
      'saved', exists (select 1 from public.favorites f where f.user_id = p_user and f.card_id = c.id),
      'in_review', public._card_in_review(p_user, c.id)) order by array_position(p_ids, c.id)), '[]'::json)
  from public.vocabulary_cards c where c.id = any (p_ids);
$$;
revoke all on function public._vocab_items(uuid, bigint[]) from public, anon, authenticated;

/** Vocabulario útil de un ejercicio (escucha, dictado, lectura). Lo escrito a mano en content.vocab va primero. */
create or replace function public.get_exercise_vocab(p_exercise_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); e public.exercises; v_ids bigint[];
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into e from public.exercises where id = p_exercise_id and status = 'approved';
  if e.id is null or e.type not in ('LISTEN_MULTIPLE_CHOICE', 'LISTEN_TRANSCRIBE', 'DICTATION', 'READING_COMPREHENSION') then
    return '[]'::json;
  end if;
  v_ids := array(
    select c.id from jsonb_array_elements_text(coalesce(e.content->'vocab', '[]'::jsonb)) with ordinality v(t, o)
    join public.vocabulary_cards c on c.french_norm = public._normalize_lemma(v.t) and c.owner_id is null and c.status = 'approved'
    order by v.o);
  if cardinality(v_ids) < 3 then
    v_ids := v_ids || array(select t.card_id from public._text_vocab(coalesce(e.content->>'tts_text', e.content->>'passage'), 6 - cardinality(v_ids)) t
                            where not (t.card_id = any (v_ids)));
  end if;
  return public._vocab_items(v_user, v_ids[1:6]);
end; $$;

/** Guardar en favoritos (idempotente). Una palabra se guarda con su tarjeta si existe en el catálogo. */
create or replace function public.add_favorite(p_kind text, p_text_fr text, p_detail text default null, p_card_id bigint default null,
                                               p_topic_id bigint default null, p_source text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id bigint; v_card bigint := p_card_id;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_kind not in ('word', 'phrase', 'rule', 'correction', 'example') then raise exception 'Tipo no válido'; end if;
  if v_card is not null and not exists (select 1 from public.vocabulary_cards where id = v_card and (owner_id is null or owner_id = v_user)) then
    v_card := null;
  end if;
  insert into public.favorites (user_id, kind, text_fr, detail, card_id, topic_id, source)
  values (v_user, p_kind, left(btrim(p_text_fr), 400), left(nullif(btrim(coalesce(p_detail, '')), ''), 600), v_card,
          case when exists (select 1 from public.grammar_topics where id = p_topic_id) then p_topic_id end, left(p_source, 40))
  on conflict (user_id, kind, text_fr) do update set detail = coalesce(excluded.detail, public.favorites.detail)
  returning id into v_id;
  return json_build_object('id', v_id);
end; $$;

create or replace function public.remove_favorite(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  delete from public.favorites where id = p_id and user_id = auth.uid();
end; $$;

/** Quitar de favoritos una palabra del catálogo (desde «Vocabulaire utile»). */
create or replace function public.remove_favorite_card(p_card_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  delete from public.favorites where card_id = p_card_id and user_id = auth.uid();
end; $$;

create or replace function public.get_favorites(p_kind text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', f.id, 'kind', f.kind, 'text_fr', f.text_fr, 'detail', f.detail, 'card_id', f.card_id, 'topic_id', f.topic_id,
      'source', f.source, 'created_at', f.created_at,
      'in_review', case when f.card_id is not null then public._card_in_review(v_user, f.card_id) else false end)
      order by f.created_at desc)
    from public.favorites f where f.user_id = v_user and (p_kind is null or f.kind = p_kind)), '[]'::json);
end; $$;

-- ------------------------------------------------------------------ 4. Mon carnet
create table if not exists public.notebook_entries (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  text_fr     text not null check (char_length(text_fr) between 1 and 500),
  translation text check (char_length(translation) <= 300),
  note        text check (char_length(note) <= 500),
  card_id     bigint references public.vocabulary_cards(id) on delete set null,   -- si se añadió al repaso
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists notebook_entries_user on public.notebook_entries (user_id, updated_at desc);
alter table public.notebook_entries enable row level security;
drop policy if exists "solo el dueño" on public.notebook_entries;
create policy "solo el dueño" on public.notebook_entries for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.notebook_entries from anon, authenticated;
grant select on public.notebook_entries to authenticated;
drop trigger if exists notebook_entries_rate on public.notebook_entries;
create trigger notebook_entries_rate before insert on public.notebook_entries for each row execute function public._row_rate_limit('200', 'user_id');

create or replace function public.save_notebook_entry(p_id bigint, p_text_fr text, p_translation text default null, p_note text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if char_length(btrim(coalesce(p_text_fr, ''))) = 0 then raise exception 'El texto está vacío'; end if;
  if p_id is null then
    insert into public.notebook_entries (user_id, text_fr, translation, note)
    values (v_user, left(btrim(p_text_fr), 500), left(nullif(btrim(coalesce(p_translation, '')), ''), 300), left(nullif(btrim(coalesce(p_note, '')), ''), 500))
    returning id into v_id;
  else
    update public.notebook_entries
    set text_fr = left(btrim(p_text_fr), 500), translation = left(nullif(btrim(coalesce(p_translation, '')), ''), 300),
        note = left(nullif(btrim(coalesce(p_note, '')), ''), 500), updated_at = now()
    where id = p_id and user_id = v_user returning id into v_id;
    if v_id is null then raise exception 'Entrada no encontrada'; end if;
  end if;
  return json_build_object('id', v_id);
end; $$;

create or replace function public.delete_notebook_entry(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  delete from public.notebook_entries where id = p_id and user_id = auth.uid();
end; $$;

create or replace function public.get_notebook()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object('id', n.id, 'text_fr', n.text_fr, 'translation', n.translation, 'note', n.note,
      'in_review', n.card_id is not null and public._card_in_review(v_user, n.card_id), 'created_at', n.created_at, 'updated_at', n.updated_at)
      order by n.updated_at desc)
    from public.notebook_entries n where n.user_id = v_user), '[]'::json);
end; $$;

/** Mon carnet → repaso: la frase (≤ 80 caracteres, con traducción) pasa a ser una tarjeta personal. */
create or replace function public.notebook_to_review(p_id bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); n public.notebook_entries; r json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into n from public.notebook_entries where id = p_id and user_id = v_user;
  if n.id is null then raise exception 'Entrada no encontrada'; end if;
  r := public.add_phrase_to_review(n.text_fr, n.translation);
  update public.notebook_entries set card_id = (r->>'card_id')::bigint where id = n.id;
  return r;
end; $$;

/** Vocabulario relevante de una frase del carnet (tarjetas del catálogo que aparecen en ella). */
create or replace function public.notebook_entry_vocab(p_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_text text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select text_fr into v_text from public.notebook_entries where id = p_id and user_id = v_user;
  if v_text is null then raise exception 'Entrada no encontrada'; end if;
  return public._vocab_items(v_user, array(select t.card_id from public._text_vocab(v_text, 6) t));
end; $$;

revoke all on function public.add_cards_to_review(bigint[]), public.add_phrase_to_review(text, text), public.get_exercise_vocab(bigint),
  public.add_favorite(text, text, text, bigint, bigint, text), public.remove_favorite(bigint), public.remove_favorite_card(bigint),
  public.get_favorites(text), public.save_notebook_entry(bigint, text, text, text), public.delete_notebook_entry(bigint),
  public.get_notebook(), public.notebook_to_review(bigint), public.notebook_entry_vocab(bigint) from public, anon;
grant execute on function public.add_cards_to_review(bigint[]), public.add_phrase_to_review(text, text), public.get_exercise_vocab(bigint),
  public.add_favorite(text, text, text, bigint, bigint, text), public.remove_favorite(bigint), public.remove_favorite_card(bigint),
  public.get_favorites(text), public.save_notebook_entry(bigint, text, text, text), public.delete_notebook_entry(bigint),
  public.get_notebook(), public.notebook_to_review(bigint), public.notebook_entry_vocab(bigint) to authenticated;

commit;
