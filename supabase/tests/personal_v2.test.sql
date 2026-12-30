-- =====================================================================
-- OuiOui · Test Iteración 11 · Favoris V2 y Mon carnet V2
--   FV1–FV6  deduplicación normalizada, búsqueda sin acentos y filtros, favorito → repaso SOLO explícito (y recordado),
--            traducción editable, reglas no repasables, RLS
--   C1–C9    corrección del carnet (motor de Écrire, simulado aquí como lo guarda evaluate-writing), Accepter /
--            Garder l'original con historial y fecha, sin evidencias de dominio, «Ajouter l'erreur au repaso»,
--            «Practicar esta corrección», no cuenta como texto de Écrire, RLS
-- Usuarios temporales y transacción con ROLLBACK.
-- =====================================================================
begin;

insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000c1201', 'authenticated', 'authenticated', 'c12-a@ouioui.invalid', '{"username":"Anaïs"}', now(), now()),
  ('00000000-0000-4000-8000-0000000c1202', 'authenticated', 'authenticated', 'c12-b@ouioui.invalid', '{"username":"Baptiste"}', now(), now());
update public.profiles set current_level = 'B1' where id = '00000000-0000-4000-8000-0000000c1201';
create temp table t_out (k text primary key, v jsonb) on commit drop;
grant select, insert, update on t_out to authenticated;

-- ------------------------------------------------------------------ FV · Favoris
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
do $$
declare r json; f json; v_cards int; v_card bigint := (select id from public.vocabulary_cards where owner_id is null and french is not null order by id limit 1);
begin
  -- FV1: la misma frase desde sitios distintos (mayúsculas, espacios, puntuación, apóstrofo curvo) = un favorito
  r := public.add_favorite('phrase', 'Je voudrais un café.', 'Querría un café.', null, null, 'conversation', 'conv:1');
  assert not (r->>'duplicate')::boolean, 'FV1: nuevo';
  r := public.add_favorite('example', 'je  voudrais un café !', null, null, null, 'grammar');
  assert (r->>'duplicate')::boolean, 'FV1: duplicado detectado: ' || r::text;
  perform public.add_favorite('phrase', 'JE VOUDRAIS UN CAFÉ', null, null, null, 'listening');
  perform public.add_favorite('phrase', 'C’est l’heure', null, null, null, 'dictation');
  perform public.add_favorite('phrase', 'c''est l''heure.', null, null, null, 'dictation');
  assert json_array_length(public.get_favorites('phrase')) = 2, 'FV1: dos frases: ' || public.get_favorites('phrase')::text;
  assert (select x->>'detail' from json_array_elements(public.get_favorites('phrase')) x where x->>'text_fr' like 'Je voudrais%') = 'Querría un café.',
    'FV1: se conserva el primer detalle';
  -- una palabra y una frase con el mismo texto no son duplicados (grupos distintos)
  perform public.add_favorite('word', 'le loyer', 'el alquiler', v_card, null, 'listening');
  perform public.add_favorite('phrase', 'Le loyer', 'El alquiler', null, null, 'conversation');
  assert json_array_length(public.get_favorites()) = 4, 'FV1: palabra ≠ frase';
  -- FV2: búsqueda sin acentos ni mayúsculas, filtros por origen
  assert json_array_length(public.get_favorites(null, 'CAFE')) = 1, 'FV2: búsqueda sin acentos';
  assert json_array_length(public.get_favorites(null, 'querría')) = 1, 'FV2: busca también en el detalle';
  assert json_array_length(public.get_favorites(null, null, 'dictation')) = 1, 'FV2: filtro por origen';
  assert json_array_length(public.get_favorites('example')) = 3, 'FV2: «ejemplo» filtra el grupo de frases (3)';
  -- FV3: guardar NO es repasar
  v_cards := (select count(*) from public.user_card_state where user_id = auth.uid()) + (select count(*) from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where d.owner_id = auth.uid());
  assert not exists (select 1 from json_array_elements(public.get_favorites()) x where (x->>'in_review')::boolean), 'FV3: nada en el repaso sin pedirlo';
  assert (select count(*) from public.user_card_state where user_id = auth.uid()) + (select count(*) from public.deck_cards dc join public.vocabulary_decks d on d.id = dc.deck_id where d.owner_id = auth.uid()) = v_cards, 'FV3: sin tarjetas nuevas';
  -- FV3: favorito → repaso explícito, y se recuerda al recargar
  select x into f from json_array_elements(public.get_favorites('phrase')) x where x->>'text_fr' like 'Je voudrais%';
  r := public.favorite_to_review((f->>'id')::bigint);
  assert (r->>'in_review')::boolean and r->>'card_id' is not null, 'FV3: frase al repaso: ' || r::text;
  assert (select (x->>'in_review')::boolean from json_array_elements(public.get_favorites('phrase')) x where x->>'text_fr' like 'Je voudrais%'),
    'FV3: al recargar sigue «en el repaso»';
  select x into f from json_array_elements(public.get_favorites('word')) x;
  r := public.favorite_to_review((f->>'id')::bigint);
  assert (r->>'card_id')::bigint = v_card and (r->>'in_review')::boolean, 'FV3: palabra del catálogo → su tarjeta';
  insert into t_out values ('fav_c', to_jsonb((select x->>'id' from json_array_elements(public.get_favorites('phrase')) x where x->>'text_fr' like 'C%')));
