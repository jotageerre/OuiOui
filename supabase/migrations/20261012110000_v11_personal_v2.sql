-- =====================================================================
-- OuiOui · Iteración 11 · Favoris V2 y Mon carnet V2
-- Favoris V2
--   · Deduplicación normalizada: mayúsculas, espacios, apóstrofos y puntuación final no crean duplicados; «frase» y
--     «ejemplo» son el mismo grupo (una frase guardada dos veces desde sitios distintos queda una sola vez).
--   · Búsqueda y filtros (tipo, origen) en el servidor; referencia al origen (ref_id).
--   · Favorito → repaso SOLO con una acción explícita (favorite_to_review); nunca se convierte solo. La tarjeta queda
--     enlazada al favorito (antes una frase añadida al repaso no se veía como tal al recargar).
-- Mon carnet V2
--   · Corrección directa con el MOTOR DE ÉCRIRE (misma IA, instrucciones y validación: evaluate-writing en modo
--     carnet) sobre notebook_corrections: Original / Suggestion / Explication.
--   · Accepter (la frase pasa a la sugerencia), Garder l'original, Ajouter l'erreur au repaso. Se guardan la versión
--     original y la aceptada con su fecha.
--   · Corregir una nota NO es evidencia de dominio: ni la corrección ni «Accepter» generan evidencias positivas (copiar
--     una sugerencia no demuestra nada). Solo «Ajouter l'erreur au repaso» registra los errores (fallos reales del
--     alumno) en la capa común de errores y evidencias, y «Practicar esta corrección» abre «Corregir mis errores».
--   · No pasa por writing_submissions: no cuenta como texto de Écrire (ni tareas, ni plan, ni estadísticas).
-- No toca ninguna RPC central. Idempotente. No borra datos.
-- @expect-change: add_favorite
-- @expect-change: get_favorites
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 1. favoritos: normalización y deduplicación
/** Texto normalizado para deduplicar: minúsculas, apóstrofos rectos, espacios simples, sin puntuación final. */
create or replace function public._fav_norm(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(lower(translate(btrim(coalesce(p, '')), '’‘´`', '''''''''')), '\s+', ' ', 'g'),
                        '[\s.!?…;:,«»"]+$', '');
$$;
revoke all on function public._fav_norm(text) from public, anon, authenticated;

alter table public.favorites add column if not exists text_norm text generated always as (public._fav_norm(text_fr)) stored;
alter table public.favorites add column if not exists kind_group text
  generated always as (case when kind in ('phrase', 'example') then 'phrase' else kind end) stored;
alter table public.favorites add column if not exists ref_id text check (char_length(ref_id) <= 80);
alter table public.favorites drop constraint if exists favorites_user_id_kind_text_fr_key;
create unique index if not exists favorites_dedupe on public.favorites (user_id, kind_group, text_norm);

drop function if exists public.add_favorite(text, text, text, bigint, bigint, text);
/** Guarda un favorito (⭐). Si ya existe (mismo texto normalizado y grupo) NO se duplica: se completa su detalle. */
create or replace function public.add_favorite(p_kind text, p_text_fr text, p_detail text default null, p_card_id bigint default null,
                                               p_topic_id bigint default null, p_source text default null, p_ref_id text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id bigint; v_card bigint := p_card_id; v_dup boolean;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_kind not in ('word', 'phrase', 'rule', 'correction', 'example') then raise exception 'Tipo no válido'; end if;
  if char_length(btrim(coalesce(p_text_fr, ''))) = 0 then raise exception 'Texto vacío'; end if;
  if v_card is not null and not exists (select 1 from public.vocabulary_cards where id = v_card and (owner_id is null or owner_id = v_user)) then
    v_card := null;
  end if;
  insert into public.favorites (user_id, kind, text_fr, detail, card_id, topic_id, source, ref_id)
  values (v_user, p_kind, left(btrim(p_text_fr), 400), left(nullif(btrim(coalesce(p_detail, '')), ''), 600), v_card,
          case when exists (select 1 from public.grammar_topics where id = p_topic_id) then p_topic_id end, left(p_source, 40), left(p_ref_id, 80))
  on conflict (user_id, kind_group, text_norm) do update
    set detail = coalesce(public.favorites.detail, excluded.detail),
        card_id = coalesce(public.favorites.card_id, excluded.card_id),
        topic_id = coalesce(public.favorites.topic_id, excluded.topic_id)
  returning id, (xmax <> 0) into v_id, v_dup;
  return json_build_object('id', v_id, 'duplicate', v_dup);
end; $$;

drop function if exists public.get_favorites(text);
/** Favoritos con filtros (tipo, origen) y búsqueda sin acentos ni mayúsculas en el texto y el detalle. */
create or replace function public.get_favorites(p_kind text default null, p_query text default null, p_source text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', f.id, 'kind', f.kind, 'text_fr', f.text_fr, 'detail', f.detail, 'card_id', f.card_id, 'topic_id', f.topic_id,
      'source', f.source, 'ref_id', f.ref_id, 'created_at', f.created_at,
      'in_review', case when f.card_id is not null then public._card_in_review(v_user, f.card_id) else false end,
      -- se puede añadir al repaso: palabra del catálogo, o frase corta (la traducción se pide si falta)
      'reviewable', f.kind <> 'rule' and (f.card_id is not null or char_length(f.text_fr) <= 80))
      order by f.created_at desc)
    from public.favorites f
    where f.user_id = v_user
      and (p_kind is null or f.kind = p_kind or (p_kind in ('phrase', 'example') and f.kind_group = 'phrase'))
      and (p_source is null or f.source = p_source)
      and (v_q is null or extensions.unaccent(lower(f.text_fr || ' ' || coalesce(f.detail, ''))) like '%' || extensions.unaccent(lower(v_q)) || '%')),
    '[]'::json);
end; $$;

/** Añade o corrige el detalle (traducción) de un favorito. */
create or replace function public.update_favorite(p_id bigint, p_detail text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  update public.favorites set detail = left(nullif(btrim(coalesce(p_detail, '')), ''), 600)
  where id = p_id and user_id = v_user returning id into v_id;
  if v_id is null then raise exception 'Favorito no encontrado'; end if;
  return json_build_object('id', v_id);
end; $$;

/**
 * Favorito → repaso FSRS, solo cuando el alumno lo pide. Palabra del catálogo → su tarjeta; frase / ejemplo /
 * corrección → tarjeta personal con traducción (la de una corrección hay que darla: su detalle es la forma errónea).
 */
create or replace function public.favorite_to_review(p_id bigint, p_translation text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); f public.favorites; v_tr text; r json; v_card bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into f from public.favorites where id = p_id and user_id = v_user for update;
  if f.id is null then raise exception 'Favorito no encontrado'; end if;
  if f.kind = 'rule' then raise exception 'NOT_REVIEWABLE'; end if;
  if f.card_id is not null then
    perform public.add_cards_to_review(array[f.card_id]);
    v_card := f.card_id;
  else
    v_tr := case when f.kind = 'correction' then nullif(btrim(coalesce(p_translation, '')), '')
                 else coalesce(nullif(btrim(coalesce(p_translation, '')), ''), f.detail) end;
    if v_tr is null then raise exception 'TRANSLATION_REQUIRED'; end if;
    r := public.add_phrase_to_review(f.text_fr, v_tr);
    v_card := (r->>'card_id')::bigint;
    update public.favorites set card_id = v_card,
      detail = case when f.kind <> 'correction' and f.detail is null then v_tr else f.detail end
    where id = f.id;
  end if;
  return json_build_object('card_id', v_card, 'in_review', public._card_in_review(v_user, v_card));
end; $$;

revoke all on function public.add_favorite(text, text, text, bigint, bigint, text, text), public.get_favorites(text, text, text),
  public.update_favorite(bigint, text), public.favorite_to_review(bigint, text) from public, anon;
grant execute on function public.add_favorite(text, text, text, bigint, bigint, text, text), public.get_favorites(text, text, text),
  public.update_favorite(bigint, text), public.favorite_to_review(bigint, text) to authenticated;

-- ------------------------------------------------------------------ 2. carnet: correcciones
create table if not exists public.notebook_corrections (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  entry_id      bigint not null references public.notebook_entries(id) on delete cascade,
  original_text text not null check (char_length(original_text) between 1 and 500),
  status        text not null default 'pending' check (status in ('pending', 'evaluated', 'failed')),
  suggestion    text check (char_length(suggestion) <= 2000),
  -- errores de la corrección de Écrire: [{original, correction, explanation_es, concept, error_type}]
  errors        jsonb not null default '[]'::jsonb check (jsonb_typeof(errors) = 'array'),
  feedback      text check (char_length(feedback) <= 600),
  model         text,
  decision      text check (decision in ('accepted', 'kept')),
  decided_at    timestamptz,
  errors_added  int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists notebook_corrections_entry on public.notebook_corrections (entry_id, created_at desc);
alter table public.notebook_corrections enable row level security;
drop policy if exists "solo el dueño" on public.notebook_corrections;
create policy "solo el dueño" on public.notebook_corrections for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.notebook_corrections from anon, authenticated;
grant select on public.notebook_corrections to authenticated;
drop trigger if exists notebook_corrections_rate on public.notebook_corrections;
create trigger notebook_corrections_rate before insert on public.notebook_corrections
  for each row execute function public._row_rate_limit('30', 'user_id', 'created_at');

create or replace function public._notebook_correction_json(c public.notebook_corrections)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', c.id, 'entry_id', c.entry_id, 'status', c.status, 'original', c.original_text,
    'suggestion', c.suggestion, 'errors', c.errors, 'feedback', c.feedback, 'decision', c.decision, 'decided_at', c.decided_at,
    'errors_added', c.errors_added, 'created_at', c.created_at,
    -- sin cambios = la IA no encontró nada que corregir
    'unchanged', c.status = 'evaluated' and public._fav_norm(c.suggestion) = public._fav_norm(c.original_text));
$$;
revoke all on function public._notebook_correction_json(public.notebook_corrections) from public, anon, authenticated;

/**
 * Pide la corrección de una nota. Si ya hay una para el MISMO texto sin decidir, se devuelve esa (no se gasta otra
 * corrección). La corrección la hace evaluate-writing con { notebook_correction_id }.
 */
create or replace function public.request_notebook_correction(p_entry_id bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); n public.notebook_entries; c public.notebook_corrections;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into n from public.notebook_entries where id = p_entry_id and user_id = v_user;
  if n.id is null then raise exception 'Entrada no encontrada'; end if;
  select * into c from public.notebook_corrections
  where entry_id = n.id and user_id = v_user and decision is null and status <> 'failed' and original_text = n.text_fr
  order by created_at desc limit 1;
  if c.id is null then
    insert into public.notebook_corrections (user_id, entry_id, original_text) values (v_user, n.id, n.text_fr) returning * into c;
  end if;
  return public._notebook_correction_json(c);
end; $$;

create or replace function public.get_notebook_correction(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare c public.notebook_corrections;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into c from public.notebook_corrections where id = p_id and user_id = auth.uid();
  if c.id is null then raise exception 'Corrección no encontrada'; end if;
  return public._notebook_correction_json(c);
end; $$;

/**
 * Accepter: la nota pasa a la sugerencia (el original queda en la corrección, con fecha). Garder l'original: se anota
 * la decisión. Ninguna de las dos genera evidencias de dominio.
 */
create or replace function public.decide_notebook_correction(p_id uuid, p_decision text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); c public.notebook_corrections;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_decision not in ('accepted', 'kept') then raise exception 'Decisión no válida'; end if;
  select * into c from public.notebook_corrections where id = p_id and user_id = v_user for update;
  if c.id is null then raise exception 'Corrección no encontrada'; end if;
  if c.status <> 'evaluated' then raise exception 'CORRECTION_NOT_READY'; end if;
  if c.decision is not null then raise exception 'CORRECTION_DECIDED'; end if;
  if p_decision = 'accepted' and coalesce(btrim(c.suggestion), '') <> '' then
    update public.notebook_entries set text_fr = left(btrim(c.suggestion), 500), updated_at = now()
    where id = c.entry_id and user_id = v_user;
  end if;
  update public.notebook_corrections set decision = p_decision, decided_at = now() where id = c.id returning * into c;
  return public._notebook_correction_json(c);
end; $$;

/**
 * «Ajouter l'erreur au repaso»: los errores de la corrección (fallos reales del alumno) entran en la capa común:
 * errores (user_errors / dominio) y una evidencia de fallo por concepto, que _concept_state convierte en error activo
 * y el repaso propone practicar. Idempotente (la segunda vez no añade nada).
 */
create or replace function public.notebook_correction_to_review(p_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); c public.notebook_corrections; e jsonb; i int := 0; v_added int := 0;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into c from public.notebook_corrections where id = p_id and user_id = v_user for update;
  if c.id is null then raise exception 'Corrección no encontrada'; end if;
  if c.status <> 'evaluated' then raise exception 'CORRECTION_NOT_READY'; end if;
  if c.errors_added > 0 then return json_build_object('added', 0, 'already', true); end if;
  for e in select * from jsonb_array_elements(c.errors) loop
    i := i + 1;
    exit when i > 10;
    continue when not exists (select 1 from public.learning_concepts where key = e->>'concept');
    perform public._record_learning(v_user, e->>'concept', false, 'writing', coalesce(e->>'error_type', 'other'),
      jsonb_build_object('wrong', e->>'original', 'right', e->>'correction', 'note', e->>'explanation_es'));
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, ref_table, ref_id)
    values (v_user, now(), 'writing', 'writing', e->>'concept', 0, 1, 'notebook_corrections', c.id::text || '#' || i)
    on conflict do nothing;
    v_added := v_added + 1;
  end loop;
  update public.notebook_corrections set errors_added = greatest(v_added, 1) where id = c.id;
  return json_build_object('added', v_added, 'already', false);
end; $$;

/** Mon carnet con el historial de correcciones de cada nota (versión original y aceptada, con fecha). */
create or replace function public.get_notebook()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', n.id, 'text_fr', n.text_fr, 'translation', n.translation, 'note', n.note,
      'in_review', n.card_id is not null and public._card_in_review(v_user, n.card_id),
      'created_at', n.created_at, 'updated_at', n.updated_at,
      'history', coalesce((select json_agg(json_build_object('id', c.id, 'original', c.original_text, 'suggestion', c.suggestion,
                                                             'decision', c.decision, 'decided_at', c.decided_at) order by c.decided_at desc)
                           from public.notebook_corrections c where c.entry_id = n.id and c.decision is not null), '[]'::json),
      'pending_correction', (select c.id from public.notebook_corrections c
                             where c.entry_id = n.id and c.decision is null and c.status = 'evaluated' and c.original_text = n.text_fr
                             order by c.created_at desc limit 1))
      order by n.updated_at desc)
    from public.notebook_entries n where n.user_id = v_user), '[]'::json);
end; $$;

revoke all on function public.request_notebook_correction(bigint), public.get_notebook_correction(uuid),
  public.decide_notebook_correction(uuid, text), public.notebook_correction_to_review(uuid) from public, anon;
grant execute on function public.request_notebook_correction(bigint), public.get_notebook_correction(uuid),
  public.decide_notebook_correction(uuid, text), public.notebook_correction_to_review(uuid) to authenticated;

-- ------------------------------------------------------------------ 3. «Practicar esta corrección» (fuente carnet)
create or replace function public._corrective_concepts(p_user uuid, p_source text, p_ref uuid)
returns table (concept text, n int)
language sql stable security definer set search_path = '' as $$
  with raw as (
    select x->>'concept' as concept from public.writing_evaluations we, jsonb_array_elements(coalesce(we.result->'errors', '[]'::jsonb)) x
    where p_source = 'writing' and we.submission_id = p_ref and we.user_id = p_user
    union all
    select x->>'concept' from public.speaking_attempts sa, jsonb_array_elements(coalesce(sa.evaluation->'errors', '[]'::jsonb)) x
    where p_source = 'speaking' and sa.id = p_ref and sa.user_id = p_user
    union all
    -- Mon carnet: los errores de su corrección
    select x->>'concept' from public.notebook_corrections nc, jsonb_array_elements(nc.errors) x
    where p_source = 'carnet' and nc.id = p_ref and nc.user_id = p_user
    union all
    select le.concept from public.learning_evidence le
    where le.user_id = p_user and le.outcome < 0.5 and le.concept is not null
      and le.ref_table = case p_source when 'writing' then 'writing_evaluations' when 'carnet' then 'notebook_corrections' else 'speaking_attempts' end
      and split_part(le.ref_id, '#', 1) = p_ref::text
      and p_source <> 'carnet'   -- las del carnet ya están arriba (son las mismas)
  )
  select r.concept, count(*)::int from raw r join public.learning_concepts c on c.key = r.concept
  where r.concept <> 'expression_orale'
  group by r.concept;
$$;
revoke all on function public._corrective_concepts(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.get_corrective_preview(p_source text, p_ref text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_ref uuid := public._uuid_or_null(p_ref); v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_source not in ('writing', 'speaking', 'carnet') or v_ref is null then raise exception 'Referencia no válida'; end if;
  v_lang := public._support_lang(v_user);
  return (
    with cc as (select * from public._corrective_concepts(v_user, p_source, v_ref)),
    pc as (select * from public._practice_counts(v_user))
    select json_build_object(
      'concepts', coalesce(json_agg(json_build_object('concept', cc.concept, 'label', public._tr(c.i18n, 'label', c.label, v_lang),
                    'errors', cc.n, 'practicable', coalesce(pc.n, 0) >= 1) order by cc.n desc), '[]'::json),
      'available', coalesce(sum(least(coalesce(pc.n, 0), 2)), 0) >= 2)
    from cc join public.learning_concepts c on c.key = cc.concept left join pc on pc.concept = cc.concept);
end; $$;

/** Igual que en 20261010100000_learning_loop_v9.sql y además la fuente 'carnet'. */
create or replace function public.start_corrective_session(p_source text, p_ref text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_ref     uuid := public._uuid_or_null(p_ref);
  v_ids     bigint[] := '{}';
  v_session uuid;
  r         record;
  v_per     int;
  v_cands   bigint[];
  x         bigint;
  v_taken   int;
  v         public.user_game_state;
  v_nc      int;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_source not in ('writing', 'speaking', 'carnet') or v_ref is null then raise exception 'Referencia no válida'; end if;
  perform public._settle_game(v_user);
  select count(*) into v_nc from public._corrective_concepts(v_user, p_source, v_ref) cc
  join public._practice_counts(v_user) pc on pc.concept = cc.concept;
  v_per := case when v_nc <= 2 then 2 else 1 end;
  for r in select cc.concept from public._corrective_concepts(v_user, p_source, v_ref) cc
           join public._practice_counts(v_user) pc on pc.concept = cc.concept
           order by cc.n desc, cc.concept limit 4 loop
    v_cands := public._review_candidates(v_user, 'concept', r.concept, 4);
    v_taken := 0;
    foreach x in array coalesce(v_cands, '{}') loop
      exit when v_taken >= v_per or cardinality(v_ids) >= 5;
      if not (x = any (v_ids)) then v_ids := v_ids || x; v_taken := v_taken + 1; end if;
    end loop;
  end loop;
  if cardinality(v_ids) < 2 then raise exception 'NO_CORRECTIVE'; end if;

  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive, focus)
  values (v_user, v_ids, 1, 'review', false, 'corrective:' || p_source || ':' || v_ref)
  returning id into v_session;
  v := public._game_state(v_user);
  return json_build_object(
    'session_id', v_session, 'xp_per_correct', 1, 'kind', 'review', 'competitive', false, 'resumed', false,
    'hearts', v.hearts, 'hearts_max', public._cfg_int('hearts_max', 5),
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;

commit;
