-- =====================================================================
-- OuiOui · Iteración 11 · DELF → plan semanal
-- Con objetivo DELF y tiempo disponible, el plan semanal (el de siempre: _budget_items → _plan_progress) usa el
-- historial DELF del nivel objetivo (exámenes blancos; si no hay, entrenamientos). Reglas fijas, sin IA:
--   1. PRUEBA MÁS FLOJA: si la última nota de una prueba es < 12,5 / 25, esa prueba recibe +10 puntos del reparto
--      (salen de los conceptos, que nunca bajan del 15 %). Compréhension orale → escucha · Production écrite → Écrire ·
--      Production orale → Parler · Compréhension écrite → misiones / escenarios (lectura en contexto).
--   2. LO QUE MEJORA PIERDE PRIORIDAD: una prueba con tendencia «up» (≥ 3 notas, _delf_trend) cede 5 puntos a la más
--      floja (p. ej. si Production écrite mejora, se prioriza menos Écrire).
--   3. FECHA: con el examen a 4 semanas o menos, el examen blanco entra en el plan desde 90 min/semana (antes: 12 semanas
--      y 150 min).
-- Cada objetivo afectado lleva `reason` (delf_weakest / delf_improving) para explicarlo en la app. El plan de una semana
-- no cambia a mitad de semana por un examen nuevo (estabilidad): lo usa el plan de la semana siguiente.
-- No cambia ninguna firma. Idempotente. No borra datos.
-- =====================================================================
begin;

