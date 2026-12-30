-- =====================================================================
-- OuiOui v8 · Práctica estricta por concepto, modelo de dominio (errores activos ≠ historial),
-- analíticas semana / mes / todo, tareas del día con estado «hecho» y objetivos de palabras.
--
-- Fuente única: learning_evidence (no se crea ninguna tabla nueva de analíticas ni de errores).
--   · _concept_state()  un solo cálculo de dominio por concepto: lo usan el Carnet, el repaso, el Inicio y el informe
--   · user_errors sigue siendo el detalle de errores (tipo, ejemplo); el historial nunca se borra
-- Idempotente; no borra datos. Las evidencias que añade (errores de la IA) son nuevas filas, no cambios.
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 1. Práctica por tema: sin mezclar temas
-- Causa del bug («Práctica · Subjuntivo» con passé composé y al revés): en una práctica de TEMA,
-- _select_exercises añadía un 20 % de «conceptos débiles» del alumno (cualquier tema con errores) y
-- rellenaba los huecos con ejercicios de otros cubos. Ahora un tema solo recibe ejercicios de ese tema;
-- la mezcla adaptativa (débiles + repaso espaciado) queda solo para las sesiones de la ruta.
create or replace function public._select_exercises(p_user uuid, p_node bigint, p_topic bigint, p_size integer, p_exclude bigint[] default '{}'::bigint[])
returns bigint[] language plpgsql stable security definer set search_path = '' as $$
declare
  v_lang     text := public._support_lang(p_user);
  v_node     public.lesson_nodes;
  v_level    text;
  v_rank     int[];          -- posición del nodo en la ruta (sección, unidad, nodo)
  v_primary  text[] := '{}'; -- conceptos del nodo / tema
  v_size     int := least(greatest(coalesce(p_size, 8), 5), 12);
  v_n1       int;
  v_n2       int;
  v_cap      int;
  v_ids      bigint[];
  v_review   boolean := false;
  v_first    boolean := false; -- primera vez en el nodo: sus propios ejercicios mandan
  v_strict   boolean := p_topic is not null;   -- práctica de un tema: solo ese tema
begin
  v_n1 := case when v_strict then v_size else ceil(v_size * 0.7) end;
  v_n2 := case when v_strict then 0 else round(v_size * 0.2) end;
  v_cap := ceil(v_size * 0.5);

  if p_node is not null then
    select * into v_node from public.lesson_nodes where id = p_node;
    select s.level, array[s.position, u.position, v_node.position] into v_level, v_rank
    from public.course_units u join public.course_sections s on s.id = u.section_id where u.id = v_node.unit_id;
    v_review := v_node.kind in ('review', 'exam', 'challenge');
    v_first := not exists (select 1 from public.user_node_progress
                           where user_id = p_user and node_id = p_node and status in ('completed', 'perfect'));
    v_primary := case when v_review then
        (select coalesce(array_agg(distinct c), '{}') from public.lesson_nodes n2, unnest(n2.concepts) c
         where n2.unit_id = v_node.unit_id and n2.position < v_node.position)
      else v_node.concepts end;
  else
    select t.level, coalesce((select array_agg(c.key) from public.learning_concepts c where c.topic_slug = t.slug), '{}')
    into v_level, v_primary from public.grammar_topics t where t.id = p_topic;
  end if;

  with stats as (
    select exercise_id, times_seen, last_seen_at, last_correct from public.user_exercise_stats where user_id = p_user
  ), sig_recent as (
    select signature from public.user_exercise_stats
    where user_id = p_user and last_seen_at > now() - interval '20 hours' and signature is not null
  ), path as (
    select e.id, array[s.position, u.position, n.position] as rnk, n.id as node_id
    from public.exercises e join public.lesson_nodes n on n.id = e.node_id
    join public.course_units u on u.id = n.unit_id join public.course_sections s on s.id = u.section_id
    where s.level = v_level
  ), pool as (
    -- 1 · conceptos del nodo/tema
    --     tema: ejercicios del tema + banco de sus conceptos (mismo nivel); nunca de otros temas
    select e.id, 1 as bucket from public.exercises e
    where (p_node is not null and not v_review and e.node_id = p_node)
       or (p_node is not null and v_review and e.node_id in (select id from public.lesson_nodes where unit_id = v_node.unit_id and position < v_node.position))
       or (p_topic is not null and e.grammar_topic_id = p_topic)
       or (e.level = v_level and e.concept = any (v_primary)
           and exists (select 1 from public.learning_concepts lc where lc.key = e.concept and lc.category = 'grammar')
           and (p_topic is null or e.node_id is null or e.grammar_topic_id = p_topic)
           and (e.node_id is null or p_topic is not null or (select p.rnk from path p where p.id = e.id) <= v_rank))
    union all
    -- 2 · conceptos débiles del alumno: SOLO en sesiones de la ruta
    select e.id, 2 from public.exercises e
    where not v_strict
      and e.concept in (select ue.concept from public.user_errors ue
                        left join public.user_skill_mastery m on m.user_id = ue.user_id and m.concept = ue.concept
                        where ue.user_id = p_user and ue.last_seen_at > now() - interval '30 days' and coalesce(m.mastery, 0) < 75)
      and not (e.concept = any (v_primary))
      and (e.node_id is null or exists (select 1 from public.user_node_progress up where up.user_id = p_user and up.node_id = e.node_id))
    union all
    -- 3 · repaso espaciado de nodos ya completados del nivel: SOLO en sesiones de la ruta
    select e.id, 3 from public.exercises e
    join public.user_node_progress up on up.node_id = e.node_id and up.user_id = p_user and up.status in ('completed', 'perfect')
    where p_node is not null and e.level = v_level and e.node_id <> p_node
  ), cand as (
    select distinct on (e.id) e.id, e.type, coalesce(e.template_signature, e.id::text) as sig, pool.bucket,
      case
        when s.exercise_id is null then 0
        when s.last_correct = false and s.last_seen_at > now() - interval '14 days' then 1
        when s.times_seen <= 2 then 2
        when s.last_seen_at < now() - interval '7 days' then 3
        else 4 end
      + case when s.last_seen_at > now() - interval '20 hours' then 10 else 0 end
      + case when s.exercise_id is null and e.template_signature in (select signature from sig_recent) then 5 else 0 end
      + case when e.id = any (p_exclude) then 6 else 0 end
      + abs(e.difficulty - (1 + coalesce(m.mastery, 40) / 25.0)) * 0.4
      + case when e.status = 'generated' then 0.3 else 0 end
      + case when p_node is not null and e.node_id = p_node then case when v_first then -3 else -0.6 end else 0 end
      + random() * 0.9 as score
    from pool join public.exercises e on e.id = pool.id
    left join stats s on s.exercise_id = e.id
    left join public.user_skill_mastery m on m.user_id = p_user and m.concept = e.concept
    where e.status in ('approved', 'generated')
      and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION')
      and public._has_lang(e.i18n, v_lang)
      and e.context is null
    order by e.id, pool.bucket
  ), uniq as (
    select *, row_number() over (partition by sig order by bucket, score) as rk from cand
  ), ranked as (
    select *, row_number() over (partition by bucket order by score) as brank,
              row_number() over (partition by type order by score) as trank
    from uniq where rk = 1
  ), chosen as (
    select id, type from (
      select id, type, row_number() over (order by
        case when trank <= v_cap and ((bucket = 1 and brank <= v_n1) or (bucket = 2 and brank <= v_n2)
                                      or (bucket = 3 and brank <= v_size - v_n1 - v_n2)) then 0
             when trank <= v_cap then 1 else 2 end,
        score) as pos
      from ranked
      where not v_strict or bucket = 1) x   -- tema: nunca se rellena con ejercicios de otros temas
    where pos <= v_size
  )
  select array_agg(id order by tpos, rnd) into v_ids
  from (select id, row_number() over (partition by type order by random()) as tpos, random() as rnd from chosen) y;

  return v_ids;
