-- =====================================================================
-- OuiOui v6 · Una consigna de Écrire / Parler por id (incluidas las de misiones y del laboratorio,
-- que no salen en las listas). Mismo formato que get_writing_prompts / get_speaking_prompts.
-- =====================================================================
create or replace function public.get_writing_prompt(p_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (select json_build_object(
      'id', p.id, 'slug', p.slug, 'level', p.level, 'title', public._tr(p.i18n, 'title', p.title, v_lang), 'task_fr', p.task_fr,
      'task_es', public._tr(p.i18n, 'task_es', p.task_es, v_lang),
      'context_es', public._tr(p.i18n, 'context_es', p.context_es, v_lang),
      'objectives', public._tra(p.i18n, 'objectives', p.objectives, v_lang), 'hint_words', p.hint_words, 'min_words', p.min_words,
      'max_words', p.max_words, 'text_type', p.text_type, 'node_id', p.node_id,
      'attempts', (select count(*) from public.writing_submissions s where s.user_id = v_user and s.prompt_id = p.id),
      'best_score', (select max(e.overall_score) from public.writing_evaluations e
                     join public.writing_submissions s on s.id = e.submission_id
                     where s.user_id = v_user and s.prompt_id = p.id))
    from public.writing_prompts p where p.id = p_id);
end; $$;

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
      'attempts', (select count(*) from public.speaking_attempts a where a.user_id = v_user and a.prompt_id = p.id))
    from public.speaking_prompts p where p.id = p_id);
end; $$;
revoke all on function public.get_writing_prompt(bigint), public.get_speaking_prompt(bigint) from public, anon;
grant execute on function public.get_writing_prompt(bigint), public.get_speaking_prompt(bigint) to authenticated;
