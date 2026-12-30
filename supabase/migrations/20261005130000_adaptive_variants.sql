-- =====================================================================
-- OuiOui v5 · Variantes y selección adaptativa de ejercicios
--
-- Modelo (sin tablas nuevas de contenido; se reutiliza lo que ya existe):
--   CONCEPTO          learning_concepts.key           (exercises.concept)
--   HABILIDAD         exercises.skill
--   PLANTILLA         exercises.template_signature    tipo + concepto + respuesta correcta normalizada:
--                     dos ejercicios con la misma firma son «el mismo ejercicio disfrazado»
--   VARIANTE          cada fila de exercises
--   Dominio           user_skill_mastery (por concepto)
--   Historial         user_exercise_stats (veces vista, aciertos, fallos, última vez) — mantenido por trigger
--
-- Selección (_select_exercises), sesiones de 5–12 ejercicios:
--   · Prioridad: no vistos → fallados hace poco → pocas veces vistos → vistos hace tiempo → resto.
--   · Ventana de recencia: lo visto en las últimas 20 h (por ejercicio o por firma) solo se usa si no hay otra cosa.
--   · «Practicar otra vez»: penaliza la sesión anterior del mismo nodo/tema → selección nueva en un 60–80 %.
--   · Intercalado 70/20/10: conceptos del nodo/tema · conceptos débiles del alumno · repaso de lo ya completado.
--   · Dificultad adaptada al dominio del concepto; como mucho la mitad de un mismo tipo; tipos intercalados.
--   · Banco por concepto: al repetir un nodo se usan también variantes de sus conceptos (mismo nivel, sin
--     adelantar contenido de nodos posteriores) y las generadas en lote.
--   · Solo ejercicios disponibles en la lengua de apoyo del alumno (ES y EN nunca se mezclan).
-- Sesiones estables: si el alumno sale a mitad, al volver se reanuda la misma sesión (máx. 3 h).
-- La Ruta no depende de la IA. Idempotente; no borra datos ni progreso.
-- =====================================================================

-- ------------------------------------------------------------------ firma de plantilla
alter table public.exercises add column if not exists template_signature text;
alter table public.exercises add column if not exists context_tag text;

create or replace function public._exercise_signature(p_ex public.exercises)
returns text language sql immutable set search_path = '' as $$
  select p_ex.type || '|' || coalesce(p_ex.concept, '-') || '|' || public._normalize_answer(coalesce(
    case
      when p_ex.answer ? 'index' then p_ex.options->>((p_ex.answer->>'index')::int)
      when p_ex.answer ? 'pairs' then (select string_agg(x->>0, ' ' order by x->>0) from jsonb_array_elements(p_ex.answer->'pairs') x)
      when p_ex.answer ? 'groups' then p_ex.content->>'model_answer'
      else p_ex.answer->>'text'
    end, '')
    -- Comprensión: misma pregunta sobre el mismo texto = mismo ejercicio
    || case when p_ex.type in ('READING_COMPREHENSION', 'LISTEN_MULTIPLE_CHOICE')
            then ' ' || left(coalesce(p_ex.content->>'passage', p_ex.content->>'tts_text', ''), 40) || p_ex.prompt else '' end);
$$;

create or replace function public._exercise_signature_trg()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.template_signature := public._exercise_signature(new);
  return new;
end; $$;
drop trigger if exists exercises_signature on public.exercises;
create trigger exercises_signature before insert or update of type, concept, answer, options, content, prompt on public.exercises
  for each row execute function public._exercise_signature_trg();
update public.exercises e set template_signature = public._exercise_signature(e) where template_signature is distinct from public._exercise_signature(e);
create index if not exists exercises_concept_level on public.exercises (concept, level) where status in ('approved', 'generated');
create index if not exists exercises_signature on public.exercises (template_signature);

-- ------------------------------------------------------------------ conceptos de cada nodo
alter table public.lesson_nodes add column if not exists concepts text[] not null default '{}';
update public.lesson_nodes n set concepts = coalesce((
  select array_agg(distinct c order by c) from (
    select public._exercise_concept(e) as c from public.exercises e where e.node_id = n.id) x where c is not null), '{}');