end $$;
do $$
declare r json; v_rule bigint; v_corr bigint; v_ch bigint := (select (v #>> '{}')::bigint from t_out where k = 'fav_c');
begin
  v_rule := (public.add_favorite('rule', 'Il faut que + subjonctif', null, null, null, 'feedback')->>'id')::bigint;
  v_corr := (public.add_favorite('correction', 'il faut que tu partes', 'il faut que tu pars', null, null, 'writing')->>'id')::bigint;
  begin
    perform public.favorite_to_review(v_rule);
    assert false, 'FV5: una regla no es una tarjeta';
  exception when raise_exception then assert sqlerrm = 'NOT_REVIEWABLE', sqlerrm;
  end;
  -- FV4: una corrección necesita traducción (su detalle es la forma errónea)
  begin
    perform public.favorite_to_review(v_corr);
    assert false, 'FV4: corrección sin traducción';
  exception when raise_exception then assert sqlerrm = 'TRANSLATION_REQUIRED', sqlerrm;
  end;
  r := public.favorite_to_review(v_corr, 'hace falta que te vayas');
  assert (r->>'in_review')::boolean, 'FV4: con traducción';
  -- FV4: frase sin traducción → se añade la traducción y después al repaso
  begin
    perform public.favorite_to_review(v_ch);
    assert false, 'FV4: frase sin traducción';
  exception when raise_exception then assert sqlerrm = 'TRANSLATION_REQUIRED', sqlerrm;
  end;
  perform public.update_favorite(v_ch, 'Es la hora');
  r := public.favorite_to_review(v_ch);
  assert (r->>'in_review')::boolean, 'FV4: traducción editada y al repaso';
  insert into t_out values ('fav_any', to_jsonb(v_ch));
end $$;
reset role;
-- FV6: RLS
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
do $$
declare v_f bigint := (select (v #>> '{}')::bigint from t_out where k = 'fav_any');
begin
  assert json_array_length(public.get_favorites()) = 0 and (select count(*) from public.favorites) = 0, 'FV6: invisibles';
  begin
    perform public.update_favorite(v_f, 'intrus');
    assert false, 'FV6: editar ajeno';
  exception when raise_exception then assert sqlerrm = 'Favorito no encontrado', sqlerrm;
  end;
  begin
    perform public.favorite_to_review(v_f);
    assert false, 'FV6: repasar ajeno';
  exception when raise_exception then assert sqlerrm = 'Favorito no encontrado', sqlerrm;
  end;
end $$;
reset role;

-- ------------------------------------------------------------------ C · Mon carnet V2
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
do $$
declare n json; c json; c2 json;
begin
  n := public.save_notebook_entry(null, 'Il faut que tu pars demain.', 'Hace falta que te vayas mañana.', null);
  c := public.request_notebook_correction((n->>'id')::bigint);
  assert c->>'status' = 'pending' and c->>'original' = 'Il faut que tu pars demain.', 'C1: pendiente: ' || c::text;
  c2 := public.request_notebook_correction((n->>'id')::bigint);
  assert c2->>'id' = c->>'id', 'C1: no se gasta otra corrección para el mismo texto';
  begin
    perform public.decide_notebook_correction((c->>'id')::uuid, 'accepted');
    assert false, 'C1: decidir antes de la corrección';
  exception when raise_exception then assert sqlerrm = 'CORRECTION_NOT_READY', sqlerrm;
  end;
  insert into t_out values ('entry', to_jsonb(n->>'id')), ('corr', to_jsonb(c->>'id')),
    ('ev0', to_jsonb((select count(*) from public.learning_evidence where user_id = auth.uid()))),
    ('ws0', to_jsonb((select count(*) from public.writing_submissions where user_id = auth.uid())));
  n := public.save_notebook_entry(null, 'Je suis content de te voir.', null, null);
  insert into t_out values ('entry2', to_jsonb(n->>'id')), ('corr2', to_jsonb(public.request_notebook_correction((n->>'id')::bigint)->>'id'));
end $$;
reset role;
-- C2: lo que guarda evaluate-writing en modo carnet (service_role)
update public.notebook_corrections set status = 'evaluated', suggestion = 'Il faut que tu partes demain.', model = 'test',
  feedback = 'Después de «il faut que» va subjuntivo.',
  errors = '[{"original": "tu pars", "correction": "tu partes", "explanation_es": "il faut que + subjuntivo", "concept": "subjonctif", "error_type": "conjugation"}]'
where id = (select (v #>> '{}')::uuid from t_out where k = 'corr');
update public.notebook_corrections set status = 'evaluated', suggestion = 'Je suis content de te voir', model = 'test', errors = '[]'
where id = (select (v #>> '{}')::uuid from t_out where k = 'corr2');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
do $$
declare v_c uuid := (select (v #>> '{}')::uuid from t_out where k = 'corr'); v_e bigint := (select (v #>> '{}')::bigint from t_out where k = 'entry');
  c json; nb json; r json; pv json; s json;
begin
  c := public.get_notebook_correction(v_c);
  assert c->>'suggestion' = 'Il faut que tu partes demain.' and json_array_length(c->'errors') = 1 and not (c->>'unchanged')::boolean, 'C2: Original / Suggestion / Explication';
  assert (public.get_notebook_correction((select (v #>> '{}')::uuid from t_out where k = 'corr2'))->>'unchanged')::boolean, 'C2: sin cambios (solo puntuación)';
  assert (select x->>'pending_correction' from json_array_elements(public.get_notebook()) x where (x->>'id')::bigint = v_e) = v_c::text, 'C2: corrección pendiente visible';
  -- C3: Accepter → la nota cambia y el original queda en el historial con fecha
  c := public.decide_notebook_correction(v_c, 'accepted');
  select x into nb from json_array_elements(public.get_notebook()) x where (x->>'id')::bigint = v_e;
  assert nb->>'text_fr' = 'Il faut que tu partes demain.', 'C3: versión aceptada';
  assert json_array_length(nb->'history') = 1 and nb->'history'->0->>'original' = 'Il faut que tu pars demain.'
     and nb->'history'->0->>'suggestion' = 'Il faut que tu partes demain.' and nb->'history'->0->>'decided_at' is not null, 'C3: original y aceptada con fecha';
  assert json_typeof(nb->'pending_correction') = 'null', 'C3: ya no está pendiente';
  begin
    perform public.decide_notebook_correction(v_c, 'kept');
    assert false, 'C3: decidir dos veces';
  exception when raise_exception then assert sqlerrm = 'CORRECTION_DECIDED', sqlerrm;
  end;
  -- C4: ni la corrección ni «Accepter» son evidencia de dominio; tampoco es un texto de Écrire
  assert (select count(*) from public.learning_evidence where user_id = auth.uid()) = (select (v #>> '{}')::int from t_out where k = 'ev0'), 'C4: sin evidencias';
  assert (select count(*) from public.writing_submissions where user_id = auth.uid()) = (select (v #>> '{}')::int from t_out where k = 'ws0'), 'C4: no es un texto de Écrire';
  -- C5: «Ajouter l'erreur au repaso» (explícito) → fallo real en la capa común
  r := public.notebook_correction_to_review(v_c);
  assert (r->>'added')::int = 1, 'C5: un error añadido';
  assert exists (select 1 from public.learning_evidence where user_id = auth.uid() and ref_table = 'notebook_corrections' and concept = 'subjonctif' and outcome = 0),
    'C5: evidencia de fallo';
  assert exists (select 1 from public.user_errors where user_id = auth.uid() and concept = 'subjonctif'), 'C5: error registrado';
  assert (public.notebook_correction_to_review(v_c)->>'added')::int = 0, 'C5: idempotente';
  assert (select count(*) from public.learning_evidence where user_id = auth.uid() and ref_table = 'notebook_corrections') = 1, 'C5: sin duplicados';
  -- C6: «Practicar esta corrección»
  pv := public.get_corrective_preview('carnet', v_c::text);
  assert exists (select 1 from json_array_elements(pv->'concepts') x where x->>'concept' = 'subjonctif'), 'C6: concepto: ' || pv::text;
  if (pv->>'available')::boolean then
    s := public.start_corrective_session('carnet', v_c::text);
    assert json_array_length(s->'exercises') >= 2, 'C6: mini sesión';
  end if;
  -- C7: Garder l'original
  c := public.decide_notebook_correction((select (v #>> '{}')::uuid from t_out where k = 'corr2'), 'kept');
  assert c->>'decision' = 'kept' and (select x->>'text_fr' from json_array_elements(public.get_notebook()) x
    where (x->>'id')::bigint = (select (v #>> '{}')::bigint from t_out where k = 'entry2')) = 'Je suis content de te voir.', 'C7: se guarda el original';
end $$;
reset role;
-- C8 / C9: RLS
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
do $$
declare v_c uuid := (select (v #>> '{}')::uuid from t_out where k = 'corr'); v_e bigint := (select (v #>> '{}')::bigint from t_out where k = 'entry');
begin
  assert (select count(*) from public.notebook_corrections) = 0, 'C8: RLS de correcciones';
  begin
    perform public.get_notebook_correction(v_c);
    assert false, 'C8: corrección ajena';
  exception when raise_exception then assert sqlerrm = 'Corrección no encontrada', sqlerrm;
  end;
  begin
    perform public.request_notebook_correction(v_e);
    assert false, 'C8: pedir corrección de una nota ajena';
  exception when raise_exception then assert sqlerrm = 'Entrada no encontrada', sqlerrm;
  end;
  begin
    perform public.notebook_correction_to_review(v_c);
    assert false, 'C8: repaso ajeno';
  exception when raise_exception then assert sqlerrm = 'Corrección no encontrada', sqlerrm;
  end;
  begin
    perform public.start_corrective_session('carnet', v_c::text);
    assert false, 'C8: práctica con corrección ajena';
  exception when raise_exception then null;
  end;
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'public.request_notebook_correction(bigint)', 'execute'), 'C9: anon';
  assert not has_function_privilege('authenticated', 'public._fav_norm(text)', 'execute'), 'C9: interna';
end $$;

select 'PERSONAL V2 TESTS PASSED' as result;
rollback;
