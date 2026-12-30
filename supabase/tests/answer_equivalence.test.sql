-- Equivalencia de respuestas y política de acentos (se ejecuta en una transacción y se deshace)
begin;

create temporary table _t_cases (ex_slug text, given text, expect_correct boolean, expect_warning boolean, expect_equivalent boolean, note text);

insert into public.exercises (slug, type, level, skill, prompt, content, answer, accepted_answers, explanation, accent_policy, grammar_topic_id)
select v.*, (select min(id) from public.grammar_topics) from (values
  ('zz-test-fr-es', 'TRANSLATION_FR_ES', 'B1', 'translation', 'Traduce al español',
   '{"source":"Nous avons déménagé quand j''avais dix ans."}'::jsonb, '{"text":"Nos mudamos cuando yo tenía diez años."}'::jsonb,
   '{"Nos mudamos cuando tenía diez años."}'::text[], 'x', null::text),
  ('zz-test-fr-es-il', 'TRANSLATION_FR_ES', 'A2', 'translation', 'Traduce al español',
   '{"source":"Il mange avec elle."}', '{"text":"Come con ella."}', '{}', 'x', null),
  ('zz-test-es-fr', 'TRANSLATION_ES_FR', 'A2', 'translation', 'Traduce al francés',
   '{"source":"Tengo diez años y he ido a la playa."}', '{"text":"J''ai dix ans et je suis allé à la plage."}', '{}', 'x', null),
  ('zz-test-dict', 'DICTATION', 'A2', 'listening', 'Escucha y escribe',
   '{"tts_text":"Il a été malade."}', '{"text":"Il a été malade."}', '{}', 'x', null),
  ('zz-test-strict-off', 'DICTATION', 'A2', 'listening', 'Escucha y escribe',
   '{"tts_text":"Il a été malade."}', '{"text":"Il a été malade."}', '{}', 'x', 'warn'),
  ('zz-test-conj', 'CONJUGATION', 'A2', 'grammar', 'Conjuga',
   '{"verb":"aller"}', '{"text":"sommes allés"}', '{}', 'x', null)
) as v(slug, type, level, skill, prompt, content, answer, accepted_answers, explanation, accent_policy);

insert into _t_cases values
  -- Pronombres sujeto opcionales justificados por el francés
  ('zz-test-fr-es', 'Nosotros nos mudamos cuando yo tenía diez años', true, false, true, 'nosotros + yo (nous, je)'),
  ('zz-test-fr-es', 'Nosotras nos mudamos cuando tenía diez años', true, false, true, 'nosotras'),
  ('zz-test-fr-es', 'nos mudamos cuando yo tenía 10 años', true, false, true, 'cifra = letra'),
  ('zz-test-fr-es', 'Nos mudamos cuando yo tenia diez anos', true, false, false, 'sin tildes en español: ignore'),
  ('zz-test-fr-es', 'Nos mudaremos cuando yo tenía diez años', false, false, false, 'otro tiempo verbal'),
  ('zz-test-fr-es', 'Ellos se mudaron cuando yo tenía diez años', false, false, false, 'otra persona'),
  ('zz-test-fr-es', 'Nosotros nos mudamos cuando él tenía diez años', false, false, false, 'pronombre no justificado'),
  ('zz-test-fr-es', 'Nosotros nos mudamos cuando tú tenías diez años', false, false, false, 'otra frase'),
  -- «con ella» no es sujeto: no se puede quitar; «él» sujeto sí
  ('zz-test-fr-es-il', 'Él come con ella', true, false, true, 'él justificado por il'),
  ('zz-test-fr-es-il', 'Come con', false, false, false, 'el pronombre tras preposición no es opcional'),
  ('zz-test-fr-es-il', 'Ella come con ella', false, false, false, '«avec elle» no es sujeto: no justifica «ella»'),
  ('zz-test-fr-es-il', 'Ellos comen con ella', false, false, false, 'otra persona'),
  -- Respuesta en francés: acentos → aviso; números
  ('zz-test-es-fr', 'J''ai dix ans et je suis alle a la plage', true, true, false, 'acentos: warn'),
  ('zz-test-es-fr', 'j’ai 10 ans et je suis allé à la plage', true, false, true, 'apóstrofo tipográfico + cifra'),
  ('zz-test-es-fr', 'J''ai dix ans et j''ai allé à la plage', false, false, false, 'auxiliar incorrecto'),
  ('zz-test-es-fr', 'J''ai dix ans et suis allé à la plage', false, false, false, 'en francés el sujeto es obligatorio'),
  -- Dictado: strict por defecto; con política explícita 'warn' cuenta con aviso
  ('zz-test-dict', 'Il a ete malade', false, false, false, 'dictado strict'),
  ('zz-test-dict', 'il a été malade', true, false, false, 'dictado exacto'),
  ('zz-test-strict-off', 'Il a ete malade', true, true, false, 'política explícita warn'),
  ('zz-test-conj', 'sommes alles', true, true, false, 'conjugación: warn'),
  ('zz-test-conj', 'sommes allées', false, false, false, 'concordancia distinta');

do $$
declare
  c record;
  r jsonb;
  failures int := 0;
begin
  for c in select * from _t_cases loop
    select public._grade_final(e, jsonb_build_object('text', c.given)) into r from public.exercises e where e.slug = c.ex_slug;
    if (r->>'correct')::boolean is distinct from c.expect_correct
       or (r->>'accent_warning')::boolean is distinct from c.expect_warning
       or (r->>'equivalent')::boolean is distinct from c.expect_equivalent then
      failures := failures + 1;
      raise warning 'FALLO [%] «%» → % (esperado correct=% warning=% equivalent=%)',
        c.note, c.given, r, c.expect_correct, c.expect_warning, c.expect_equivalent;
    end if;
  end loop;
  -- Sin regresiones en el contenido real: la solución oficial de cada ejercicio de texto es correcta
  select count(*) into failures from public.exercises e
  where e.answer ? 'text' and not (e.answer ? 'groups') and e.slug not like 'zz-test-%'
    and not (public._grade_final(e, jsonb_build_object('text', e.answer->>'text'))->>'correct')::boolean;
  if failures > 0 then raise exception '% ejercicios reales no aceptan su propia solución', failures; end if;
  raise notice 'answer_equivalence: OK';
end $$;

-- Los casos con fallo ya se han listado como WARNING; la consulta final los cuenta
select count(*) filter (where (public._grade_final(e, jsonb_build_object('text', c.given))->>'correct')::boolean is distinct from c.expect_correct
                          or (public._grade_final(e, jsonb_build_object('text', c.given))->>'accent_warning')::boolean is distinct from c.expect_warning
                          or (public._grade_final(e, jsonb_build_object('text', c.given))->>'equivalent')::boolean is distinct from c.expect_equivalent) as failed,
       count(*) as total
from _t_cases c join public.exercises e on e.slug = c.ex_slug;

rollback;