-- ------------------------------------------------------------------ historial por variante
create table if not exists public.user_exercise_stats (
  user_id      uuid   not null references public.profiles(id) on delete cascade,
  exercise_id  bigint not null references public.exercises(id) on delete cascade,
  signature    text,
  times_seen   int    not null default 0,
  times_correct int   not null default 0,
  times_wrong  int    not null default 0,
  last_seen_at timestamptz not null default now(),
  last_correct boolean,
  primary key (user_id, exercise_id)
);
create index if not exists user_exercise_stats_recent on public.user_exercise_stats (user_id, last_seen_at desc);
create index if not exists user_exercise_stats_sig on public.user_exercise_stats (user_id, signature);
alter table public.user_exercise_stats enable row level security;
drop policy if exists "solo el dueño" on public.user_exercise_stats;
create policy "solo el dueño" on public.user_exercise_stats for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.user_exercise_stats from anon, authenticated;
grant select on public.user_exercise_stats to authenticated;

create or replace function public._exercise_stats_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_exercise_stats as s (user_id, exercise_id, signature, times_seen, times_correct, times_wrong, last_seen_at, last_correct)
  values (new.user_id, new.exercise_id, (select template_signature from public.exercises where id = new.exercise_id), 1,
          case when new.is_correct then 1 else 0 end, case when new.is_correct then 0 else 1 end, new.created_at, new.is_correct)
  on conflict (user_id, exercise_id) do update set
    times_seen = s.times_seen + 1,
    times_correct = s.times_correct + case when new.is_correct then 1 else 0 end,
    times_wrong = s.times_wrong + case when new.is_correct then 0 else 1 end,
    last_seen_at = greatest(s.last_seen_at, new.created_at),
    last_correct = new.is_correct,
    signature = excluded.signature;
  return new;
end; $$;
drop trigger if exists exercise_attempts_stats on public.exercise_attempts;
create trigger exercise_attempts_stats after insert on public.exercise_attempts
  for each row execute function public._exercise_stats_trg();
revoke all on function public._exercise_stats_trg(), public._exercise_signature_trg() from public, anon, authenticated;

-- Historial a partir de los intentos ya guardados (progreso real intacto)
insert into public.user_exercise_stats (user_id, exercise_id, signature, times_seen, times_correct, times_wrong, last_seen_at, last_correct)
select a.user_id, a.exercise_id, e.template_signature, count(*), count(*) filter (where a.is_correct), count(*) filter (where not a.is_correct),
       max(a.created_at), (array_agg(a.is_correct order by a.created_at desc))[1]
from public.exercise_attempts a join public.exercises e on e.id = a.exercise_id
group by a.user_id, a.exercise_id, e.template_signature
on conflict (user_id, exercise_id) do nothing;

-- ------------------------------------------------------------------ selección adaptativa
/**
 * Elige p_size ejercicios para un alumno.
 *   p_node / p_topic: origen de la sesión (uno de los dos)
 *   p_exclude: ejercicios de la sesión anterior del mismo origen (para «Practicar otra vez»)
 * Devuelve los ids ya ordenados (tipos intercalados).
 */
