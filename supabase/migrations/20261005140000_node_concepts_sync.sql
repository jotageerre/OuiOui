-- =====================================================================
-- OuiOui v5 · Conceptos de cada nodo siempre al día
-- lesson_nodes.concepts (lo usa la selección adaptativa) se recalcula al
-- añadir o cambiar ejercicios, también cuando se regenera el currículo.
-- Idempotente; no toca progreso.
-- =====================================================================
create or replace function public._refresh_node_concepts(p_node bigint)
returns void language sql security definer set search_path = '' as $$
  update public.lesson_nodes n set concepts = coalesce((
    select array_agg(distinct c order by c) from (
      select public._exercise_concept(e) as c from public.exercises e where e.node_id = n.id) x where c is not null), '{}')
  where n.id = p_node;
$$;

create or replace function public._exercise_node_concepts_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.node_id is not null then perform public._refresh_node_concepts(new.node_id); end if;
  if tg_op = 'UPDATE' and old.node_id is distinct from new.node_id and old.node_id is not null then
    perform public._refresh_node_concepts(old.node_id);
  end if;
  return null;
end; $$;
drop trigger if exists exercises_node_concepts on public.exercises;
create trigger exercises_node_concepts after insert or update of node_id, concept, grammar_topic_id, skill on public.exercises
  for each row execute function public._exercise_node_concepts_trg();
revoke all on function public._refresh_node_concepts(bigint), public._exercise_node_concepts_trg() from public, anon, authenticated;

select public._refresh_node_concepts(id) from public.lesson_nodes;