end; $$;
revoke all on function public._select_exercises(uuid, bigint, bigint, integer, bigint[]) from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. Práctica de un concepto (Carnet, repaso): estricta
/**
 * Ejercicios que el alumno puede practicar por concepto (una sola consulta; la usan «Practicar», el repaso y los
 * contadores «¿hay ejercicios suficientes?»). Vale: nodos que ha empezado, nodos de niveles inferiores al suyo,
 * banco de su nivel o anteriores y, en conceptos que ya ha fallado, el banco de cualquier nivel.
 * Nunca nodos sin empezar de su nivel (no se adelanta la ruta).
 */
create or replace function public._practice_pool(p_user uuid)
returns table (id bigint, type text, difficulty int, concept text)
language sql stable security definer set search_path = '' as $$
  with lvl as (select coalesce(current_level, 'A2') as level from public.profiles where id = p_user),
  failed as (select distinct le.concept from public.learning_evidence le where le.user_id = p_user and le.outcome < 0.5 and le.concept is not null),
  started as (select up.node_id from public.user_node_progress up where up.user_id = p_user),
  ex as (
    select a.id, a.type, a.difficulty::int as difficulty, a.node_id, a.level, coalesce(a.concept, public._exercise_concept(a)) as concept
    from public.exercises a
    where a.status in ('approved', 'generated') and a.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
      and a.context is null and public._has_lang(a.i18n, public._support_lang(p_user))
  )
  select ex.id, ex.type, ex.difficulty, ex.concept from ex
  where ex.node_id in (select node_id from started)
     or (ex.node_id is not null and ex.level < (select level from lvl))
     or (ex.node_id is null and (ex.level <= (select level from lvl) or ex.concept in (select concept from failed)));
$$;
revoke all on function public._practice_pool(uuid) from public, anon, authenticated;

/** Cuántos ejercicios hay para practicar cada concepto (para no ofrecer «Practicar» vacío). */
create or replace function public._practice_counts(p_user uuid)
returns table (concept text, n int)
language sql stable security definer set search_path = '' as $$
  select p.concept, count(*)::int from public._practice_pool(p_user) p where p.concept is not null group by p.concept;
$$;
revoke all on function public._practice_counts(uuid) from public, anon, authenticated;

/**
 * Candidatos para «Practicar» un concepto, un repaso de escucha o de una competencia.
 * Concepto: SOLO ejercicios cuyo concepto es exactamente ese (nunca «misma competencia»), del pool anterior. Orden:
 *   1. los que el alumno falló (y los de los tipos que más falla en ese concepto)
 *   2. no vistos · 3. poco vistos · 4. antiguos; fuera de la ventana de 20 h salvo que no haya más
 *   + dificultad cerca de su nivel en el concepto y formatos variados (máx. 2 del mismo tipo primero)
 */
create or replace function public._review_candidates(p_user uuid, p_kind text, p_key text, p_size int)
returns bigint[] language plpgsql stable security definer set search_path = '' as $$
declare v_ids bigint[];
begin
  if p_kind = 'concept' then
    with failed_types as (
      select e.type, count(*) as n from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
      where a.user_id = p_user and not a.is_correct and coalesce(e.concept, public._exercise_concept(e)) = p_key
      group by e.type
    ),
    m as (select coalesce((select mastery from public.user_skill_mastery where user_id = p_user and concept = p_key), 40) as mastery),
    cand as (
      select p.id, p.type,
        (case when s.last_correct = false then 0 when s.exercise_id is null then 1 when s.times_seen <= 2 then 2 else 3 end)
        + case when s.last_seen_at > now() - interval '20 hours' then 10 else 0 end
        - case when ft.n is not null then least(ft.n, 3) * 0.3 else 0 end
        + abs(p.difficulty - (1 + (select mastery from m) / 25.0)) * 0.3
        + random() * 0.5 as score
      from public._practice_pool(p_user) p
      left join public.user_exercise_stats s on s.user_id = p_user and s.exercise_id = p.id
      left join failed_types ft on ft.type = p.type
      where p.concept = p_key
    ),
    typed as (select *, row_number() over (partition by type order by score) as trank from cand)
    select array_agg(id) into v_ids from (
      select id from typed order by case when trank <= 2 then 0 else 1 end, score
      limit least(greatest(p_size, 3), 8)) x;
    return v_ids;
  end if;

  -- Escucha / competencia (como en v6)
  with lvl as (select coalesce(current_level, 'A2') as level from public.profiles where id = p_user)
  select array_agg(id) into v_ids from (
    select a.id from public.exercises a
    left join public.user_exercise_stats s on s.user_id = p_user and s.exercise_id = a.id
    where a.status in ('approved', 'generated') and a.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
      and a.context is null and public._has_lang(a.i18n, public._support_lang(p_user))
      and (exists (select 1 from public.user_node_progress up where up.user_id = p_user and up.node_id = a.node_id)
           or (a.node_id is null and a.level <= (select level from lvl)))
      and case p_kind
            when 'listening' then a.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION')
            when 'skill' then public._exercise_skill(a) = p_key
            else false end
    order by case when s.last_seen_at > now() - interval '20 hours' then 1 else 0 end,
             case when s.exercise_id is null then 0 when s.last_correct = false then 1 when s.times_seen <= 2 then 2 else 3 end,
             random()
    limit least(greatest(p_size, 3), 8)) x;
  return v_ids;
end; $$;
revoke all on function public._review_candidates(uuid, text, text, int) from public, anon, authenticated;