create or replace function public._select_exercises(p_user uuid, p_node bigint, p_topic bigint, p_size int, p_exclude bigint[] default '{}')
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
begin
  v_n1 := ceil(v_size * 0.7);
  v_n2 := round(v_size * 0.2);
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
    -- Ejercicios de la ruta con su posición (para no adelantar contenido)
    select e.id, array[s.position, u.position, n.position] as rnk, n.id as node_id
    from public.exercises e join public.lesson_nodes n on n.id = e.node_id
    join public.course_units u on u.id = n.unit_id join public.course_sections s on s.id = u.section_id
    where s.level = v_level
  ), pool as (
    -- 1 · conceptos del nodo/tema: los ejercicios propios + el banco del mismo concepto y nivel
    select e.id, 1 as bucket from public.exercises e
    where (p_node is not null and not v_review and e.node_id = p_node)
       or (p_node is not null and v_review and e.node_id in (select id from public.lesson_nodes where unit_id = v_node.unit_id and position < v_node.position))
       or (p_topic is not null and e.grammar_topic_id = p_topic)
       or (e.level = v_level and e.concept = any (v_primary)
           -- banco: solo conceptos gramaticales (el vocabulario de cada unidad es temático)
           and exists (select 1 from public.learning_concepts lc where lc.key = e.concept and lc.category = 'grammar')
           and (e.node_id is null or (select p.rnk from path p where p.id = e.id) <= v_rank or p_topic is not null))
    union all
    -- 2 · conceptos débiles del alumno (errores recientes), del nivel o anteriores, ya vistos en la ruta
    select e.id, 2 from public.exercises e
    where e.concept in (select ue.concept from public.user_errors ue
                        left join public.user_skill_mastery m on m.user_id = ue.user_id and m.concept = ue.concept
                        where ue.user_id = p_user and ue.last_seen_at > now() - interval '30 days' and coalesce(m.mastery, 0) < 75)
      and not (e.concept = any (v_primary))
      and (e.node_id is null or exists (select 1 from public.user_node_progress up where up.user_id = p_user and up.node_id = e.node_id))
    union all
    -- 3 · repaso espaciado de nodos ya completados del nivel
    select e.id, 3 from public.exercises e
    join public.user_node_progress up on up.node_id = e.node_id and up.user_id = p_user and up.status in ('completed', 'perfect')
    where p_node is not null and e.level = v_level and e.node_id <> p_node
  ), cand as (
    -- Una fila por ejercicio (el cubo más prioritario si aparece en varios); puntuación: menor = mejor
    select distinct on (e.id) e.id, e.type, coalesce(e.template_signature, e.id::text) as sig, pool.bucket,
      case
        when s.exercise_id is null then 0                                                        -- no visto
        when s.last_correct = false and s.last_seen_at > now() - interval '14 days' then 1       -- fallado hace poco
        when s.times_seen <= 2 then 2                                                           -- pocas veces
        when s.last_seen_at < now() - interval '7 days' then 3                                   -- hace tiempo
        else 4 end
      + case when s.last_seen_at > now() - interval '20 hours' then 10 else 0 end                -- ventana de recencia
      + case when s.exercise_id is null and e.template_signature in (select signature from sig_recent) then 5 else 0 end
      + case when e.id = any (p_exclude) then 6 else 0 end                                        -- sesión anterior
      + abs(e.difficulty - (1 + coalesce(m.mastery, 40) / 25.0)) * 0.4                           -- dificultad según dominio
      + case when e.status = 'generated' then 0.3 else 0 end
      + case when p_node is not null and e.node_id = p_node then case when v_first then -3 else -0.6 end else 0 end
      + random() * 0.9 as score
    from pool join public.exercises e on e.id = pool.id
    left join stats s on s.exercise_id = e.id
    left join public.user_skill_mastery m on m.user_id = p_user and m.concept = e.concept
    where e.status in ('approved', 'generated')
      and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION')
      and public._has_lang(e.i18n, v_lang)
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
      from ranked) x
    where pos <= v_size
  )
  -- Orden de la sesión: tipos intercalados
  select array_agg(id order by tpos, rnd) into v_ids
  from (select id, row_number() over (partition by type order by random()) as tpos, random() as rnd from chosen) y;

  return v_ids;
end; $$;
revoke all on function public._select_exercises(uuid, bigint, bigint, int, bigint[]), public._exercise_signature(public.exercises)
  from public, anon, authenticated;

