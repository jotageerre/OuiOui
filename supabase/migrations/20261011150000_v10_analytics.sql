-- =====================================================================
-- OuiOui · Iteración 10 · Dificultad observada y salud de los ejercicios (herramientas INTERNAS)
-- Sin IA y sin tocar nada: solo informes para revisar contenido (scripts/exercise-health.mjs).
-- No se exponen a la app (solo service_role / consola SQL).
--
-- Dificultad observada (por ejercicio, a partir de learning_evidence de sus respuestas; solo la evidencia
-- principal, no las secundarias de escritura u ortografía):
--   intentos < 20 → 'insufficient' (no se clasifica)
--   precisión media ≥ 0,95 very_easy · ≥ 0,85 easy · ≥ 0,60 balanced · ≥ 0,40 hard · resto very_hard
--   esperada según exercises.difficulty: 1 very_easy · 2 easy · 3 balanced · 4 hard · 5 very_hard
--   «revisar» si la observada se separa 2 o más escalones de la esperada. Nunca se cambia la dificultad.
--   Tiempo de respuesta: no hay una medida fiable por ejercicio (no se guarda cuándo se mostró), así que no se usa.
-- Salud (señales con ≥ 20 intentos): precisión < 30 % · precisión > 97 % con ≥ 50 intentos · un distractor
-- elegido en > 50 % de los fallos y > 35 % del total · abandono (sesiones sin terminar que lo tenían pendiente)
-- > 25 % · reintentos (alumnos que lo han respondido ≥ 3 veces) > 30 %.
-- Idempotente.
-- =====================================================================
begin;

create or replace function public._difficulty_band(p_accuracy numeric)
returns text language sql immutable set search_path = '' as $$
  select case when p_accuracy is null then null
              when p_accuracy >= 0.95 then 'very_easy' when p_accuracy >= 0.85 then 'easy'
              when p_accuracy >= 0.60 then 'balanced' when p_accuracy >= 0.40 then 'hard' else 'very_hard' end;
$$;

create or replace function public._exercise_difficulty(p_min_attempts int default 20)
returns table (exercise_id bigint, slug text, type text, level text, concept text, difficulty int,
               attempts int, correct int, incorrect int, partial int, accuracy numeric,
               observed text, expected text, gap int, review boolean)
language sql stable security definer set search_path = '' as $$
  with ev as (
    select a.exercise_id, le.outcome
    from public.learning_evidence le
    join public.exercise_attempts a on le.ref_table = 'exercise_attempts' and le.ref_id = a.id::text
    join public.exercises e on e.id = a.exercise_id
    where le.skill = public._exercise_skill(e) and coalesce(le.concept, '') is not distinct from coalesce(public._exercise_concept(e), '')
  ), agg as (
    select ev.exercise_id, count(*)::int as n, count(*) filter (where outcome >= 0.8)::int as ok, count(*) filter (where outcome < 0.5)::int as ko,
           count(*) filter (where outcome >= 0.5 and outcome < 0.8)::int as part, round(avg(outcome)::numeric, 3) as acc
    from ev group by ev.exercise_id
  ), bands as (select * from unnest(array['very_easy', 'easy', 'balanced', 'hard', 'very_hard']) with ordinality b(name, pos))
  select e.id, e.slug, e.type, e.level, public._exercise_concept(e), e.difficulty,
         g.n, g.ok, g.ko, g.part, g.acc,
         case when g.n < p_min_attempts then 'insufficient' else public._difficulty_band(g.acc) end,
         (select name from bands where pos = e.difficulty),
         case when g.n >= p_min_attempts then abs((select pos from bands where name = public._difficulty_band(g.acc)) - e.difficulty)::int end,
         g.n >= p_min_attempts and abs((select pos from bands where name = public._difficulty_band(g.acc)) - e.difficulty) >= 2
  from agg g join public.exercises e on e.id = g.exercise_id;
$$;

create or replace function public._exercise_health(p_min_attempts int default 20)
returns table (exercise_id bigint, slug text, type text, attempts int, accuracy numeric, observed text, expected text,
               top_distractor int, distractor_share numeric, abandon_rate numeric, retry_rate numeric, flags text[])
language sql stable security definer set search_path = '' as $$
  with d as (select * from public._exercise_difficulty(p_min_attempts) where attempts >= p_min_attempts),
  dist as (  -- opción elegida en los fallos de los ejercicios de opción
    select a.exercise_id, (a.answer->>'index')::int as idx, count(*)::int as n
    from public.exercise_attempts a join d on d.exercise_id = a.exercise_id
    where not a.is_correct and jsonb_typeof(a.answer->'index') = 'number' group by 1, 2
  ), topd as (
    select distinct on (exercise_id) exercise_id, idx, n, sum(n) over (partition by exercise_id) as wrong_total from dist order by exercise_id, n desc
  ), aband as (
    select d.exercise_id,
           count(ps.id) filter (where ps.finished_at is null and ps.started_at < now() - interval '1 day'
                                  and not exists (select 1 from public.exercise_attempts a where a.session_id = ps.id and a.exercise_id = d.exercise_id))::numeric
             / nullif(count(ps.id), 0) as rate
    from d join public.practice_sessions ps on d.exercise_id = any (ps.exercise_ids) group by d.exercise_id
  ), retry as (
    select x.exercise_id, count(*) filter (where x.n >= 3)::numeric / nullif(count(*), 0) as rate
    from (select a.exercise_id, a.user_id, count(*) as n from public.exercise_attempts a join d on d.exercise_id = a.exercise_id group by 1, 2) x
    group by x.exercise_id
  )
  select d.exercise_id, d.slug, d.type, d.attempts, d.accuracy, d.observed, d.expected,
         t.idx, round(t.n::numeric / d.attempts, 3), round(ab.rate, 3), round(r.rate, 3),
         array_remove(array[
           case when d.accuracy < 0.30 then 'low_accuracy' end,
           case when d.accuracy > 0.97 and d.attempts >= 50 then 'high_accuracy' end,
           case when t.n is not null and t.n::numeric / greatest(t.wrong_total, 1) > 0.5 and t.n::numeric / d.attempts > 0.35 then 'distractor' end,
           case when ab.rate > 0.25 then 'abandonment' end,
           case when r.rate > 0.30 then 'retries' end,
           case when d.review then 'difficulty_mismatch' end], null)
  from d left join topd t on t.exercise_id = d.exercise_id left join aband ab on ab.exercise_id = d.exercise_id
  left join retry r on r.exercise_id = d.exercise_id;
$$;

revoke all on function public._difficulty_band(numeric), public._exercise_difficulty(int), public._exercise_health(int) from public, anon, authenticated;
grant execute on function public._exercise_difficulty(int), public._exercise_health(int) to service_role;

commit;