/** Señal DELF del alumno en su nivel objetivo: última nota por prueba, la más floja y las tendencias. */
create or replace function public._delf_plan_signal(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_level text := (select goal_level from public.profiles where id = p_user);
  v_mode  text;
  v_last  jsonb;
  v_trend jsonb := '{}'::jsonb;
  p text; v_weak text; v_min numeric;
begin
  if v_level is null then return null; end if;
  -- examen blanco si hay; si no, entrenamiento (comparables solo entre sí)
  select a.mode into v_mode from public.delf_attempts a join public.delf_exams e on e.id = a.exam_id
  where a.user_id = p_user and a.status = 'finished' and e.level = v_level and a.result ? 'scores'
  order by (a.mode = 'mock') desc, a.finished_at desc limit 1;
  if v_mode is null then return null; end if;
  select a.result->'scores' into v_last from public.delf_attempts a join public.delf_exams e on e.id = a.exam_id
  where a.user_id = p_user and a.status = 'finished' and e.level = v_level and a.mode = v_mode order by a.finished_at desc limit 1;
  foreach p in array array['listening', 'reading', 'writing', 'speaking'] loop
    v_trend := v_trend || jsonb_build_object(p, public._delf_trend(array(
      select (a.result->'scores'->>p)::numeric from public.delf_attempts a join public.delf_exams e on e.id = a.exam_id
      where a.user_id = p_user and a.status = 'finished' and e.level = v_level and a.mode = v_mode and a.result->'scores'->>p is not null
      order by a.finished_at))->>'trend');
    if (v_last->>p) is not null and (v_min is null or (v_last->>p)::numeric < v_min) then
      v_min := (v_last->>p)::numeric; v_weak := p;
    end if;
  end loop;
  return jsonb_build_object('level', v_level, 'mode', v_mode, 'scores', v_last, 'weakest', v_weak, 'weakest_score', v_min, 'trends', v_trend);
end; $$;
revoke all on function public._delf_plan_signal(uuid) from public, anon, authenticated;

-- Igual que 20261011140000_v10_personalization.sql salvo los bloques marcados «DELF (v11)».
create or replace function public._budget_items(p_user uuid, p_week_end timestamptz, p_budget int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p        public.profiles;
  sh       jsonb;
  c int; f int; l int; s int; w int; m int;
  v_due    int;
  v_card_s numeric;
  v_need   int;
  v_items  jsonb := '[]'::jsonb;
  v_conc   text[];
  v_pri    numeric[];
  v_sessions int; v_n int; i int;
  sk       record;
  v_delf   boolean;
  v_sig    jsonb;
  v_weak   text; v_up text[] := '{}'; v_give int; pt text;
  it       jsonb; v_out jsonb := '[]'::jsonb;
  v_kind_of jsonb := '{"listening": "listening", "writing": "writing", "speaking": "speaking", "reading": "mission"}';
begin
  select * into p from public.profiles where id = p_user;
  sh := case
    when p.learning_goal in ('travel', 'living', 'relationships', 'culture') then '[25, 20, 20, 20, 10, 5]'::jsonb
    when p.learning_goal in ('studies', 'work') then '[25, 20, 15, 15, 20, 5]'::jsonb
    when p.learning_goal = 'delf' then '[25, 15, 20, 15, 20, 5]'::jsonb
    else '[30, 20, 15, 15, 15, 5]'::jsonb end;
  c := (sh->>0)::int; f := (sh->>1)::int; l := (sh->>2)::int; s := (sh->>3)::int; w := (sh->>4)::int; m := (sh->>5)::int;
  for sk in select skill from public._skill_scores(p_user) where sufficient and score < 60 and skill in ('listening', 'speaking', 'writing') loop
    exit when c <= 15;
    c := c - 5;
    if sk.skill = 'listening' then l := l + 5; elsif sk.skill = 'speaking' then s := s + 5; else w := w + 5; end if;
  end loop;

  -- DELF (v11): reglas 1 y 2 sobre el reparto (puntos porcentuales)
  if p.learning_goal = 'delf' then
    v_sig := public._delf_plan_signal(p_user);
    if v_sig is not null and (v_sig->>'weakest_score')::numeric < 12.5 then
      v_weak := v_sig->>'weakest';
      v_give := least(10, greatest(c - 15, 0));
      c := c - v_give;
      case v_weak when 'listening' then l := l + v_give; when 'writing' then w := w + v_give;
                  when 'speaking' then s := s + v_give; else m := m + v_give; end case;
    end if;
    if v_sig is not null then
      foreach pt in array array['listening', 'writing', 'speaking', 'reading'] loop
        continue when pt = coalesce(v_weak, '') or v_sig->'trends'->>pt is distinct from 'up';
        -- cede 5 puntos (si tiene) a la prueba más floja o, si no hay, a los conceptos
        v_give := case pt when 'listening' then least(5, greatest(l - 5, 0)) when 'writing' then least(5, greatest(w - 5, 0))
                          when 'speaking' then least(5, greatest(s - 5, 0)) else least(5, greatest(m - 0, 0)) end;
        continue when v_give = 0;
        case pt when 'listening' then l := l - v_give; when 'writing' then w := w - v_give;
                when 'speaking' then s := s - v_give; else m := m - v_give; end case;
        case coalesce(v_weak, '') when 'listening' then l := l + v_give; when 'writing' then w := w + v_give;
             when 'speaking' then s := s + v_give; when 'reading' then m := m + v_give; else c := c + v_give; end case;
        v_up := v_up || pt;
      end loop;
    end if;
  end if;

  -- porcentajes → minutos
  c := round(p_budget * c / 100.0); f := round(p_budget * f / 100.0); l := round(p_budget * l / 100.0);
  s := round(p_budget * s / 100.0); w := round(p_budget * w / 100.0); m := round(p_budget * m / 100.0);

  -- FSRS: no más de lo que piden las tarjetas que vencen esta semana
  select coalesce(percentile_cont(0.5) within group (order by duration_ms) / 1000.0, 15) into v_card_s
  from (select duration_ms from public.card_review_logs where user_id = p_user and duration_ms between 1000 and 120000
        order by reviewed_at desc limit 200) d;
  select count(*) into v_due from public.user_card_state us
  where us.user_id = p_user and us.due < p_week_end
    and exists (select 1 from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where dc.card_id = us.card_id and d.owner_id = p_user);
  v_need := ceil(v_due * v_card_s / 60.0);
  if v_due > 0 and v_need < f then c := c + (f - v_need); f := v_need; end if;

  -- DELF cercano: un examen blanco (DELF v11, regla 3: a 4 semanas o menos, desde 90 min)
  v_delf := p.learning_goal = 'delf' and p.goal_target_date is not null
            and ((p.goal_target_date <= current_date + 84 and p_budget >= 150) or (p.goal_target_date <= current_date + 28 and p_budget >= 90));
  if v_delf then c := greatest(c - 40, 0); m := greatest(m - 5, 0); end if;

  -- Conceptos con errores activos y ejercicios suficientes, por prioridad
  select array_agg(x.concept order by x.priority desc), array_agg(x.priority order by x.priority desc) into v_conc, v_pri
  from (select st.concept, st.priority from public._concept_state(p_user) st
        join public._practice_counts(p_user) pc on pc.concept = st.concept and pc.n >= 3
        where st.status not in ('mastered', 'clean') and st.active_errors >= 1 order by st.priority desc limit 4) x;
  if v_conc is null and c > 0 then
    l := l + c / 3; s := s + c / 3; w := w + (c - 2 * (c / 3)); c := 0;
  end if;
  if c > 0 then
    v_sessions := greatest(1, round(c / 5.0)::int);
    v_n := least(cardinality(v_conc), v_sessions);
    for i in 1 .. v_n loop
      v_items := v_items || jsonb_build_object('kind', 'concept', 'key', v_conc[i],
        'target', least(4, greatest(1, (v_sessions / v_n) + case when i <= v_sessions % v_n then 1 else 0 end)));
    end loop;
  end if;
  if v_due > 0 and f > 0 then
    v_items := v_items || jsonb_build_object('kind', 'vocabulary', 'target', least(v_due, greatest(1, floor(f * 60 / v_card_s)::int), 500));
  elsif f >= 5 then
    v_items := v_items || jsonb_build_object('kind', 'vocabulary', 'target', least(greatest(1, floor(f * 60 / v_card_s)::int), 200));
  end if;
  if l >= 4 then v_items := v_items || jsonb_build_object('kind', 'listening', 'target', greatest(1, round(l / 5.0)::int)); end if;
  if w < 8 then s := s + w; w := 0; end if;
  if s >= 4 then v_items := v_items || jsonb_build_object('kind', 'speaking', 'target', greatest(1, round(s / 4.0)::int)); end if;
  if w >= 8 then v_items := v_items || jsonb_build_object('kind', 'writing', 'target', greatest(1, round(w / 15.0)::int)); end if;
  if m >= 8 then v_items := v_items || jsonb_build_object('kind', 'mission', 'target', 1); end if;
  if v_delf then v_items := v_items || jsonb_build_object('kind', 'delf', 'target', 1, 'level', p.goal_level); end if;

  -- DELF (v11): el porqué de cada objetivo afectado (lo enseña la app)
  if v_weak is null and cardinality(v_up) = 0 then return v_items; end if;
  for it in select * from jsonb_array_elements(v_items) loop
    if v_weak is not null and it->>'kind' = v_kind_of->>v_weak then
      it := it || jsonb_build_object('reason', 'delf_weakest', 'delf_part', v_weak, 'delf_score', (v_sig->>'weakest_score')::numeric);
    elsif exists (select 1 from unnest(v_up) u where v_kind_of->>u = it->>'kind') then
      it := it || jsonb_build_object('reason', 'delf_improving',
                                     'delf_part', (select u from unnest(v_up) u where v_kind_of->>u = it->>'kind' limit 1));
    end if;
    v_out := v_out || jsonb_build_array(it);
  end loop;
  return v_out;
end; $$;
revoke all on function public._budget_items(uuid, timestamptz, int) from public, anon, authenticated;

commit;