-- ------------------------------------------------------------------ inicio de sesión (núcleo)
create or replace function public._start_session_core(p_node_id bigint default null, p_topic_id bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_node     public.lesson_nodes;
  v_level    text;
  v_status   text;
  v_size     int := 8;
  v_ids      bigint[];
  v_prev     bigint[];
  v_done     boolean;
  v_today    boolean;
  v_xp       int;
  v_session  uuid;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if (p_node_id is null) = (p_topic_id is null) then raise exception 'Indica un nodo o un tema'; end if;

  -- Sesión anterior del mismo origen: «Practicar otra vez» la evita
  select exercise_ids into v_prev from public.practice_sessions
  where user_id = v_user and node_id is not distinct from p_node_id and grammar_topic_id is not distinct from p_topic_id
  order by started_at desc limit 1;

  if p_node_id is not null then
    select * into v_node from public.lesson_nodes where id = p_node_id;
    if not found then raise exception 'Nodo no encontrado'; end if;
    if v_node.kind in ('writing', 'speaking') then raise exception 'Este nodo se completa en Écrire / Parler'; end if;

    select s.level into v_level
    from public.course_units u join public.course_sections s on s.id = u.section_id
    where u.id = v_node.unit_id;

    select pn.status into v_status from public._path_nodes(v_user, v_level) pn where pn.node_id = p_node_id;
    if v_status = 'locked' then raise exception 'Este nodo todavía está bloqueado'; end if;

    v_size := v_node.session_size;
    v_ids := public._select_exercises(v_user, p_node_id, null, v_size, coalesce(v_prev, '{}'));

    v_done := v_status in ('completed', 'perfect');
    select exists (
      select 1 from public.practice_sessions
      where user_id = v_user and node_id = p_node_id and xp_awarded > 0
        and public._local_date(finished_at, public._user_tz(v_user)) = public._local_date(now(), public._user_tz(v_user))
    ) into v_today;
  else
    if not exists (select 1 from public.grammar_topics where id = p_topic_id) then
      raise exception 'Tema no encontrado';
    end if;
    v_ids := public._select_exercises(v_user, null, p_topic_id, v_size, coalesce(v_prev, '{}'));

    v_done := exists (select 1 from public.practice_sessions
                      where user_id = v_user and grammar_topic_id = p_topic_id and finished_at is not null);
    select exists (
      select 1 from public.practice_sessions
      where user_id = v_user and grammar_topic_id = p_topic_id and xp_awarded > 0
        and public._local_date(finished_at, public._user_tz(v_user)) = public._local_date(now(), public._user_tz(v_user))
    ) into v_today;
  end if;

  if v_ids is null or cardinality(v_ids) = 0 then raise exception 'Este contenido todavía no tiene ejercicios'; end if;

  v_xp := case when not v_done then 2 when v_today then 0 else 1 end;

  insert into public.practice_sessions (user_id, node_id, grammar_topic_id, exercise_ids, xp_per_correct)
  values (v_user, p_node_id, p_topic_id, v_ids, v_xp)
  returning id into v_session;

  if p_node_id is not null then
    insert into public.user_node_progress (user_id, node_id, status)
    values (v_user, p_node_id, 'in_progress')
    on conflict (user_id, node_id) do update set last_attempt_at = now();
  end if;

  return json_build_object(
    'session_id', v_session,
    'xp_per_correct', v_xp,
    'exercises', (
      select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
      from public.exercises e where e.id = any (v_ids))
  );
end; $$;
revoke all on function public._start_session_core(bigint, bigint) from public, anon, authenticated;

-- ------------------------------------------------------------------ inicio de sesión (con vidas y reanudación)
create or replace function public.start_session(p_node_id bigint default null, p_topic_id bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user        uuid := auth.uid();
  v_level       text;
  v_status      text;
  v_competitive boolean := false;
  v             public.user_game_state;
  v_res         jsonb;
  v_open        public.practice_sessions;
  v_answered    jsonb;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._settle_game(v_user);

  if p_node_id is not null then
    select s.level into v_level
    from public.lesson_nodes n join public.course_units u on u.id = n.unit_id
    join public.course_sections s on s.id = u.section_id where n.id = p_node_id;
    select pn.status into v_status from public._path_nodes(v_user, v_level) pn where pn.node_id = p_node_id;
    -- Competitiva = nodo de la ruta todavía no completado. Repetir uno completado es práctica.
    v_competitive := coalesce(v_status, '') not in ('completed', 'perfect');
    v := public._game_state(v_user);
    if v_competitive and v.hearts <= 0 then raise exception 'NO_HEARTS'; end if;
  end if;

  -- Sesión estable: si dejó esta misma sesión a medias hace poco, se reanuda (mismos ejercicios, mismo orden)
  select * into v_open from public.practice_sessions
  where user_id = v_user and finished_at is null and kind in ('path', 'practice')
    and node_id is not distinct from p_node_id and grammar_topic_id is not distinct from p_topic_id
    and started_at > now() - interval '3 hours'
  order by started_at desc limit 1;
  if v_open.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('exercise_id', a.exercise_id, 'correct', a.is_correct)
                              order by array_position(v_open.exercise_ids, a.exercise_id)), '[]')
    into v_answered from public.exercise_attempts a where a.session_id = v_open.id;
    if jsonb_array_length(v_answered) > 0 and jsonb_array_length(v_answered) < cardinality(v_open.exercise_ids) then
      v := public._game_state(v_user);
      return jsonb_build_object(
        'session_id', v_open.id,
        'xp_per_correct', v_open.xp_per_correct,
        'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_open.exercise_ids, e.id))
                      from public.exercises e where e.id = any (v_open.exercise_ids)),
        'resumed', true,
        'answered', v_answered,
        'competitive', v_open.competitive,
        'hearts', v.hearts,
        'hearts_max', public._cfg_int('hearts_max', 5))::json;
    end if;
  end if;

  v_res := public._start_session_core(p_node_id, p_topic_id)::jsonb;
  update public.practice_sessions
  set kind = case when p_node_id is not null then 'path' else 'practice' end,
      competitive = v_competitive
  where id = (v_res->>'session_id')::uuid;

  v := public._game_state(v_user);
  return (v_res || jsonb_build_object(
    'competitive', v_competitive,
    'resumed', false,
    'hearts', v.hearts,
    'hearts_max', public._cfg_int('hearts_max', 5)))::json;
