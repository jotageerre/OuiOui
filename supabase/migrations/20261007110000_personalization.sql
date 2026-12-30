-- =====================================================================
-- OuiOui v6 · Personalización: objetivo, Home en una sola petición y escenarios recomendados
--  · get_home incluye el resumen del «Repaso de hoy» y el objetivo (sin peticiones extra en Home).
--  · Los escenarios de Conversation llevan etiquetas; los que encajan con el objetivo salen primero
--    y marcados como recomendados (la lista completa sigue disponible).
-- Idempotente; no borra datos.
-- =====================================================================

alter table public.conversation_scenarios add column if not exists tags text[] not null default '{}';
update public.conversation_scenarios s set tags = v.tags
from (values
  ('restaurant', array['restaurant', 'travel', 'social']),
  ('hotel', array['hotel', 'travel']),
  ('entretien', array['work', 'interview']),
  ('voyage', array['transport', 'travel']),
  ('universite', array['university', 'social', 'housing']),
  ('travail', array['work', 'meeting']),
  ('medecin', array['health', 'admin']),
  ('achats', array['shopping', 'travel'])
) as v(slug, tags)
where s.slug = v.slug;

create or replace function public.get_conversation_scenarios()
returns json language sql stable security definer set search_path = '' as $$
  with me as (select public._support_lang(auth.uid()) as lang,
                     public._goal_tags((select learning_goal from public.profiles where id = auth.uid())) as tags)
  select coalesce(json_agg(json_build_object(
    'id', s.id, 'slug', s.slug, 'title_fr', s.title_fr,
    'title_es', public._tr(s.i18n, 'title_es', s.title_es, me.lang), 'icon', s.icon,
    'user_role_es', public._tr(s.i18n, 'user_role_es', s.user_role_es, me.lang),
    'goal_es', public._tr(s.i18n, 'goal_es', s.goal_es, me.lang),
    'expressions', s.expressions,
    'recommended', s.tags && me.tags)
    order by (s.tags && me.tags) desc, s.position), '[]'::json)
  from public.conversation_scenarios s cross join me;
$$;

create or replace function public.get_home()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_streak record;
  v_levels json;
  v_level  text;
  v_plan   json;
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

  return json_build_object(
    'username', (select username from public.profiles where id = v_user),
    'xp', (select total_points from public.profiles where id = v_user),
    'streak', v_streak.current_streak,
    'best_streak', v_streak.best_streak,
    'current_level', v_level,
    'levels', v_levels,
    'review', public.get_review_counts(),
    'learning_goal', (select learning_goal from public.profiles where id = v_user),
    -- Resumen del «Repaso de hoy» (el detalle está en la pestaña Repasar)
    'review_plan', json_build_object('estimated_minutes', v_plan->'estimated_minutes', 'total_items', v_plan->'total_items',
                                     'sections', json_array_length(v_plan->'sections')),
    'writing', (select json_build_object('id', p.id, 'title', p.title, 'level', p.level)
                from public.writing_prompts p
                where p.level = v_level
                  and not exists (select 1 from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id
                                  and s.created_at > now() - interval '7 days')
                order by (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id), p.id
                limit 1),
    'speaking', (select json_build_object('id', p.id, 'prompt_fr', p.prompt_fr, 'kind', p.kind, 'level', p.level)
                 from public.speaking_prompts p
                 where p.level = v_level
                   and not exists (select 1 from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id
                                   and a.created_at > now() - interval '3 days')
                 order by (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id), p.id
                 limit 1),
    'weak_concepts', public._weak_concepts(v_user, 2));
end; $$;
