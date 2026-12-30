-- =====================================================================
-- OuiOui · Iteración 10 · Shadowing
-- Escuchar una frase, cuenta atrás 3-2-1 y repetirla. Se graba con Parler y Whisper (Groq) transcribe; la
-- comparación es palabra a palabra con la frase original (sin IA): palabras reconocidas, omisiones y
-- sustituciones. NO es una medida fonética: la transcripción no permite saber cómo se pronunció cada sonido.
-- Por eso el shadowing alimenta Compréhension orale (memoria auditiva: lo que se retuvo) y Expression orale
-- (fluidez para reproducirlo), y NUNCA la competencia Prononciation.
-- Niveles: 1 frases cortas · 2 frases largas · 3 diálogos (se escucha la réplica anterior) · 4 una sola escucha.
-- Idempotente. No borra datos.
-- =====================================================================
begin;

alter table public.speaking_prompts drop constraint if exists speaking_prompts_kind_check;
alter table public.speaking_prompts add constraint speaking_prompts_kind_check check (kind in ('repeat', 'answer', 'situation', 'shadowing'));
alter table public.speaking_prompts drop constraint if exists speaking_prompts_check;
alter table public.speaking_prompts drop constraint if exists speaking_prompts_target_check;
alter table public.speaking_prompts add constraint speaking_prompts_target_check check (kind not in ('repeat', 'shadowing') or target_text is not null);
alter table public.speaking_prompts add column if not exists shadow_level smallint check (shadow_level between 1 and 4);
alter table public.speaking_prompts add column if not exists context_text text check (char_length(context_text) <= 300);  -- réplica previa (nivel 3)

-- ------------------------------------------------------------------ evidencias (igual que v7 + shadowing)
create or replace function public._evidence_from_speaking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ev        jsonb := new.evaluation;
  v_concept text;
  v_kind    text;
  v_struct  text[];
begin
  select concept, kind into v_concept, v_kind from public.speaking_prompts where id = new.prompt_id;
  if new.word_match is not null then
    if v_kind = 'shadowing' then
      -- Shadowing: memoria auditiva (escucha) y reproducción (expresión oral); nunca «pronunciación»
      insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, duration_ms, ref_table, ref_id)
      values (new.user_id, new.created_at, 'shadowing', 'listening', null, least(greatest(new.word_match, 0), 100) / 100.0, 1,
              round(coalesce(new.duration_s, 0) * 1000)::int, 'speaking_attempts', new.id::text),
             (new.user_id, new.created_at, 'shadowing', 'speaking', null, least(greatest(new.word_match, 0), 100) / 100.0, 0.5,
              round(coalesce(new.duration_s, 0) * 1000)::int, 'speaking_attempts', new.id::text || '#shadow')
      on conflict do nothing;
    else
      insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, duration_ms, ref_table, ref_id)
      values (new.user_id, new.created_at, 'pronunciation', 'pronunciation', null, least(greatest(new.word_match, 0), 100) / 100.0,
              round(coalesce(new.duration_s, 0) * 1000)::int, 'speaking_attempts', new.id::text)
      on conflict do nothing;
    end if;
  end if;
  -- Respuesta libre: estructuras de la transcripción (repetir una frase no es producción propia)
  if tg_op = 'INSERT' and v_kind not in ('repeat', 'shadowing') and coalesce(new.transcript, '') <> '' then
    v_struct := public._evidence_from_structures(new.user_id, new.created_at, 'speaking', new.transcript, 'speaking_attempts', new.id::text,
                  array(select e->>'concept' from jsonb_array_elements(coalesce(ev->'errors', '[]'::jsonb)) e where e->>'concept' is not null));
  end if;
  if ev is not null and jsonb_typeof(ev->'task_completion') = 'number' then
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, duration_ms, structures, ref_table, ref_id)
    values (new.user_id, new.created_at, 'speaking', 'speaking', v_concept,
            ((ev->>'task_completion')::numeric + coalesce((ev->>'grammar')::numeric, 0) + coalesce((ev->>'vocabulary')::numeric, 0)) / 300.0,
            2, round(coalesce(new.duration_s, 0) * 1000)::int, nullif(v_struct, '{}'), 'speaking_attempts', new.id::text)
    on conflict do nothing;
  end if;
  return new;
end; $$;
revoke all on function public._evidence_from_speaking() from public, anon, authenticated;

-- ------------------------------------------------------------------ RPC
/** Frases de shadowing por nivel (1–4), con el mejor resultado del alumno en cada una. */
create or replace function public.get_shadowing()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_lang := public._support_lang(v_user);
  return coalesce((select json_agg(json_build_object(
      'level', l.lv,
      'items', (select json_agg(json_build_object('id', p.id, 'slug', p.slug, 'cefr', p.level, 'target_text', p.target_text,
                  'context_text', p.context_text, 'instruction', public._tr(p.i18n, 'instruction_es', p.instruction_es, v_lang),
                  'best', (select max(a.word_match) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
                  order by p.level, p.id)
                from public.speaking_prompts p where p.kind = 'shadowing' and p.shadow_level = l.lv and public._has_lang(p.i18n, v_lang)))
      order by l.lv)
    from generate_series(1, 4) l(lv)), '[]'::json);
end; $$;

/**
 * Resultado de una repetición: comparación palabra a palabra entre la frase y la transcripción.
 * Reconocida = igual (o solo cambia un acento: la transcripción automática no distingue esos matices);
 * sustitución = otra palabra o una variante; omisión = falta; añadida = sobra. Sin puntuación fonética.
 */
create or replace function public.get_shadowing_feedback(p_attempt_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); a public.speaking_attempts; p public.speaking_prompts; d jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into a from public.speaking_attempts where id = p_attempt_id and user_id = v_user;
  if a.id is null then raise exception 'Grabación no encontrada'; end if;
  select * into p from public.speaking_prompts where id = a.prompt_id;
  if p.kind not in ('shadowing', 'repeat') then raise exception 'No es una repetición'; end if;
  d := public._dictation_diff(p.target_text, coalesce(a.transcript, ''));
  return json_build_object(
    'target', p.target_text, 'transcript', a.transcript,
    'total', (d->>'total_words')::int,
    'recognized', (d->>'correct_words')::int + (d->>'accent')::int,
    'omissions', (d->>'missing')::int,
    'substitutions', (d->>'wrong')::int + (d->>'spelling')::int,
    'extra', (d->>'extra')::int,
    'tokens', (select json_agg(json_build_object(
                 'op', case t->>'op' when 'ok' then 'ok' when 'accent' then 'ok' when 'missing' then 'omission'
                                     when 'extra' then 'extra' else 'substitution' end,
                 'expected', t->>'expected', 'given', t->>'given')) from jsonb_array_elements(d->'tokens') t),
    'pronunciation', null);
end; $$;

revoke all on function public.get_shadowing(), public.get_shadowing_feedback(uuid) from public, anon;
grant execute on function public.get_shadowing(), public.get_shadowing_feedback(uuid) to authenticated;

commit;
