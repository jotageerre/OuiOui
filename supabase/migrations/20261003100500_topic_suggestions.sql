-- =====================================================================
-- OuiOui · Migración 009: sugerencias de temas de vocabulario
--
-- "Recomendado para ti" se resuelve con SQL (sin IA): temas de la unidad
-- actual y de las siguientes, más las sugerencias de Grok ya cacheadas para
-- esa unidad. La app solo llama a la Edge Function suggest-topics cuando no
-- hay caché fresca (≤ 14 días), y como mucho una vez por sesión.
-- =====================================================================

-- Unidad actual de un nivel: la del siguiente nodo recomendado (o la última)
create or replace function public._current_unit(p_user uuid, p_level text)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select json_build_object('id', u.id, 'slug', u.slug, 'title', u.title, 'position', u.position)
     from public._path_nodes(p_user, p_level) pn
     join public.lesson_nodes n on n.id = pn.node_id
     join public.course_units u on u.id = n.unit_id
     where pn.status in ('available', 'in_progress') order by pn.rn limit 1),
    (select json_build_object('id', u.id, 'slug', u.slug, 'title', u.title, 'position', u.position)
     from public.course_units u join public.course_sections s on s.id = u.section_id
     where s.level = p_level and exists (select 1 from public.lesson_nodes n where n.unit_id = u.id)
     order by s.position desc, u.position desc limit 1));
$$;

create or replace function public.get_topic_suggestions(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_level text;
  v_unit  json;
  v_ai    public.ai_topic_suggestions;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_level := coalesce(p_level, (select current_level from public.profiles where id = v_user), 'A2');
  if v_level not in ('A2', 'B1', 'B2') then raise exception 'Nivel no válido'; end if;
  v_unit := public._current_unit(v_user, v_level);
  select * into v_ai from public.ai_topic_suggestions where level = v_level and context_key = v_unit->>'slug';

  return json_build_object(
    'level', v_level,
    'unit', v_unit,
    -- Temas curados de la unidad actual y las dos siguientes que tengan sugerencias
    'curated', coalesce((
      select json_agg(t order by ord) from (
        select x as t, row_number() over () as ord
        from (
          select u.vocab_topics
          from public.course_units u join public.course_sections s on s.id = u.section_id
          where s.level = v_level and jsonb_array_length(u.vocab_topics) > 0
            and (s.position, u.position) >= (
              select s2.position, u2.position from public.course_units u2
              join public.course_sections s2 on s2.id = u2.section_id
              where u2.id = (v_unit->>'id')::bigint)
          order by s.position, u.position limit 3
        ) units, jsonb_array_elements(units.vocab_topics) x
      ) q
      where not exists (select 1 from public.vocabulary_decks d
                        where d.owner_id = v_user and d.topic_norm = public._normalize_topic(q.t->>'fr'))
    ), '[]'::json),
    'ai', case when v_ai.id is null then null else v_ai.suggestions end,
    'ai_fresh', v_ai.id is not null and v_ai.created_at > now() - interval '14 days',
    -- Temas que ya tiene (para no repetirlos)
    'studied', coalesce((select json_agg(distinct d.topic) from public.vocabulary_decks d where d.owner_id = v_user), '[]'::json)
  );
end; $$;

revoke execute on function public._current_unit(uuid, text) from public, anon, authenticated;
grant execute on function public._current_unit(uuid, text) to service_role;
revoke execute on function public.get_topic_suggestions(text) from public, anon;
grant execute on function public.get_topic_suggestions(text) to authenticated;
