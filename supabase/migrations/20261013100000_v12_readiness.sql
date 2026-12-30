-- =====================================================================
-- OuiOui · Production readiness (2026-10-10)
-- 1. Estadísticas de uso ANÓNIMAS (analítica de producto, distinta de learning_evidence, que es dato pedagógico):
--    product_events NO guarda usuario, email, dispositivo ni contenido; solo el evento, propiedades de una lista
--    cerrada (nombres de ruta, tipos, recuentos), plataforma, versión y fecha. El abuso se limita con una cuota por
--    usuario y hora en una tabla aparte (product_event_quota) que se borra a los 2 días. Retención: 13 meses.
-- 2. export_my_data(): todo lo del alumno que llama (perfil, progreso, evidencias, favoritos, carnet, vocabulario
--    personal, textos, transcripciones, DELF…), sin secretos ni datos de otras personas.
-- 3. Higiene: dos funciones internas puras dejan de ser ejecutables por anon.
-- No toca ninguna RPC central. Idempotente. No borra datos.
-- @expect-change: _goal_tags
-- @expect-change: _uuid_or_null
-- =====================================================================
begin;

-- ------------------------------------------------------------------ 1. estadísticas anónimas
create table if not exists public.product_events (
  id          bigint generated always as identity primary key,
  event       text not null check (event in (
    'app_opened', 'screen_viewed', 'route_not_found', 'home_loaded',
    'lesson_started', 'lesson_completed', 'lesson_abandoned', 'review_started', 'review_completed',
    'delf_started', 'delf_completed', 'scenario_started', 'scenario_completed',
    'writing_submitted', 'speaking_submitted', 'data_exported',
    'auth_error', 'network_error', 'app_error')),
  props       jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 1024),
  platform    text check (platform in ('android', 'ios', 'web')),
  app_version text check (char_length(app_version) <= 32),
  created_at  timestamptz not null default now()
);
create index if not exists product_events_time on public.product_events (created_at desc);
create index if not exists product_events_event on public.product_events (event, created_at desc);
alter table public.product_events enable row level security;   -- sin políticas: nadie lo lee desde la app
revoke all on public.product_events from anon, authenticated;

create table if not exists public.product_event_quota (
  user_id uuid not null references public.profiles(id) on delete cascade,
  hour    timestamptz not null,
  n       int not null default 0,
  primary key (user_id, hour)
);
alter table public.product_event_quota enable row level security;
revoke all on public.product_event_quota from anon, authenticated;

/**
 * Recibe un lote de eventos ya saneados en la app y los guarda SIN identificar a nadie. Se vuelve a validar aquí:
 * nombre de la lista, propiedades planas (texto ≤ 80, número o booleano), ningún nombre de campo sensible, ≤ 8
 * propiedades, ≤ 50 eventos por llamada y ≤ 600 por usuario y hora. Lo que no cumple se descarta en silencio.
 */
