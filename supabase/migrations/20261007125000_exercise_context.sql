-- =====================================================================
-- OuiOui v6 · Ejercicios de misiones y de Français réel
-- Pertenecen a una misión o a un contenido (exercises.context), no a un nodo ni a un tema.
-- No entran en la selección adaptativa ni en los repasos generales: se hacen en su experiencia.
-- Idempotente; no borra datos.
-- =====================================================================
alter table public.exercises add column if not exists context text;
do $$ begin
  alter table public.exercises add constraint exercises_context_check check (context is null or context in ('mission', 'content'));
exception when duplicate_object then null; end $$;
alter table public.exercises drop constraint if exists exercises_check;
alter table public.exercises add constraint exercises_check
  check (node_id is not null or grammar_topic_id is not null or context is not null);

create or replace function public._review_candidates(p_user uuid, p_kind text, p_key text, p_size int)
returns bigint[] language sql stable security definer set search_path = '' as $$
  with lvl as (select coalesce(current_level, 'A2') as level from public.profiles where id = p_user)
  select array_agg(id) from (
    select a.id from public.exercises a
    left join public.user_exercise_stats s on s.user_id = p_user and s.exercise_id = a.id
    -- Solo lo que el alumno ya ha alcanzado: nodos empezados o bancos de su nivel (o anteriores)
    where a.status in ('approved', 'generated') and a.type not in ('SPEAKING_SHORT', 'PRONUNCIATION', 'WRITING_SHORT')
      and a.context is null   -- los ejercicios de misiones y Français réel no se adelantan en los repasos
      and public._has_lang(a.i18n, public._support_lang(p_user))
      and (exists (select 1 from public.user_node_progress up where up.user_id = p_user and up.node_id = a.node_id)
           or (a.node_id is null and a.level <= (select level from lvl)))
      and case p_kind
            when 'concept' then public._exercise_concept(a) = p_key
            when 'listening' then a.type in ('LISTEN_MULTIPLE_CHOICE', 'DICTATION')
            when 'skill' then public._exercise_skill(a) = p_key
            else false end
    order by case when s.last_seen_at > now() - interval '20 hours' then 1 else 0 end,
             case when s.exercise_id is null then 0 when s.last_correct = false then 1 when s.times_seen <= 2 then 2 else 3 end,
             random()
    limit least(greatest(p_size, 3), 8)) x;
$$;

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
      and e.context is null   -- misiones y Français réel tienen su propio recorrido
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