-- ------------------------------------------------------------------ 3. Errores detectados por la IA → evidencias
-- Hasta v7 los errores de Écrire, Parler y Conversation solo iban a user_errors (contador agregado, sin fechas por
-- evento), así que no podían aparecer en «esta semana / este mes». Ahora cada concepto fallado en una corrección
-- deja una evidencia (resultado 0) con su fecha; se completa con el historial. Sin duplicar los errores de
-- estructura ya registrados en esa misma corrección.
create or replace function public._ai_error_evidence(p_user uuid, p_at timestamptz, p_source text, p_errors jsonb,
                                                     p_ref_table text, p_ref_id text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_concept text; v_n int := 0;
begin
  for v_concept in
    select distinct x->>'concept' from jsonb_array_elements(coalesce(p_errors, '[]'::jsonb)) x
    where jsonb_typeof(x) = 'object' and x->>'concept' in (select key from public.learning_concepts)
  loop
    if exists (select 1 from public.learning_evidence le where le.ref_table = p_ref_table and split_part(le.ref_id, '#', 1) = p_ref_id
               and le.concept = v_concept and le.outcome < 0.5) then continue; end if;
    insert into public.learning_evidence (user_id, occurred_at, source, skill, concept, outcome, weight, ref_table, ref_id)
    values (p_user, p_at, p_source, 'grammar', v_concept, 0, 1, p_ref_table, p_ref_id || '#ai:' || v_concept)
    on conflict do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end; $$;
revoke all on function public._ai_error_evidence(uuid, timestamptz, text, jsonb, text, text) from public, anon, authenticated;

create or replace function public._evidence_ai_writing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public._ai_error_evidence(new.user_id, new.created_at, 'writing', new.result->'errors', 'writing_evaluations', new.submission_id::text);
  return new;
end; $$;
create or replace function public._evidence_ai_speaking()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public._ai_error_evidence(new.user_id, new.created_at, 'speaking', new.evaluation->'errors', 'speaking_attempts', new.id::text);
  return new;
end; $$;
create or replace function public._evidence_ai_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.summary is null or old.summary is not null then return new; end if;
  perform public._ai_error_evidence(new.user_id, coalesce(new.finished_at, now()), 'conversation', new.summary->'to_improve', 'conversations', new.id::text);
  return new;
end; $$;
revoke all on function public._evidence_ai_writing(), public._evidence_ai_speaking(), public._evidence_ai_conversation() from public, anon, authenticated;
-- Los nombres hacen que se disparen DESPUÉS de los triggers de evidencias existentes (orden alfabético)
drop trigger if exists writing_evaluations_evidence_ai on public.writing_evaluations;
create trigger writing_evaluations_evidence_ai after insert on public.writing_evaluations
  for each row execute function public._evidence_ai_writing();
drop trigger if exists speaking_attempts_evidence_ai on public.speaking_attempts;
create trigger speaking_attempts_evidence_ai after insert or update of evaluation on public.speaking_attempts
  for each row execute function public._evidence_ai_speaking();
drop trigger if exists conversations_evidence_ai on public.conversations;
create trigger conversations_evidence_ai after update of summary on public.conversations
  for each row execute function public._evidence_ai_conversation();

-- Historial: correcciones ya guardadas (idempotente por ref_id)
do $$
declare r record;
begin
  for r in select user_id, created_at, result, submission_id from public.writing_evaluations loop
    perform public._ai_error_evidence(r.user_id, r.created_at, 'writing', r.result->'errors', 'writing_evaluations', r.submission_id::text);
  end loop;
  for r in select user_id, created_at, evaluation, id from public.speaking_attempts where evaluation is not null loop
    perform public._ai_error_evidence(r.user_id, r.created_at, 'speaking', r.evaluation->'errors', 'speaking_attempts', r.id::text);
  end loop;
  for r in select user_id, coalesce(finished_at, created_at) as at, summary, id from public.conversations where summary is not null loop
    perform public._ai_error_evidence(r.user_id, r.at, 'conversation', r.summary->'to_improve', 'conversations', r.id::text);
  end loop;
end $$;

-- ------------------------------------------------------------------ 4. Modelo de dominio por concepto (fuente única)
/**
 * Eventos de aprendizaje por concepto: UNA fila por respuesta / corrección / grabación (una transformación deja
 * dos evidencias —gramática y escritura— con la misma referencia: aquí cuenta una vez). Lo usan todos los cálculos
 * de conceptos (dominio, panel, historial), para que los números coincidan en todas partes.
 */
create or replace function public._concept_events(p_user uuid, p_concept text default null, p_from timestamptz default '-infinity')
returns table (concept text, occurred_at timestamptz, outcome real, id bigint)
language sql stable security definer set search_path = '' as $$
  select distinct on (e.concept, e.ref_table, e.ref_id) e.concept, e.occurred_at, e.outcome, e.id
  from public.learning_evidence e
  where e.user_id = p_user and e.concept is not null and (p_concept is null or e.concept = p_concept) and e.occurred_at >= p_from
  order by e.concept, e.ref_table, e.ref_id, e.weight desc, e.id;
$$;
revoke all on function public._concept_events(uuid, text, timestamptz) from public, anon, authenticated;

/**
 * Un recorrido cronológico por las evidencias del concepto (todas: el historial nunca se borra) calcula:
 *
 *   carga de errores activos A (≥ 0), que representa «lo que todavía hay que trabajar»:
 *     · entre dos evidencias A decae con el tiempo:  A ← A · e^(−Δdías / 45)
 *     · fallo (resultado < 0,5):          A ← A + 1  (+0,25 si es un fallo repetido sin aciertos entre medias)
 *     · respuesta parcial (0,5 – 0,8):    A ← A + (0,8 − resultado)
 *     · acierto (≥ 0,8):                  A ← max(0, A − c),  c = 0,35 · (1 + 0,25 · min(racha − 1, 4)) · (2 si es el
 *                                          primer acierto de un día nuevo, si no 1)
 *       → un acierto aislado mejora poco; una racha mejora más; aciertos en días distintos mejoran mucho más
 *   errores activos = min(⌈A − 0,25⌉, fallos + parciales) (entero ≥ 0) · NO es el recuento histórico
 *
 *   estado: dominado  A < 0,5, racha ≥ 3 y aciertos en ≥ 2 días desde el último fallo
 *           mejorando racha ≥ 2, o ≥ 3 intentos recientes con ≥ 70 % de acierto
 *           nuevo     ≤ 2 fallos, el primero hace < 7 días y sin aciertos después
 *           en curso  el resto          (sin ningún fallo: 'clean')
 *   prioridad = A · (1 + max(0; 0,7 − precisión reciente)) · (1,3 si lo último fue un fallo);  dominado → A · 0,1
 *   precisión = media del resultado (acierto 1, fallo 0, parcial su valor) · reciente = últimos 14 días
 *   tendencia = precisión de los últimos 7 días − la de los 30 anteriores (8–37 días), si ambas tienen ≥ 3 intentos
 */
create or replace function public._concept_state(p_user uuid, p_concept text default null)
returns table (concept text, total_attempts int, total_correct int, total_incorrect int, total_partial int,
               first_at timestamptz, last_at timestamptz, first_error_at timestamptz, last_error_at timestamptz,
               last_correct_at timestamptz, streak_correct int, correct_days_since_error int,
               active_load numeric, active_errors int, recent_attempts int, recent_correct int, recent_incorrect int,
               recent_accuracy numeric, last7_accuracy numeric, prev30_accuracy numeric, trend int, status text, priority numeric)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  v_tz    text := public._user_tz(p_user);
  r       record;
  cur     text := null;
  a       numeric; lt timestamptz; lcd date; st int; cds int; last_bad boolean; prev_bad boolean;
  n int; nc int; ni int; np int; rn int; rc int; ri int; rs numeric;
  n7 int; s7 numeric; n30 int; s30 numeric;
  fa timestamptz; fe timestamptz; le timestamptz; lc timestamptz;
  credit numeric;
begin
  for r in
    select x.c, x.t, x.o, x.d from (
      select e.concept as c, e.occurred_at as t, e.outcome::numeric as o, (e.occurred_at at time zone v_tz)::date as d, e.id
      from public._concept_events(p_user, p_concept) e
      union all
      select null, null, null, null, null) x            -- centinela: cierra el último concepto
    order by (x.c is null), x.c, x.t, x.id
  loop
    if cur is not null and r.c is distinct from cur then
      -- ---- cerrar el concepto anterior
      a := a * exp(-extract(epoch from now() - lt) / 86400 / 45);
      concept := cur; total_attempts := n; total_correct := nc; total_incorrect := ni; total_partial := np;
      first_at := fa; last_at := lt; first_error_at := fe; last_error_at := le; last_correct_at := lc;
      streak_correct := st; correct_days_since_error := cds;
      active_load := round(a, 3); active_errors := least(greatest(0, ceil(a - 0.25))::int, ni + np);  -- nunca más que los fallos reales
      recent_attempts := rn; recent_correct := rc; recent_incorrect := ri;
      recent_accuracy := case when rn > 0 then round(rs / rn, 3) end;
      last7_accuracy := case when n7 > 0 then round(s7 / n7, 3) end;
      prev30_accuracy := case when n30 > 0 then round(s30 / n30, 3) end;
      trend := case when n7 >= 3 and n30 >= 3 then round(100 * (s7 / n7 - s30 / n30))::int end;
      status := case
        when ni = 0 then 'clean'
        when a < 0.5 and st >= 3 and cds >= 2 then 'mastered'
        when st >= 2 or (rn >= 3 and rs / nullif(rn, 0) >= 0.7) then 'improving'
        when ni <= 2 and fe > now() - interval '7 days' and st = 0 then 'new'
        else 'in_progress' end;
      priority := case when status in ('mastered', 'clean') then round(a * 0.1, 3)
        else round(a * (1 + greatest(0, 0.7 - coalesce(case when rn >= 3 then rs / rn end, 0.5)))
                     * case when last_bad then 1.3 else 1 end, 3) end;
      return next;
    end if;
    exit when r.c is null;
    if cur is distinct from r.c then
      cur := r.c; a := 0; lt := null; lcd := null; st := 0; cds := 0; last_bad := false; prev_bad := false;
      n := 0; nc := 0; ni := 0; np := 0; rn := 0; rc := 0; ri := 0; rs := 0; n7 := 0; s7 := 0; n30 := 0; s30 := 0;
      fa := r.t; fe := null; le := null; lc := null;
    end if;
    -- ---- un paso
    if lt is not null then a := a * exp(-greatest(extract(epoch from r.t - lt), 0) / 86400 / 45); end if;
    n := n + 1;
    if r.o < 0.5 then
      ni := ni + 1;
      a := a + 1 + case when prev_bad and st = 0 then 0.25 else 0 end;
      st := 0; cds := 0; lcd := null; le := r.t; fe := coalesce(fe, r.t); last_bad := true; prev_bad := true;
    elsif r.o < 0.8 then
      np := np + 1;
      a := a + (0.8 - r.o);
      st := 0; last_bad := false;
    else
      nc := nc + 1; st := st + 1; lc := r.t; last_bad := false; prev_bad := false;
      credit := 0.35 * (1 + 0.25 * least(st - 1, 4)) * case when lcd is distinct from r.d then 2 else 1 end;
      if lcd is distinct from r.d then cds := cds + 1; lcd := r.d; end if;
      a := greatest(0, a - credit);
    end if;
    if r.t > now() - interval '14 days' then
      rn := rn + 1; rs := rs + r.o;
      if r.o >= 0.8 then rc := rc + 1; elsif r.o < 0.5 then ri := ri + 1; end if;
    end if;
    if r.t > now() - interval '7 days' then n7 := n7 + 1; s7 := s7 + r.o;
    elsif r.t > now() - interval '37 days' then n30 := n30 + 1; s30 := s30 + r.o; end if;
    lt := r.t;
  end loop;
end; $$;
revoke all on function public._concept_state(uuid, text) from public, anon, authenticated;

/** Carnet d'erreurs (compatibilidad con v6): ahora sale del modelo de dominio; `errors` es el histórico. */
drop function if exists public._mistakes(uuid);
create function public._mistakes(p_user uuid)
returns table (concept text, label text, category text, topic_id bigint, topic_title text, errors int, recent_errors int,
               last_error_at timestamptz, first_error_at timestamptz, corrects_since int, status text, priority numeric,
               weekly int[], sample jsonb, active_errors int, recent_accuracy numeric, total_attempts int, total_correct int, trend int,
               can_practice boolean)
language sql stable security definer set search_path = '' as $$
  with lang as (select public._support_lang(p_user) as l)
  select s.concept, public._tr(c.i18n, 'label', c.label, (select l from lang)), c.category, t.id,
         public._tr(t.i18n, 'title', t.title, (select l from lang)),
         s.total_incorrect, s.recent_incorrect, s.last_error_at, s.first_error_at, s.streak_correct, s.status, s.priority,
         (select array_agg(coalesce(w.n, 0) order by g.wk) from generate_series(3, 0, -1) g(wk)
          left join lateral (select count(*)::int as n from public._concept_events(p_user, s.concept) ev
                             where ev.outcome < 0.5
                               and ev.occurred_at >= date_trunc('week', now()) - make_interval(weeks => g.wk)
                               and ev.occurred_at < date_trunc('week', now()) - make_interval(weeks => g.wk - 1)) w on true),
         (select ue.sample from public.user_errors ue where ue.user_id = p_user and ue.concept = s.concept and ue.sample is not null
          order by ue.last_seen_at desc limit 1),
         s.active_errors, s.recent_accuracy, s.total_attempts, s.total_correct, s.trend,
         -- «Practicar» es estricto: solo si hay ≥ 3 ejercicios de ESE concepto (nunca se rellena con otros)
         coalesce(pc.n, 0) >= 3
  from public._concept_state(p_user) s
  join public.learning_concepts c on c.key = s.concept
  left join public._practice_counts(p_user) pc on pc.concept = s.concept
  left join public.grammar_topics t on t.slug = c.topic_slug
  where s.total_incorrect > 0;
$$;
revoke all on function public._mistakes(uuid) from public, anon, authenticated;

create or replace function public.get_mistakes()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((select json_agg(row_to_json(m) order by (m.status = 'mastered'), m.priority desc, m.last_error_at desc)
                   from public._mistakes(v_user) m), '[]'::json);
end; $$;
revoke all on function public.get_mistakes() from public, anon;
grant execute on function public.get_mistakes() to authenticated;

-- ------------------------------------------------------------------ 5. Analíticas: semana / mes / todo
/** Inicio del periodo en la zona horaria del alumno: semana (lunes), mes natural o todo. */
create or replace function public._period_start(p_user uuid, p_period text)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case p_period
    when 'week' then date_trunc('week', now() at time zone public._user_tz(p_user)) at time zone public._user_tz(p_user)
    when 'month' then date_trunc('month', now() at time zone public._user_tz(p_user)) at time zone public._user_tz(p_user)
    else '-infinity'::timestamptz end;
$$;
revoke all on function public._period_start(uuid, text) from public, anon, authenticated;

/**
 * Panel «Mis errores»: una sola consulta para todos los conceptos con algún fallo.
 *   period: 'week' | 'month' | 'all'  →  aciertos / fallos / precisión del periodo, más el estado del modelo de dominio.
 *   summary: intentos, aciertos, fallos, precisión del periodo y conceptos que mejoran / empeoran (tendencia ±10).
 */
create or replace function public.get_mistake_dashboard(p_period text default 'week')
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_from timestamptz;
  v_lang text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_period not in ('week', 'month', 'all') then raise exception 'Periodo no válido'; end if;
  v_from := public._period_start(v_user, p_period);
  v_lang := public._support_lang(v_user);
  return (
    with st as (select * from public._concept_state(v_user)),
    per as (
      select e.concept,
             count(*) filter (where e.outcome >= 0.8)::int as correct,
             count(*) filter (where e.outcome < 0.5)::int as incorrect,
             count(*) filter (where e.outcome >= 0.5 and e.outcome < 0.8)::int as partial,
             round(avg(e.outcome)::numeric, 3) as accuracy
      from public._concept_events(v_user, null, v_from) e
      group by e.concept
    ),
    rows as (
      select st.*, c.category, public._tr(c.i18n, 'label', c.label, v_lang) as label, t.id as topic_id,
             public._tr(t.i18n, 'title', t.title, v_lang) as topic_title,
             coalesce(per.correct, 0) as p_correct, coalesce(per.incorrect, 0) as p_incorrect, coalesce(per.partial, 0) as p_partial,
             per.accuracy as p_accuracy, pc.n as practice_n
      from st join public.learning_concepts c on c.key = st.concept
      left join public._practice_counts(v_user) pc on pc.concept = st.concept
      left join public.grammar_topics t on t.slug = c.topic_slug
      left join per on per.concept = st.concept
      where st.total_incorrect > 0
    )
    select json_build_object(
      'period', p_period, 'from', case when p_period = 'all' then null else v_from end,
      'summary', (select json_build_object(
          'attempts', coalesce(sum(p.correct + p.incorrect + p.partial), 0), 'correct', coalesce(sum(p.correct), 0),
          'incorrect', coalesce(sum(p.incorrect), 0), 'partial', coalesce(sum(p.partial), 0),
          'accuracy', case when sum(p.correct + p.incorrect + p.partial) > 0
                           then round(sum(p.accuracy * (p.correct + p.incorrect + p.partial)) / sum(p.correct + p.incorrect + p.partial), 3) end)
        from per p),
      'improved', coalesce((select json_agg(json_build_object('concept', r.concept, 'label', r.label, 'trend', r.trend) order by r.trend desc)
                            from rows r where r.trend >= 10), '[]'::json),
      'declined', coalesce((select json_agg(json_build_object('concept', r.concept, 'label', r.label, 'trend', r.trend) order by r.trend)
                            from rows r where r.trend <= -10), '[]'::json),
      'concepts', coalesce((select json_agg(json_build_object(
          'concept', r.concept, 'label', r.label, 'category', r.category, 'topic_id', r.topic_id, 'topic_title', r.topic_title,
          'status', r.status, 'active_errors', r.active_errors, 'priority', r.priority,
          'historical_errors', r.total_incorrect, 'total_attempts', r.total_attempts, 'total_correct', r.total_correct,
          'period_correct', r.p_correct, 'period_incorrect', r.p_incorrect, 'period_partial', r.p_partial, 'period_accuracy', r.p_accuracy,
          'recent_accuracy', r.recent_accuracy, 'trend', r.trend, 'streak_correct', r.streak_correct,
          'last_error_at', r.last_error_at, 'last_correct_at', r.last_correct_at,
          'can_practice', coalesce(r.practice_n, 0) >= 3)
        order by (r.status = 'mastered'), r.priority desc, r.last_error_at desc) from rows r), '[]'::json)));
end; $$;
revoke all on function public.get_mistake_dashboard(text) from public, anon;
grant execute on function public.get_mistake_dashboard(text) to authenticated;

/** Contadores de un concepto en un periodo (misma definición que el panel). */
create or replace function public.get_concept_progress(p_concept text, p_period text default 'week')
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_from timestamptz; s record;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if p_period not in ('week', 'month', 'all') then raise exception 'Periodo no válido'; end if;
  v_from := public._period_start(v_user, p_period);
  select * into s from public._concept_state(v_user, p_concept);
  return (select json_build_object(
      'concept', p_concept, 'period', p_period,
      'attempts', count(*), 'correct', count(*) filter (where e.outcome >= 0.8), 'incorrect', count(*) filter (where e.outcome < 0.5),
      'partial', count(*) filter (where e.outcome >= 0.5 and e.outcome < 0.8),
      'accuracy', round(avg(e.outcome)::numeric, 3),
      'status', s.status, 'active_errors', s.active_errors, 'historical_errors', s.total_incorrect, 'trend', s.trend)
    from public._concept_events(v_user, p_concept, v_from) e);
end; $$;
revoke all on function public.get_concept_progress(text, text) from public, anon;
grant execute on function public.get_concept_progress(text, text) to authenticated;

/**
 * Detalle de un concepto: semana actual día a día (lun–dom), 8 semanas, 6 meses, totales, precisión de los
 * 30 días anteriores frente a los últimos 7, errores frecuentes (tipo y ejemplo) y respuestas falladas recientes
 * (con la forma correcta y si después se acertó).
 */
create or replace function public.get_concept_history(p_concept text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_tz   text;
  v_lang text;
  v_week date;
  s      record;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_tz := public._user_tz(v_user);
  v_lang := public._support_lang(v_user);
  v_week := date_trunc('week', now() at time zone v_tz)::date;
  select * into s from public._concept_state(v_user, p_concept);
  return (
    with ev as (
      select (e.occurred_at at time zone v_tz)::date as d, e.outcome from public._concept_events(v_user, p_concept) e
    )
    select json_build_object(
      'concept', p_concept,
      'label', (select public._tr(c.i18n, 'label', c.label, v_lang) from public.learning_concepts c where c.key = p_concept),
      'topic_id', (select t.id from public.learning_concepts c join public.grammar_topics t on t.slug = c.topic_slug where c.key = p_concept),
      'can_practice', coalesce((select pc.n from public._practice_counts(v_user) pc where pc.concept = p_concept), 0) >= 3,
      'state', case when s.concept is null then null else json_build_object(
          'status', s.status, 'active_errors', s.active_errors, 'priority', s.priority, 'historical_errors', s.total_incorrect,
          'total_attempts', s.total_attempts, 'total_correct', s.total_correct, 'total_partial', s.total_partial,
          'streak_correct', s.streak_correct, 'recent_accuracy', s.recent_accuracy, 'last7_accuracy', s.last7_accuracy,
          'prev30_accuracy', s.prev30_accuracy, 'trend', s.trend, 'first_at', s.first_at, 'last_error_at', s.last_error_at,
          'last_correct_at', s.last_correct_at) end,
      'days', (select json_agg(json_build_object('date', g.d,
                  'correct', (select count(*) from ev where ev.d = g.d and ev.outcome >= 0.8),
                  'incorrect', (select count(*) from ev where ev.d = g.d and ev.outcome < 0.5)) order by g.d)
               from (select v_week + k as d from generate_series(0, 6) k) g),
      'weeks', (select json_agg(json_build_object('week', g.w,
                  'correct', (select count(*) from ev where ev.d >= g.w and ev.d < g.w + 7 and ev.outcome >= 0.8),
                  'incorrect', (select count(*) from ev where ev.d >= g.w and ev.d < g.w + 7 and ev.outcome < 0.5)) order by g.w)
                from (select (v_week - 7 * k)::date as w from generate_series(7, 0, -1) k) g),
      'months', (select json_agg(json_build_object('month', g.m,
                   'correct', (select count(*) from ev where ev.d >= g.m and ev.d < (g.m + interval '1 month')::date and ev.outcome >= 0.8),
                   'incorrect', (select count(*) from ev where ev.d >= g.m and ev.d < (g.m + interval '1 month')::date and ev.outcome < 0.5)) order by g.m)
                 from (select (date_trunc('month', now() at time zone v_tz) - make_interval(months => k))::date as m from generate_series(5, 0, -1) k) g),
      'common_errors', coalesce((select json_agg(json_build_object('error_type', ue.error_type, 'count', ue.count, 'sample', ue.sample,
                                                                  'last_seen_at', ue.last_seen_at) order by ue.count desc)
                                 from public.user_errors ue where ue.user_id = v_user and ue.concept = p_concept), '[]'::json),
      'examples', coalesce((select json_agg(x order by x.at desc) from (
          select a.created_at as at, e.prompt as prompt,
                 coalesce(e.content->>'sentence', e.content->>'source', e.content->>'situation') as context,
                 left(coalesce(a.answer->>'text',
                               case when jsonb_typeof(a.answer->'index') = 'number' then e.options->>((a.answer->>'index')::int) end,
                               ''), 200) as answer,
                 public._correct_display(public._localize_exercise(e, v_lang)) as correct,
                 exists (select 1 from public.exercise_attempts a2 where a2.user_id = v_user and a2.exercise_id = a.exercise_id
                         and a2.is_correct and a2.created_at > a.created_at) as fixed_later
          from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
          where a.user_id = v_user and not a.is_correct and coalesce(e.concept, public._exercise_concept(e)) = p_concept
          order by a.created_at desc limit 5) x), '[]'::json)));
end; $$;
revoke all on function public.get_concept_history(text) from public, anon;
grant execute on function public.get_concept_history(text) to authenticated;

-- ------------------------------------------------------------------ 6. Repaso de hoy (Review Engine) v8
/**
 * Orden: 1. FSRS vencido · 2. conceptos con errores activos (prioridad del modelo de dominio, nunca el histórico)
 * 3. un concepto cuya precisión reciente cae ≥ 15 puntos · 4. escucha · 5. pronunciación.
 * Cada apartado indica si ya se hizo HOY (done): lo hecho se queda en la lista marcado ✓ y no cuenta en los
 * minutos pendientes. La fuente de verdad son las filas guardadas (sesiones terminadas, grabaciones), no la app.
 */
create or replace function public.get_review_plan()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_tz       text;
  v_today    date;
  v_counts   json;
  v_due      int;
  v_card_s   numeric;
  v_sections jsonb := '[]'::jsonb;
  v_m        record;
  v_listen   record;
  v_pron     record;
  v_lang     text;
  v_done     boolean;
  v_seen     text[] := '{}';
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_tz := public._user_tz(v_user);
  v_today := public._local_date(now(), v_tz);
  v_lang := public._support_lang(v_user);

  -- 1 · FSRS
  v_counts := public.get_review_counts();
  v_due := coalesce((v_counts->>'review')::int, 0) + coalesce((v_counts->>'learning')::int, 0) + coalesce((v_counts->>'new')::int, 0);
  select coalesce(percentile_cont(0.5) within group (order by duration_ms) / 1000.0, 15) into v_card_s
  from (select duration_ms from public.card_review_logs where user_id = v_user and duration_ms between 1000 and 120000
        order by reviewed_at desc limit 200) d;
  if v_due > 0 then
    v_sections := v_sections || jsonb_build_object('kind', 'vocabulary', 'items', v_due, 'done', false,
      'minutes', greatest(1, ceil(v_due * v_card_s / 60)), 'detail', v_counts::jsonb);
  elsif coalesce((v_counts->>'reviewed_today')::int, 0) > 0 then
    v_sections := v_sections || jsonb_build_object('kind', 'vocabulary', 'items', (v_counts->>'reviewed_today')::int, 'done', true, 'minutes', 0);
  end if;

  -- 2 · errores activos y 3 · precisión en caída (mismo cálculo que el Carnet)
  for v_m in
    select s.*, public._tr(c.i18n, 'label', c.label, v_lang) as label,
           case when s.status <> 'mastered' and s.active_errors >= 1 and s.priority >= 0.3 then 'active' else 'declining' end as reason
    from public._concept_state(v_user) s join public.learning_concepts c on c.key = s.concept
    left join public._practice_counts(v_user) pc on pc.concept = s.concept
    where ((s.status <> 'mastered' and s.active_errors >= 1 and s.priority >= 0.3)
           or (s.status <> 'mastered' and s.trend <= -15))
      and coalesce(pc.n, 0) >= 3
    order by (case when s.status <> 'mastered' and s.active_errors >= 1 and s.priority >= 0.3 then 0 else 1 end), s.priority desc
    limit 4
  loop
    v_done := exists (select 1 from public.practice_sessions ps where ps.user_id = v_user and ps.kind = 'review'
                      and ps.focus = v_m.concept and ps.finished_at is not null and public._local_date(ps.finished_at, v_tz) = v_today);
    v_seen := v_seen || v_m.concept;
    v_sections := v_sections || jsonb_build_object('kind', 'mistake', 'concept', v_m.concept, 'label', v_m.label, 'reason', v_m.reason,
      'active_errors', v_m.active_errors, 'historical_errors', v_m.total_incorrect, 'recent_accuracy', v_m.recent_accuracy,
      'trend', v_m.trend, 'status', v_m.status, 'errors', v_m.active_errors, 'items', 4, 'minutes', 2, 'done', v_done);
  end loop;
  -- Conceptos ya repasados hoy que han salido de la lista (p. ej. al quedar dominados): se ven como hechos
  for v_m in
    select distinct on (ps.focus) ps.focus as concept, public._tr(c.i18n, 'label', c.label, v_lang) as label, s.status,
           s.active_errors, s.total_incorrect, s.recent_accuracy, s.trend
    from public.practice_sessions ps join public.learning_concepts c on c.key = ps.focus
    left join public._concept_state(v_user) s on s.concept = ps.focus
    where ps.user_id = v_user and ps.kind = 'review' and ps.finished_at is not null
      and public._local_date(ps.finished_at, v_tz) = v_today and not (ps.focus = any (v_seen))
  loop
    v_sections := v_sections || jsonb_build_object('kind', 'mistake', 'concept', v_m.concept, 'label', v_m.label, 'reason', 'done',
      'active_errors', coalesce(v_m.active_errors, 0), 'historical_errors', coalesce(v_m.total_incorrect, 0),
      'recent_accuracy', v_m.recent_accuracy, 'trend', v_m.trend, 'status', coalesce(v_m.status, 'clean'),
      'errors', coalesce(v_m.active_errors, 0), 'items', 4, 'minutes', 0, 'done', true);
  end loop;

  -- 4 · escucha
  select * into v_listen from public._skill_scores(v_user) where skill = 'listening';
  v_done := exists (select 1 from public.practice_sessions ps where ps.user_id = v_user and ps.kind = 'review' and ps.focus = 'listening'
                    and ps.finished_at is not null and public._local_date(ps.finished_at, v_tz) = v_today);
  if (v_done or not v_listen.sufficient or v_listen.score < 70 or v_listen.last_at < now() - interval '5 days')
     and coalesce(cardinality(public._review_candidates(v_user, 'listening', null, 3)), 0) >= 3 then
    v_sections := v_sections || jsonb_build_object('kind', 'listening', 'items', 4, 'minutes', case when v_done then 0 else 3 end,
      'score', case when v_listen.sufficient then v_listen.score end, 'done', v_done);
  end if;

  -- 5 · pronunciación (laboratorio: 3 frases repetidas hoy = hecho)
  select * into v_pron from public._skill_scores(v_user) where skill = 'pronunciation';
  v_done := (select count(*) from public.speaking_attempts a join public.speaking_prompts p on p.id = a.prompt_id
             where a.user_id = v_user and p.kind = 'repeat' and p.category is not null and a.word_match is not null
               and public._local_date(a.created_at, v_tz) = v_today) >= 3;
  if v_done or not v_pron.sufficient or v_pron.score < 75 or v_pron.last_at < now() - interval '7 days' then
    v_sections := v_sections || jsonb_build_object('kind', 'pronunciation', 'items', 3, 'minutes', case when v_done then 0 else 2 end,
      'score', case when v_pron.sufficient then v_pron.score end, 'done', v_done);
  end if;

  return json_build_object(
    'sections', v_sections,
    'total_items', (select coalesce(sum((s->>'items')::int), 0) from jsonb_array_elements(v_sections) s where not (s->>'done')::boolean),
    'estimated_minutes', (select coalesce(sum((s->>'minutes')::int), 0) from jsonb_array_elements(v_sections) s where not (s->>'done')::boolean),
    'pending', (select count(*) from jsonb_array_elements(v_sections) s where not (s->>'done')::boolean),
    'done', (select count(*) from jsonb_array_elements(v_sections) s where (s->>'done')::boolean));
end; $$;
revoke all on function public.get_review_plan() from public, anon;
grant execute on function public.get_review_plan() to authenticated;

-- ------------------------------------------------------------------ 7. Objetivo de palabras (Parler)
alter table public.speaking_prompts add column if not exists min_words int check (min_words is null or min_words > 0);
alter table public.speaking_prompts add column if not exists max_words int check (max_words is null or max_words > 0);
alter table public.speaking_prompts drop constraint if exists speaking_prompts_words_check;
alter table public.speaking_prompts add constraint speaking_prompts_words_check
  check (min_words is null or max_words is null or max_words > min_words);

/**
 * Objetivo orientativo de palabras de una consigna oral: el de la consigna o, si no tiene, uno por nivel
 * (A2 20–40 · B1 40–70 · B2 70–120). Repetir una frase no tiene objetivo. No penaliza: es una guía.
 */
create or replace function public._speaking_word_target(p public.speaking_prompts)
returns json language sql stable set search_path = '' as $$
  select case when p.kind = 'repeat' then null else json_build_object(
    'min', coalesce(p.min_words, case p.level when 'A2' then 20 when 'B1' then 40 else 70 end),
    'max', coalesce(p.max_words, case p.level when 'A2' then 40 when 'B1' then 70 else 120 end),
    'source', case when p.min_words is not null then 'prompt' else 'level' end) end;
$$;
revoke all on function public._speaking_word_target(public.speaking_prompts) from public, anon, authenticated;

create or replace function public.get_speaking_prompt(p_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (select json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'kind', p.kind, 'prompt_fr', p.prompt_fr,
      'instruction_es', public._tr(p.i18n, 'instruction_es', p.instruction_es, v_lang), 'target_text', p.target_text,
      'hint_words', p.hint_words, 'model_answer', p.model_answer, 'node_id', p.node_id, 'category', p.category,
      'word_target', public._speaking_word_target(p),
      'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
    from public.speaking_prompts p where p.id = p_id);
end; $$;
revoke all on function public.get_speaking_prompt(bigint) from public, anon;
grant execute on function public.get_speaking_prompt(bigint) to authenticated;

create or replace function public.get_speaking_prompts(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'kind', p.kind, 'prompt_fr', p.prompt_fr,
      'instruction_es', public._tr(p.i18n, 'instruction_es', p.instruction_es, v_lang), 'target_text', p.target_text,
      'hint_words', p.hint_words, 'model_answer', p.model_answer, 'node_id', p.node_id,
      'word_target', public._speaking_word_target(p),
      'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
      order by p.level, p.kind, p.id)
    from public.speaking_prompts p
    where (p_level is null or p.level = p_level) and p.listed and public._has_lang(p.i18n, v_lang)), '[]'::json);
end; $$;
revoke all on function public.get_speaking_prompts(text) from public, anon;
grant execute on function public.get_speaking_prompts(text) to authenticated;

/** Recuento de palabras (igual que la app, regla DELF): secuencias separadas por espacios con al menos una letra o cifra. */
create or replace function public._count_words(p_text text)
returns int language sql immutable set search_path = '' as $$
  select count(*)::int from regexp_split_to_table(btrim(coalesce(p_text, '')), '[\s]+') w
  where w ~ '[[:alnum:]]';
$$;

-- ------------------------------------------------------------------ 8. Inicio: tareas del día estables y con estado
/**
 * «Reto Écrire» y «Reto Parler» del día: la misma consigna todo el día (no cambia al terminarla) y `done`
 * cuando existe un resultado válido guardado hoy:
 *   Écrire  → una corrección guardada (writing_evaluations) de un texto de hoy con esa consigna
 *   Parler  → una grabación de hoy con transcripción o autoevaluación
 * Se eligen entre las consignas listables del nivel que no se hicieron en los días anteriores (7 / 3).
 */
create or replace function public._daily_tasks(p_user uuid, p_level text)
returns json language sql stable security definer set search_path = '' as $$
  with me as (select public._user_tz(p_user) as tz),
  d as (select public._local_date(now(), (select tz from me)) as today,
               (public._local_date(now(), (select tz from me))::timestamp at time zone (select tz from me)) as day_start)
  select json_build_object(
    'writing', (select json_build_object('id', p.id, 'title', p.title, 'level', p.level, 'min_words', p.min_words, 'max_words', p.max_words,
                  'done', exists (select 1 from public.writing_submissions s join public.writing_evaluations ev on ev.submission_id = s.id
                                  where s.user_id = p_user and s.prompt_id = p.id and s.created_at >= (select day_start from d)))
                from public.writing_prompts p
                where p.level = p_level and p.listed
                  and not exists (select 1 from public.writing_submissions s where s.user_id = p_user and s.prompt_id = p.id
                                  and s.created_at < (select day_start from d) and s.created_at > (select day_start from d) - interval '7 days')
                order by md5((select today from d)::text || p.slug) limit 1),
    'speaking', (select json_build_object('id', p.id, 'prompt_fr', p.prompt_fr, 'kind', p.kind, 'level', p.level,
                   'word_target', public._speaking_word_target(p),
                   'done', exists (select 1 from public.speaking_attempts a where a.user_id = p_user and a.prompt_id = p.id
                                   and a.created_at >= (select day_start from d)
                                   and (coalesce(btrim(a.transcript), '') <> '' or a.self_rating is not null)))
                 from public.speaking_prompts p
                 where p.level = p_level and p.listed
                   and not exists (select 1 from public.speaking_attempts a where a.user_id = p_user and a.prompt_id = p.id
                                   and a.created_at < (select day_start from d) and a.created_at > (select day_start from d) - interval '3 days')
                 -- reto de producción propia primero (responder / situación); repetir solo si no hay otra cosa
                 order by (p.kind = 'repeat'), md5((select today from d)::text || p.slug) limit 1));
$$;
revoke all on function public._daily_tasks(uuid, text) from public, anon, authenticated;

create or replace function public.get_home()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_streak record;
  v_levels json;
  v_level  text;
  v_plan   json;
  v_tasks  json;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_streak from public._streak(v_user);
  v_levels := public.get_home_summary();
  v_level := coalesce(
    (select current_level from public.profiles where id = v_user),
    (select x->>'level' from json_array_elements(v_levels) x
     where x->>'last_activity' is not null order by x->>'last_activity' desc limit 1),
    'A2');
  v_plan := public.get_review_plan();
  v_tasks := public._daily_tasks(v_user, v_level);

  return json_build_object(
    'username', (select username from public.profiles where id = v_user),
    'xp', (select total_points from public.profiles where id = v_user),
    'streak', v_streak.current_streak,
    'best_streak', v_streak.best_streak,
    'current_level', v_level,
    'levels', v_levels,
    'review', public.get_review_counts(),
    'learning_goal', (select learning_goal from public.profiles where id = v_user),
    -- Resumen del «Repaso de hoy»: solo lo pendiente (lo hecho hoy no suma minutos)
    'review_plan', json_build_object('estimated_minutes', v_plan->'estimated_minutes', 'total_items', v_plan->'total_items',
                                     'sections', (v_plan->>'pending')::int, 'done', (v_plan->>'done')::int),
    'challenge', public._challenge_json(v_user),
    'writing', v_tasks->'writing',
    'speaking', v_tasks->'speaking',
    'weak_concepts', public._weak_concepts(v_user, 2));
end; $$;
revoke all on function public.get_home() from public, anon;
grant execute on function public.get_home() to authenticated;

/** «Te recomendamos repasar» del Inicio: conceptos con errores ACTIVOS (no el histórico), del mismo cálculo. */
create or replace function public._weak_concepts(p_user uuid, p_limit integer default 3)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select c.key as concept, public._tr(c.i18n, 'label', c.label, public._support_lang(p_user)) as label,
           t.id as topic_id, public._tr(t.i18n, 'title', t.title, public._support_lang(p_user)) as topic_title,
           s.active_errors as errors, s.active_errors, s.total_incorrect as historical_errors,
           (select m.mastery from public.user_skill_mastery m where m.user_id = p_user and m.concept = c.key) as mastery
    from public._concept_state(p_user) s
    join public.learning_concepts c on c.key = s.concept
    join public.grammar_topics t on t.slug = c.topic_slug
    where s.status not in ('mastered', 'clean') and s.active_errors >= 1
    order by s.priority desc
    limit p_limit) x;
$$;
revoke all on function public._weak_concepts(uuid, integer) from public, anon, authenticated;

commit;