create or replace function public.track_events(p_events jsonb, p_platform text default null, p_version text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_hour timestamptz := date_trunc('hour', now());
  v_used int;
  e jsonb;
  v_ok int := 0;
  v_props jsonb;
  v_bad boolean;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  if jsonb_typeof(p_events) <> 'array' then raise exception 'Formato no válido'; end if;
  select n into v_used from public.product_event_quota where user_id = v_user and hour = v_hour;
  if coalesce(v_used, 0) >= 600 then return json_build_object('accepted', 0, 'quota', true); end if;
  for e in select x from jsonb_array_elements(p_events) with ordinality t(x, i) where i <= 50 loop
    v_props := coalesce(e->'props', '{}'::jsonb);
    continue when jsonb_typeof(v_props) <> 'object';
    select exists (select 1 from jsonb_each(v_props) kv
                   where kv.key ~* '(email|password|token|transcript|writing_text|answer|username|phone|address)'
                      or jsonb_typeof(kv.value) not in ('string', 'number', 'boolean')
                      or (jsonb_typeof(kv.value) = 'string' and char_length(kv.value #>> '{}') > 80))
           or (select count(*) from jsonb_object_keys(v_props)) > 8
      into v_bad;
    continue when v_bad;
    begin
      insert into public.product_events (event, props, platform, app_version)
      values (e->>'event', v_props, case when p_platform in ('android', 'ios', 'web') then p_platform end, left(p_version, 32));
      v_ok := v_ok + 1;
    exception when check_violation then null;   -- evento desconocido o propiedades demasiado grandes
    end;
  end loop;
  insert into public.product_event_quota (user_id, hour, n) values (v_user, v_hour, v_ok)
  on conflict (user_id, hour) do update set n = public.product_event_quota.n + excluded.n;
  return json_build_object('accepted', v_ok);
end; $$;
revoke all on function public.track_events(jsonb, text, text) from public, anon;
grant execute on function public.track_events(jsonb, text, text) to authenticated;

-- Retención: igual que 20261004170000_privacy_security.sql + estadísticas (13 meses) y cuotas (2 días)
create or replace function public._purge_old_records()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.security_events where created_at < now() - interval '90 days';
  update public.ai_generations set user_id = null, input = null, topic = null
  where created_at < now() - interval '180 days' and (user_id is not null or input is not null or topic is not null);
  delete from public.conversation_messages m using public.conversations c
  where c.id = m.conversation_id and c.created_at < now() - interval '365 days';
  delete from public.content_reports where status <> 'open' and created_at < now() - interval '365 days';
  delete from public.product_events where created_at < now() - interval '13 months';
  delete from public.product_event_quota where hour < now() - interval '2 days';
end; $$;
revoke all on function public._purge_old_records() from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. exportar mis datos
/** Todos los datos del alumno que llama, legibles (JSON). Nada de otras personas ni secretos (tokens, claves). */
create or replace function public.export_my_data()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return json_build_object(
    'format', 'ouioui-export-1',
    'exported_at', now(),
    'account', (select json_build_object('email', u.email, 'created_at', u.created_at) from auth.users u where u.id = v_user),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p where p.id = v_user),
    'game', (select to_jsonb(g) - 'user_id' from public.user_game_state g where g.user_id = v_user),
    'path_progress', (select coalesce(json_agg(json_build_object('node', n.slug, 'status', x.status, 'best_score', x.best_score,
                        'mastery', x.mastery, 'attempts', x.attempts, 'first_completed_at', x.first_completed_at)), '[]')
                      from public.user_node_progress x join public.lesson_nodes n on n.id = x.node_id where x.user_id = v_user),
    'learning_evidence', (select coalesce(json_agg(json_build_object('at', e.occurred_at, 'source', e.source, 'skill', e.skill,
                            'concept', e.concept, 'outcome', e.outcome, 'weight', e.weight) order by e.occurred_at), '[]')
                          from public.learning_evidence e where e.user_id = v_user),
    'mistakes', (select coalesce(json_agg(to_jsonb(x) - 'user_id'), '[]') from public.user_errors x where x.user_id = v_user),
    'concept_mastery', (select coalesce(json_agg(to_jsonb(x) - 'user_id'), '[]') from public.user_skill_mastery x where x.user_id = v_user),
    'vocabulary_reviews', (select coalesce(json_agg(json_build_object('word', c.french, 'state', to_jsonb(s) - 'user_id' - 'card_id')), '[]')
                           from public.user_card_state s join public.vocabulary_cards c on c.id = s.card_id where s.user_id = v_user),
    'personal_vocabulary', (select coalesce(json_agg(json_build_object('french', c.french, 'meaning', c.spanish, 'example', c.example_fr,
                              'created_at', c.created_at)), '[]') from public.vocabulary_cards c where c.owner_id = v_user),
    'favorites', (select coalesce(json_agg(json_build_object('kind', f.kind, 'text', f.text_fr, 'detail', f.detail, 'source', f.source,
                    'created_at', f.created_at)), '[]') from public.favorites f where f.user_id = v_user),
    'notebook', (select coalesce(json_agg(json_build_object('text', n.text_fr, 'translation', n.translation, 'note', n.note,
                   'created_at', n.created_at, 'updated_at', n.updated_at,
                   'corrections', (select coalesce(json_agg(json_build_object('original', c.original_text, 'suggestion', c.suggestion,
                                     'decision', c.decision, 'decided_at', c.decided_at)), '[]')
                                   from public.notebook_corrections c where c.entry_id = n.id))), '[]')
                 from public.notebook_entries n where n.user_id = v_user),
    'writing', (select coalesce(json_agg(json_build_object('prompt', w.slug, 'text', s.text, 'words', s.word_count, 'created_at', s.created_at,
                  'score', ev.overall_score, 'corrected_text', ev.result->>'corrected_text')), '[]')
                from public.writing_submissions s join public.writing_prompts w on w.id = s.prompt_id
                left join public.writing_evaluations ev on ev.submission_id = s.id where s.user_id = v_user),
    'speaking', (select coalesce(json_agg(json_build_object('prompt', p.slug, 'transcript', a.transcript, 'duration_s', a.duration_s,
                   'created_at', a.created_at, 'feedback', a.evaluation->>'task_feedback_es')), '[]')
                 from public.speaking_attempts a join public.speaking_prompts p on p.id = a.prompt_id where a.user_id = v_user),
    'conversations', (select coalesce(json_agg(json_build_object('created_at', c.created_at, 'summary', c.summary,
                        'messages', (select coalesce(json_agg(json_build_object('role', m.role, 'text', m.content, 'at', m.created_at) order by m.created_at), '[]')
                                     from public.conversation_messages m where m.conversation_id = c.id))), '[]')
                      from public.conversations c where c.user_id = v_user),
    'delf', (select coalesce(json_agg(json_build_object('exam', e.slug, 'mode', a.mode, 'status', a.status, 'started_at', a.started_at,
               'finished_at', a.finished_at, 'result', a.result)), '[]')
             from public.delf_attempts a join public.delf_exams e on e.id = a.exam_id where a.user_id = v_user),
    'missions', (select coalesce(json_agg(json_build_object('mission', m.slug, 'status', x.status, 'context', x.context,
                   'completed_at', x.completed_at)), '[]')
                 from public.mission_progress x join public.missions m on m.id = x.mission_id where x.user_id = v_user),
    'weekly_plans', (select coalesce(json_agg(json_build_object('week_start', w.week_start, 'items', w.items)), '[]')
                     from public.weekly_plans w where w.user_id = v_user),
    'achievements', (select coalesce(json_agg(json_build_object('achievement', a.title, 'at', ua.unlocked_at)), '[]')
                     from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id where ua.user_id = v_user));
end; $$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- ------------------------------------------------------------------ 3. higiene: funciones internas sin anon
revoke all on function public._goal_tags(text) from public, anon;
revoke all on function public._uuid_or_null(text) from public, anon;

commit;