end; $$;
revoke all on function public.start_session(bigint, bigint) from public, anon;
grant execute on function public.start_session(bigint, bigint) to authenticated;

-- ------------------------------------------------------------------ recuperar vidas: misma lengua, sin repetir lo reciente
create or replace function public.start_heart_recovery()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_lang    text := public._support_lang(auth.uid());
  v_ids     bigint[];
  v_session uuid;
  v_tz      text;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  perform public._settle_game(v_user);
  v_tz := public._user_tz(v_user);
  if (select count(*) from public.heart_events where user_id = v_user and reason = 'recovery_practice'
      and public._local_date(created_at, v_tz) = public._local_date(now(), v_tz))
     >= public._cfg_int('heart_recovery_daily_max', 5) then
    raise exception 'RECOVERY_LIMIT';
  end if;

  select array_agg(id) into v_ids from (
    select c.id from (
      -- 1º ejercicios fallados en los últimos 60 días, 2º de nodos completados, 3º del nivel actual
      select e.id, 0 as prio, random() as r from public.exercises e
      where e.status = 'approved' and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
        and exists (select 1 from public.exercise_attempts a where a.user_id = v_user and a.exercise_id = e.id
                    and not a.is_correct and a.created_at > now() - interval '60 days')
      union all
      select e.id, 1, random() from public.exercises e
      join public.user_node_progress p on p.node_id = e.node_id and p.user_id = v_user and p.status in ('completed', 'perfect')
      where e.status = 'approved' and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
      union all
      select e.id, 2, random() from public.exercises e
      where e.status = 'approved' and e.level = coalesce((select current_level from public.profiles where id = v_user), 'A2')
        and e.node_id is not null and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
    ) c
    join public.exercises x on x.id = c.id
    left join public.user_exercise_stats s on s.user_id = v_user and s.exercise_id = c.id
    where public._has_lang(x.i18n, v_lang)
    group by c.id
    order by min(c.prio) + case when max(s.last_seen_at) > now() - interval '20 hours' then 5 else 0 end, min(c.r)
    limit 6) t;
  if v_ids is null then raise exception 'Este contenido todavía no tiene ejercicios'; end if;

  insert into public.practice_sessions (user_id, exercise_ids, xp_per_correct, kind, competitive)
  values (v_user, v_ids, 1, 'heart_recovery', false)
  returning id into v_session;

  return json_build_object(
    'session_id', v_session,
    'xp_per_correct', 1,
    'kind', 'heart_recovery',
    'competitive', false,
    'exercises', (select json_agg(public._public_exercise(e) order by array_position(v_ids, e.id))
                  from public.exercises e where e.id = any (v_ids)));
end; $$;
revoke all on function public.start_heart_recovery() from public, anon;
grant execute on function public.start_heart_recovery() to authenticated;

-- Cuántos ejercicios quedan sin ver en un tema (para decidir si hace falta generar más), en su lengua
create or replace function public.get_topic_practice_status(p_topic_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'total', count(*),
      'generated', count(*) filter (where e.status = 'generated'),
      'unseen', count(*) filter (where not exists (
        select 1 from public.user_exercise_stats s
        where s.user_id = v_user and s.exercise_id = e.id and s.last_seen_at > now() - interval '14 days')))
    from public.exercises e
    where e.grammar_topic_id = p_topic_id and e.status in ('approved', 'generated')
      and e.type not in ('SPEAKING_SHORT', 'PRONUNCIATION') and public._has_lang(e.i18n, v_lang));
end; $$;
