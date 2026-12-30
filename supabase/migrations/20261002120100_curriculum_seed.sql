-- =====================================================================
-- OuiOui · Migración 002: currículo curado (GENERADO, no editar a mano)
-- Fuente: supabase/content/curriculum.mjs
-- Regenerar: node scripts/build-curriculum-sql.mjs
-- Idempotente: upsert por slug; no borra contenido ni progreso.
-- =====================================================================
begin;

-- Temas de gramática
insert into public.grammar_topics (slug, level, title, summary, rule, examples, exceptions, common_mistakes, legacy_grammar_section_id)
values ('a2-pronominaux', 'A2', 'Los verbos pronominales', 'Los verbos pronominales llevan un pronombre reflexivo que se refiere al sujeto, igual que «levantarse» o «llamarse» en español.', 'El pronombre cambia según el sujeto: je me, tu te, il/elle/on se, nous nous, vous vous, ils/elles se. Delante de vocal o h muda: me → m'', te → t'', se → s''. En negativo, ne… pas rodea el pronombre y el verbo: je ne me lève pas.', '[{"fr":"Je me lève à sept heures.","es":"Me levanto a las siete."},{"fr":"Tu t''appelles comment ?","es":"¿Cómo te llamas?"},{"fr":"Nous nous couchons tard le samedi.","es":"Nos acostamos tarde los sábados."},{"fr":"Elle ne se réveille pas facilement.","es":"No se despierta fácilmente."}]'::jsonb, '["Algunos verbos son pronominales en francés pero no en español: se promener (pasear), se dépêcher (darse prisa).","Con partes del cuerpo se usa el artículo, no el posesivo: je me lave les mains (me lavo las manos)."]'::jsonb, '[{"wrong":"Je lève à sept heures.","right":"Je me lève à sept heures.","note":"Sin «me», lever significa levantar algo, no levantarse."},{"wrong":"Je me appelle Paul.","right":"Je m''appelle Paul.","note":"Delante de vocal, me se apostrofa: m''."},{"wrong":"Je ne lève me pas.","right":"Je ne me lève pas.","note":"El pronombre va pegado al verbo, dentro de ne… pas."}]'::jsonb, (select gs.id from public.grammar_sections gs where gs.title = 'Los verbos pronominales' order by gs.id limit 1))
on conflict (slug) do update set level = excluded.level, title = excluded.title, summary = excluded.summary, rule = excluded.rule,
  examples = excluded.examples, exceptions = excluded.exceptions, common_mistakes = excluded.common_mistakes,
  legacy_grammar_section_id = excluded.legacy_grammar_section_id;
insert into public.grammar_topics (slug, level, title, summary, rule, examples, exceptions, common_mistakes, legacy_grammar_section_id)
values ('a2-possessifs', 'A2', 'Los adjetivos posesivos', 'Los posesivos concuerdan con la cosa poseída, no con el poseedor. A diferencia del español, distinguen masculino y femenino en singular.', 'mon / ma / mes (mi, mis) · ton / ta / tes (tu, tus) · son / sa / ses (su, sus de él o de ella) · notre / nos (nuestro/a, nuestros/as) · votre / vos (vuestro/a, su de usted) · leur / leurs (su, sus de ellos). Delante de un sustantivo femenino que empieza por vocal o h muda se usa mon, ton, son: mon amie.', '[{"fr":"Mon frère s''appelle Paul.","es":"Mi hermano se llama Paul."},{"fr":"Sa sœur habite à Nice.","es":"Su hermana vive en Niza."},{"fr":"Nos parents sont à la retraite.","es":"Nuestros padres están jubilados."},{"fr":"Mon amie Léa est professeure.","es":"Mi amiga Léa es profesora."}]'::jsonb, '["Delante de vocal o h muda: mon amie, ton école, son histoire, aunque sean femeninos.","Son / sa / ses no indican si el poseedor es hombre o mujer: sa mère puede ser la madre de él o de ella."]'::jsonb, '[{"wrong":"Ma amie","right":"Mon amie","note":"Delante de vocal se usa mon aunque el sustantivo sea femenino."},{"wrong":"Il aime sa père.","right":"Il aime son père.","note":"Concuerda con «père» (masculino), no con el poseedor."},{"wrong":"Leurs enfant","right":"Leur enfant / leurs enfants","note":"Leur para un solo objeto, leurs para varios."}]'::jsonb, null)
on conflict (slug) do update set level = excluded.level, title = excluded.title, summary = excluded.summary, rule = excluded.rule,
  examples = excluded.examples, exceptions = excluded.exceptions, common_mistakes = excluded.common_mistakes,
  legacy_grammar_section_id = excluded.legacy_grammar_section_id;
insert into public.grammar_topics (slug, level, title, summary, rule, examples, exceptions, common_mistakes, legacy_grammar_section_id)
values ('b1-passe-compose', 'B1', 'Passé composé: avoir o être', 'El passé composé cuenta acciones terminadas en el pasado. Equivale al pretérito perfecto y, muchas veces, al indefinido español. Se forma con un auxiliar y un participio.', 'La mayoría de los verbos usan avoir: j''ai pris, nous avons visité. Usan être los verbos de movimiento o cambio de estado (aller, venir, partir, arriver, rester, naître, mourir, tomber…) y todos los pronominales: elle est partie, ils se sont levés. Con être, el participio concuerda con el sujeto en género y número.', '[{"fr":"Nous avons pris le train.","es":"Cogimos el tren."},{"fr":"Elle est partie en Bretagne.","es":"Se fue a Bretaña."},{"fr":"Ils se sont levés tôt.","es":"Se levantaron temprano."},{"fr":"J''ai raté mon avion.","es":"Perdí el avión."}]'::jsonb, '["Passer, monter, descendre, sortir y rentrer usan avoir cuando llevan complemento directo: j''ai sorti la valise / je suis sorti.","Con avoir, el participio no concuerda con el sujeto: elles ont voyagé."]'::jsonb, '[{"wrong":"J''ai allé à Paris.","right":"Je suis allé(e) à Paris.","note":"Aller se conjuga con être."},{"wrong":"Elle est parti.","right":"Elle est partie.","note":"Con être el participio concuerda: partie."},{"wrong":"Nous sommes visité Rome.","right":"Nous avons visité Rome.","note":"Visiter lleva complemento directo y usa avoir."}]'::jsonb, (select gs.id from public.grammar_sections gs where gs.title = 'Passé composé: avoir o être' order by gs.id limit 1))
on conflict (slug) do update set level = excluded.level, title = excluded.title, summary = excluded.summary, rule = excluded.rule,
  examples = excluded.examples, exceptions = excluded.exceptions, common_mistakes = excluded.common_mistakes,
  legacy_grammar_section_id = excluded.legacy_grammar_section_id;
insert into public.grammar_topics (slug, level, title, summary, rule, examples, exceptions, common_mistakes, legacy_grammar_section_id)
values ('b1-imparfait-passe-compose', 'B1', 'Imparfait o passé composé', 'Para contar el pasado se combinan dos tiempos: el imparfait describe el contexto (cómo eran las cosas, qué pasaba, las costumbres) y el passé composé cuenta las acciones puntuales que hacen avanzar la historia.', 'Imparfait: descripción, situación de fondo, hábito en el pasado y acción en curso que se interrumpe (je lisais quand…). Se forma con la raíz de nous en presente + -ais, -ais, -ait, -ions, -iez, -aient. Passé composé: acción puntual, terminada y delimitada (un jour, soudain, hier, trois fois).', '[{"fr":"Quand j''étais petit, j''allais chez ma grand-mère tous les étés.","es":"Cuando era pequeño, iba a casa de mi abuela todos los veranos."},{"fr":"Je lisais quand le téléphone a sonné.","es":"Estaba leyendo cuando sonó el teléfono."},{"fr":"Il faisait beau, alors nous sommes sortis.","es":"Hacía bueno, así que salimos."},{"fr":"Un jour, j''ai rencontré Paul.","es":"Un día conocí a Paul."}]'::jsonb, '["Être es irregular en imparfait: j''étais, tu étais, il était, nous étions, vous étiez, ils étaient.","Los verbos en -cer y -ger cambian delante de a: je commençais, je mangeais."]'::jsonb, '[{"wrong":"Quand j''ai été petit, j''ai joué au foot.","right":"Quand j''étais petit, je jouais au foot.","note":"Descripción y costumbre en el pasado → imparfait."},{"wrong":"Je dormais quand il sonnait.","right":"Je dormais quand il a sonné.","note":"La acción que interrumpe es puntual → passé composé."},{"wrong":"Hier, je visitais le Louvre.","right":"Hier, j''ai visité le Louvre.","note":"Acción terminada y delimitada (hier) → passé composé."}]'::jsonb, null)
on conflict (slug) do update set level = excluded.level, title = excluded.title, summary = excluded.summary, rule = excluded.rule,
  examples = excluded.examples, exceptions = excluded.exceptions, common_mistakes = excluded.common_mistakes,
  legacy_grammar_section_id = excluded.legacy_grammar_section_id;
insert into public.grammar_topics (slug, level, title, summary, rule, examples, exceptions, common_mistakes, legacy_grammar_section_id)
values ('b2-subjonctif', 'B2', 'El subjuntivo: necesidad y concesión', 'El subjuntivo expresa algo que no se presenta como un hecho: una necesidad, un deseo, una duda o una concesión. Igual que en español, aparece tras ciertas expresiones con «que».', 'Tras il faut que, bien que, pour que, avant que, à condition que, je veux que o je doute que va subjuntivo. Formación: raíz de ils en presente (ils finissent → finiss-) + -e, -es, -e, -ions, -iez, -ent. Irregulares frecuentes: être (que je sois), avoir (que j''aie), faire (que je fasse), aller (que j''aille), pouvoir (que je puisse), savoir (que je sache).', '[{"fr":"Il faut que tu finisses ce rapport.","es":"Hace falta que termines este informe."},{"fr":"Bien qu''il soit tard, je continue.","es":"Aunque sea tarde, sigo."},{"fr":"Je t''explique pour que tu comprennes.","es":"Te lo explico para que lo entiendas."},{"fr":"Je veux que vous soyez à l''heure.","es":"Quiero que seáis puntuales."}]'::jsonb, '["Après que va en indicativo según la norma: après qu''il est parti.","Penser que y croire que en afirmativo llevan indicativo; en negativo o en pregunta, subjuntivo: je ne pense pas qu''il vienne.","Si el sujeto de los dos verbos es el mismo, se usa el infinitivo: je veux partir (y no «je veux que je parte»)."]'::jsonb, '[{"wrong":"Il faut que tu finis.","right":"Il faut que tu finisses.","note":"Il faut que exige subjuntivo."},{"wrong":"Bien qu''il est tard…","right":"Bien qu''il soit tard…","note":"Bien que siempre va con subjuntivo."},{"wrong":"Je veux que je parte.","right":"Je veux partir.","note":"Mismo sujeto → infinitivo."}]'::jsonb, (select gs.id from public.grammar_sections gs where gs.title = 'El subjuntivo tras expresiones de necesidad y concesión' order by gs.id limit 1))
on conflict (slug) do update set level = excluded.level, title = excluded.title, summary = excluded.summary, rule = excluded.rule,
  examples = excluded.examples, exceptions = excluded.exceptions, common_mistakes = excluded.common_mistakes,
  legacy_grammar_section_id = excluded.legacy_grammar_section_id;
insert into public.grammar_topics (slug, level, title, summary, rule, examples, exceptions, common_mistakes, legacy_grammar_section_id)
values ('b2-conditionnel-passe', 'B2', 'Hipótesis: el conditionnel passé', 'El conditionnel passé expresa lo que habría pasado en otras circunstancias: hipótesis sobre el pasado, reproches y arrepentimientos. Equivale a «habría + participio».', 'Se forma con avoir o être en conditionnel présent + participio: j''aurais accepté, elle serait venue. Hipótesis irreal del pasado: si + plus-que-parfait, conditionnel passé → si j''avais su, je serais venu. Reproche: tu aurais dû me prévenir.', '[{"fr":"Si j''avais su, j''aurais négocié mon salaire.","es":"Si lo hubiera sabido, habría negociado mi sueldo."},{"fr":"Elle serait venue si elle avait pu.","es":"Habría venido si hubiera podido."},{"fr":"Tu aurais dû lire le contrat.","es":"Deberías haber leído el contrato."},{"fr":"Nous aurions préféré une autre date.","es":"Habríamos preferido otra fecha."}]'::jsonb, '["Después de si nunca va condicional: si j''avais su (y no «si j''aurais su»).","Los verbos que usan être en passé composé también lo usan aquí: nous serions partis."]'::jsonb, '[{"wrong":"Si j''aurais su, je serais venu.","right":"Si j''avais su, je serais venu.","note":"Tras si va plus-que-parfait, nunca condicional."},{"wrong":"J''aurais venu.","right":"Je serais venu(e).","note":"Venir se conjuga con être."},{"wrong":"Tu devrais dû me le dire.","right":"Tu aurais dû me le dire.","note":"Reproche en pasado: aurais dû + infinitivo."}]'::jsonb, null)
on conflict (slug) do update set level = excluded.level, title = excluded.title, summary = excluded.summary, rule = excluded.rule,
  examples = excluded.examples, exceptions = excluded.exceptions, common_mistakes = excluded.common_mistakes,
  legacy_grammar_section_id = excluded.legacy_grammar_section_id;

-- =================================================================== A2
insert into public.course_sections (slug, level, position, title, description)
values ('a2-s1', 'A2', 1, 'Mon quotidien', 'Presentarte, hablar de tu familia, tu casa y tu día a día')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u1', s.id, 1, 'Se présenter', 'Hablar de ti y de tu rutina · verbos pronominales', (select id from public.lessons where title = 'Se présenter' and level = 'A2' order by id limit 1)
from public.course_sections s where s.slug = 'a2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u1-n1', u.id, 1, 'vocabulary', 'Moi et les autres', null, null, 8
from public.course_units u where u.slug = 'a2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n1-e1', n.id, null, 'MULTIPLE_CHOICE', 'A2', 'vocabulary', '¿Cómo se dice «el hermano»?', null, '{}'::jsonb, '["le frère","la sœur","le père","le cousin"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le frère» es el hermano; «la sœur», la hermana; «le père», el padre, y «le cousin», el primo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n1-e2', n.id, null, 'MULTIPLE_CHOICE', 'A2', 'vocabulary', '¿Qué significa «le quartier»?', null, '{}'::jsonb, '["el barrio","la cuarta parte","el cuarto de baño","la calle"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le quartier» es el barrio. Ojo: no es «el cuarto» (la pièce / la chambre).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n1-e3', n.id, null, 'MATCH_PAIRS', 'A2', 'vocabulary', 'Une cada palabra con su traducción', null, '{"left":["le travail","la voisine","le week-end","se lever"],"right":["la vecina","levantarse","el fin de semana","el trabajo"]}'::jsonb, '[]'::jsonb, '{"pairs":[["le travail","el trabajo"],["la voisine","la vecina"],["le week-end","el fin de semana"],["se lever","levantarse"]]}'::jsonb, '{}'::text[], 'Le travail (el trabajo), la voisine (la vecina), le week-end (el fin de semana) y se lever (levantarse).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n1-e4', n.id, null, 'FILL_BLANK', 'A2', 'vocabulary', 'Completa la frase', null, '{"sentence":"Ma ___ est très gentille. Elle habite à côté."}'::jsonb, '["voisine","travail","quartier"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Voisine» (vecina) es la persona que vive al lado; además, «ma» exige un sustantivo femenino.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n1-e5', n.id, null, 'TRANSLATION_FR_ES', 'A2', 'translation', 'Traduce al español', null, '{"source":"Je vais au travail en bus."}'::jsonb, '[]'::jsonb, '{"text":"Voy al trabajo en autobús."}'::jsonb, array['Voy al trabajo en bus.', 'Voy a trabajar en autobús.', 'Voy a trabajar en bus.']::text[], '«Aller au travail» = ir al trabajo; «en bus» = en autobús.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n1-e6', n.id, null, 'MULTIPLE_CHOICE', 'A2', 'vocabulary', '«Le week-end, je fais du sport.» ¿Qué significa?', null, '{}'::jsonb, '["Los fines de semana hago deporte.","El fin de semana pasado hice deporte.","Esta semana hago deporte."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le week-end» con presente expresa un hábito: los fines de semana.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u1-n2', u.id, 2, 'grammar', 'Les verbes pronominaux', null, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 8
from public.course_units u where u.slug = 'a2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e1', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'FILL_BLANK', 'A2', 'grammar', 'Completa la frase', null, '{"sentence":"Je ___ lève à sept heures."}'::jsonb, '["me","se","te"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Con je, el pronombre reflexivo es «me»: je me lève.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e2', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'FILL_BLANK', 'A2', 'grammar', 'Completa la frase', null, '{"sentence":"Nous ___ couchons tard le samedi."}'::jsonb, '["nous","se","vous"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Con nous, el reflexivo es «nous»: nous nous couchons.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e3', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'CONJUGATION', 'A2', 'grammar', 'Conjuga «s''appeler» (presente)', null, '{"verb":"s''appeler","tense":"presente","pronoun":"tu","sentence":"Tu ___ comment ?"}'::jsonb, '[]'::jsonb, '{"text":"t''appelles"}'::jsonb, '{}'::text[], 'Te + appelles → t''appelles: delante de vocal se apostrofa. Además, s''appeler dobla la l: tu t''appelles.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e4', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'ERROR_CORRECTION', 'A2', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Je me appelle Paul."}'::jsonb, '["Je m''appelle Paul.","Je me appele Paul.","Je s''appelle Paul."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Delante de vocal, «me» pasa a «m''»: je m''appelle. Con je, el pronombre es me (no se).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e5', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'ORDER_WORDS', 'A2', 'grammar', 'Ordena las palabras', null, '{"translation":"No me levanto temprano."}'::jsonb, '["tôt","pas","me","lève","ne","Je"]'::jsonb, '{"text":"Je ne me lève pas tôt"}'::jsonb, '{}'::text[], 'En negativo, ne… pas rodea el bloque pronombre + verbo: je ne me lève pas.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e6', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'TRANSLATION_ES_FR', 'A2', 'translation', 'Traduce al francés', null, '{"source":"Ella se llama Julie."}'::jsonb, '[]'::jsonb, '{"text":"Elle s''appelle Julie."}'::jsonb, '{}'::text[], 'S''appeler: elle s''appelle (se apostrofado + doble l).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n2-e7', n.id, (select id from public.grammar_topics where slug = 'a2-pronominaux'), 'MULTIPLE_CHOICE', 'A2', 'grammar', 'Elige la forma correcta: «Vous ___ promenez dans le parc.»', null, '{}'::jsonb, '["vous","se","nous"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Con vous, el reflexivo es «vous»: vous vous promenez.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u1-n3', u.id, 3, 'audio', 'Julie se présente', null, null, 8
from public.course_units u where u.slug = 'a2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n3-e1', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'A2', 'listening', '¿Dónde vive Julie?', null, '{"tts_text":"Bonjour, je m''appelle Julie. J''ai vingt-cinq ans et j''habite à Lyon avec mon frère. Je travaille dans une boulangerie, alors je me lève très tôt, à cinq heures. Le week-end, j''aime faire du vélo."}'::jsonb, '["En París","En Lyon","En Marsella"]'::jsonb, '{"index":1}'::jsonb, '{}'::text[], 'Julie dice «j''habite à Lyon avec mon frère».', 2, (select audio_url from public.audio_exercises where title = 'Julie se présente' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n3-e2', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'A2', 'listening', '¿Dónde trabaja?', null, '{"tts_text":"Bonjour, je m''appelle Julie. J''ai vingt-cinq ans et j''habite à Lyon avec mon frère. Je travaille dans une boulangerie, alors je me lève très tôt, à cinq heures. Le week-end, j''aime faire du vélo."}'::jsonb, '["En una panadería","En un banco","En una escuela"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Je travaille dans une boulangerie»: una boulangerie es una panadería.', 2, (select audio_url from public.audio_exercises where title = 'Julie se présente' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n3-e3', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'A2', 'listening', '¿A qué hora se levanta?', null, '{"tts_text":"Bonjour, je m''appelle Julie. J''ai vingt-cinq ans et j''habite à Lyon avec mon frère. Je travaille dans une boulangerie, alors je me lève très tôt, à cinq heures. Le week-end, j''aime faire du vélo."}'::jsonb, '["A las 7","A las 6","A las 5"]'::jsonb, '{"index":2}'::jsonb, '{}'::text[], '«Je me lève très tôt, à cinq heures».', 2, (select audio_url from public.audio_exercises where title = 'Julie se présente' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n3-e4', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'A2', 'listening', '¿Qué le gusta hacer el fin de semana?', null, '{"tts_text":"Bonjour, je m''appelle Julie. J''ai vingt-cinq ans et j''habite à Lyon avec mon frère. Je travaille dans une boulangerie, alors je me lève très tôt, à cinq heures. Le week-end, j''aime faire du vélo."}'::jsonb, '["Montar en bici","Cocinar","Ir al cine"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le week-end, j''aime faire du vélo»: faire du vélo = montar en bici.', 2, (select audio_url from public.audio_exercises where title = 'Julie se présente' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n3-e5', n.id, null, 'DICTATION', 'A2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"J''habite à Lyon avec mon frère."}'::jsonb, '[]'::jsonb, '{"text":"J''habite à Lyon avec mon frère."}'::jsonb, '{}'::text[], 'Fíjate en «j''habite» (con apóstrofo) y en «à Lyon» (con acento grave).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u1-n4', u.id, 4, 'practice', 'Ma routine', null, null, 8
from public.course_units u where u.slug = 'a2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n4-e1', n.id, null, 'TRANSLATION_ES_FR', 'A2', 'translation', 'Traduce al francés', null, '{"source":"Me levanto a las siete."}'::jsonb, '[]'::jsonb, '{"text":"Je me lève à sept heures."}'::jsonb, array['Je me lève à 7 heures.', 'Je me lève à 7h.', 'Je me lève à 7 h.', 'Je me lève à sept heures du matin.']::text[], 'Se lever → je me lève; las horas llevan «heures».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n4-e2', n.id, null, 'ORDER_WORDS', 'A2', 'grammar', 'Ordena las palabras', null, '{"translation":"Vivo en un barrio tranquilo."}'::jsonb, '["un","dans","calme","J''habite","quartier"]'::jsonb, '{"text":"J''habite dans un quartier calme"}'::jsonb, '{}'::text[], '«Habiter dans un quartier»; el adjetivo calme va detrás del sustantivo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n4-e3', n.id, null, 'READING_COMPREHENSION', 'A2', 'reading', '¿Cuándo se acuesta Marc?', null, '{"passage":"Je m''appelle Marc. J''ai trente ans et je suis infirmier. Je travaille la nuit, alors je me couche à huit heures du matin ! Le week-end, je me repose et je vois mes amis."}'::jsonb, '["A las ocho de la mañana","A las ocho de la tarde","A medianoche"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Je me couche à huit heures du matin»: trabaja de noche.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n4-e4', n.id, null, 'READING_COMPREHENSION', 'A2', 'reading', '¿Qué hace Marc el fin de semana?', null, '{"passage":"Je m''appelle Marc. J''ai trente ans et je suis infirmier. Je travaille la nuit, alors je me couche à huit heures du matin ! Le week-end, je me repose et je vois mes amis."}'::jsonb, '["Descansa y ve a sus amigos","Trabaja de noche","Hace deporte"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le week-end, je me repose et je vois mes amis».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n4-e5', n.id, null, 'DICTATION', 'A2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Le week-end, je fais du vélo."}'::jsonb, '[]'::jsonb, '{"text":"Le week-end, je fais du vélo."}'::jsonb, '{}'::text[], '«Faire du vélo» = montar en bici; «le week-end» va con guion.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u1-n4-e6', n.id, null, 'TRANSLATION_FR_ES', 'A2', 'translation', 'Traduce al español', null, '{"source":"Ma voisine s''appelle Claire."}'::jsonb, '[]'::jsonb, '{"text":"Mi vecina se llama Claire."}'::jsonb, '{}'::text[], '«Ma voisine» = mi vecina; «s''appeler» = llamarse.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u1-n5', u.id, 5, 'review', 'Révision de l''unité', null, null, 8
from public.course_units u where u.slug = 'a2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u2', s.id, 2, 'La famille et les amis', 'Describir a tu familia · adjetivos posesivos', null
from public.course_sections s where s.slug = 'a2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u2-n1', u.id, 1, 'vocabulary', 'La famille', null, null, 8
from public.course_units u where u.slug = 'a2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n1-e1', n.id, null, 'MULTIPLE_CHOICE', 'A2', 'vocabulary', '¿Cómo se dice «la hermana»?', null, '{}'::jsonb, '["la sœur","la fille","la tante","la mère"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«La sœur» = la hermana; «la fille» = la hija o la chica; «la tante» = la tía.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n1-e2', n.id, null, 'MATCH_PAIRS', 'A2', 'vocabulary', 'Une cada palabra con su traducción', null, '{"left":["le grand-père","la tante","le cousin","les parents"],"right":["el abuelo","el primo","la tía","los padres"]}'::jsonb, '[]'::jsonb, '{"pairs":[["le grand-père","el abuelo"],["la tante","la tía"],["le cousin","el primo"],["les parents","los padres"]]}'::jsonb, '{}'::text[], 'Le grand-père (abuelo), la tante (tía), le cousin (primo), les parents (padres).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n1-e3', n.id, null, 'MULTIPLE_CHOICE', 'A2', 'vocabulary', '¿Qué significa «célibataire»?', null, '{}'::jsonb, '["soltero","casado","divorciado","viudo"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Célibataire» = soltero/a. Casado se dice «marié(e)».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n1-e4', n.id, null, 'FILL_BLANK', 'A2', 'vocabulary', 'Completa la frase', null, '{"sentence":"Les enfants de mes enfants sont mes ___."}'::jsonb, '["petits-enfants","cousins","neveux"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Los hijos de tus hijos son tus nietos: les petits-enfants.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n1-e5', n.id, null, 'TRANSLATION_FR_ES', 'A2', 'translation', 'Traduce al español', null, '{"source":"Mes parents habitent à Marseille."}'::jsonb, '[]'::jsonb, '{"text":"Mis padres viven en Marsella."}'::jsonb, array['Mis padres viven en Marseille.']::text[], '«Habiter» = vivir (en un lugar). Marseille = Marsella.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n1-e6', n.id, null, 'MULTIPLE_CHOICE', 'A2', 'vocabulary', '«Ma tante a deux enfants.» ¿Quiénes son esos niños para mí?', null, '{}'::jsonb, '["Mis primos","Mis sobrinos","Mis hermanos"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Los hijos de tu tía son tus primos: tes cousins.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u2-n2', u.id, 2, 'grammar', 'Les adjectifs possessifs', null, (select id from public.grammar_topics where slug = 'a2-possessifs'), 8
from public.course_units u where u.slug = 'a2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e1', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'FILL_BLANK', 'A2', 'grammar', 'Completa la frase', null, '{"sentence":"___ frère s''appelle Paul. (mi)"}'::jsonb, '["Mon","Ma","Mes"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Frère» es masculino singular → mon.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e2', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'FILL_BLANK', 'A2', 'grammar', 'Completa la frase', null, '{"sentence":"Elle adore ___ grand-mère. (su)"}'::jsonb, '["sa","son","ses"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Grand-mère» es femenino singular → sa. Da igual que el poseedor sea ella.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e3', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'FILL_BLANK', 'A2', 'grammar', 'Completa la frase', null, '{"sentence":"C''est ___ amie Léa. (mi)"}'::jsonb, '["mon","ma","mes"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Amie» empieza por vocal: se usa mon aunque sea femenino.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e4', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'FILL_BLANK', 'A2', 'grammar', 'Completa la frase', null, '{"sentence":"Ils habitent avec ___ enfants. (sus, de ellos)"}'::jsonb, '["leurs","leur","ses"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Varios poseedores (ils) y varios objetos (enfants) → leurs.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e5', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'TRANSLATION_ES_FR', 'A2', 'translation', 'Traduce al francés', null, '{"source":"Nuestros padres están en París."}'::jsonb, '[]'::jsonb, '{"text":"Nos parents sont à Paris."}'::jsonb, '{}'::text[], 'Notre en singular, nos en plural: nos parents. Con ciudades se usa à: à Paris.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e6', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'ERROR_CORRECTION', 'A2', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Il aime beaucoup sa père."}'::jsonb, '["Il aime beaucoup son père.","Il aime beaucoup ses père.","Il aime beaucoup ma père."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Père» es masculino → son père. El posesivo concuerda con lo poseído.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n2-e7', n.id, (select id from public.grammar_topics where slug = 'a2-possessifs'), 'ORDER_WORDS', 'A2', 'grammar', 'Ordena las palabras', null, '{"translation":"Su hermana vive en Niza."}'::jsonb, '["à","Nice","sœur","Sa","habite"]'::jsonb, '{"text":"Sa sœur habite à Nice"}'::jsonb, '{}'::text[], 'Sœur es femenino → sa sœur; con ciudades, à: à Nice.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u2-n3', u.id, 3, 'story', 'Le dimanche en famille', null, null, 8
from public.course_units u where u.slug = 'a2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n3-e1', n.id, null, 'READING_COMPREHENSION', 'A2', 'reading', '¿Dónde come la familia los domingos?', null, '{"passage":"Le dimanche, toute la famille déjeune chez mes grands-parents. Ma grand-mère prépare un poulet rôti et mon grand-père choisit le vin. Mes cousins arrivent toujours en retard ! Après le repas, nous faisons une promenade dans le village."}'::jsonb, '["En casa de los abuelos","En un restaurante","En casa de los primos"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Chez mes grands-parents» = en casa de mis abuelos.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n3-e2', n.id, null, 'READING_COMPREHENSION', 'A2', 'reading', '¿Qué prepara la abuela?', null, '{"passage":"Le dimanche, toute la famille déjeune chez mes grands-parents. Ma grand-mère prépare un poulet rôti et mon grand-père choisit le vin. Mes cousins arrivent toujours en retard ! Après le repas, nous faisons une promenade dans le village."}'::jsonb, '["Un pollo asado","Una sopa","Un pescado"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Un poulet rôti» = un pollo asado.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n3-e3', n.id, null, 'READING_COMPREHENSION', 'A2', 'reading', '¿Qué pasa con los primos?', null, '{"passage":"Le dimanche, toute la famille déjeune chez mes grands-parents. Ma grand-mère prépare un poulet rôti et mon grand-père choisit le vin. Mes cousins arrivent toujours en retard ! Après le repas, nous faisons une promenade dans le village."}'::jsonb, '["Siempre llegan tarde","Nunca vienen","Traen el vino"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Arrivent toujours en retard» = siempre llegan tarde.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n3-e4', n.id, null, 'READING_COMPREHENSION', 'A2', 'reading', '¿Qué hacen después de comer?', null, '{"passage":"Le dimanche, toute la famille déjeune chez mes grands-parents. Ma grand-mère prépare un poulet rôti et mon grand-père choisit le vin. Mes cousins arrivent toujours en retard ! Après le repas, nous faisons une promenade dans le village."}'::jsonb, '["Dan un paseo por el pueblo","Duermen la siesta","Ven la tele"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Nous faisons une promenade dans le village».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n3-e5', n.id, null, 'TRANSLATION_FR_ES', 'A2', 'translation', 'Traduce al español', null, '{"source":"Mes cousins arrivent toujours en retard."}'::jsonb, '[]'::jsonb, '{"text":"Mis primos siempre llegan tarde."}'::jsonb, array['Mis primos llegan siempre tarde.', 'Mis primos llegan siempre con retraso.', 'Mis primos siempre llegan con retraso.']::text[], '«En retard» = tarde, con retraso; «toujours» = siempre.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u2-n4', u.id, 4, 'audio', 'Dictée : la famille', null, null, 8
from public.course_units u where u.slug = 'a2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n4-e1', n.id, null, 'DICTATION', 'A2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Ma sœur est mariée."}'::jsonb, '[]'::jsonb, '{"text":"Ma sœur est mariée."}'::jsonb, '{}'::text[], '«Mariée» lleva -e final porque concuerda con «sœur» (femenino).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n4-e2', n.id, null, 'DICTATION', 'A2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Nous avons deux enfants."}'::jsonb, '[]'::jsonb, '{"text":"Nous avons deux enfants."}'::jsonb, '{}'::text[], 'Fíjate en el enlace (liaison): nous‿avons, deux‿enfants.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n4-e3', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'A2', 'listening', '¿Qué sabemos del hermano?', null, '{"tts_text":"Mon frère a trente ans et il est célibataire."}'::jsonb, '["Tiene 30 años y está soltero","Tiene 13 años y está casado","Tiene 30 años y tiene hijos"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Trente ans» = 30 años; «célibataire» = soltero.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n4-e4', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'A2', 'listening', '¿Dónde viven los abuelos?', null, '{"tts_text":"Mes grands-parents habitent à la campagne, près de Dijon."}'::jsonb, '["En el campo, cerca de Dijon","En el centro de Dijon","En la costa"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«À la campagne» = en el campo; «près de» = cerca de.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'a2-u2-n4-e5', n.id, null, 'DICTATION', 'A2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Leur fille s''appelle Emma."}'::jsonb, '[]'::jsonb, '{"text":"Leur fille s''appelle Emma."}'::jsonb, '{}'::text[], 'Leur (singular) porque hay una sola hija; s''appelle con doble l.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'a2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'a2-u2-n5', u.id, 5, 'review', 'Révision : la famille', null, null, 8
from public.course_units u where u.slug = 'a2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u3', s.id, 3, 'Faire les courses', 'Comprar y pedir cantidades · artículos partitivos', null
from public.course_sections s where s.slug = 'a2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u4', s.id, 4, 'Chez moi', 'Describir tu casa · preposiciones de lugar', null
from public.course_sections s where s.slug = 'a2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_sections (slug, level, position, title, description)
values ('a2-s2', 'A2', 2, 'En ville', 'Moverte por la ciudad, comer fuera y cuidar tu salud')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u5', s.id, 1, 'Se déplacer', 'Transporte y direcciones · futur proche', null
from public.course_sections s where s.slug = 'a2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u6', s.id, 2, 'Au restaurant', 'Pedir y opinar sobre la comida · pronombres COD', null
from public.course_sections s where s.slug = 'a2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u7', s.id, 3, 'La santé', 'En el médico · avoir mal à', null
from public.course_sections s where s.slug = 'a2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u8', s.id, 4, 'Le week-end dernier', 'Contar lo que hiciste · passé composé', null
from public.course_sections s where s.slug = 'a2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_sections (slug, level, position, title, description)
values ('a2-s3', 'A2', 3, 'Raconter et comparer', 'Recuerdos, planes y comparaciones')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u9', s.id, 1, 'Souvenirs d''enfance', 'Describir el pasado · imparfait', null
from public.course_sections s where s.slug = 'a2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u10', s.id, 2, 'Projets d''avenir', 'Hablar de planes · futur simple', null
from public.course_sections s where s.slug = 'a2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u11', s.id, 3, 'Comparer', 'Gustos y preferencias · comparativos', null
from public.course_sections s where s.slug = 'a2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'a2-u12', s.id, 4, 'Au travail', 'Tu trabajo y tus estudios · pronombres y / en', null
from public.course_sections s where s.slug = 'a2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;

-- =================================================================== B1
insert into public.course_sections (slug, level, position, title, description)
values ('b1-s1', 'B1', 1, 'Voyages et expériences', 'Contar viajes, recuerdos e imprevistos')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u1', s.id, 1, 'Les voyages', 'Contar un viaje · passé composé con avoir o être', (select id from public.lessons where title = 'Les voyages' and level = 'B1' order by id limit 1)
from public.course_sections s where s.slug = 'b1-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u1-n1', u.id, 1, 'vocabulary', 'Vocabulaire du voyage', null, null, 8
from public.course_units u where u.slug = 'b1-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n1-e1', n.id, null, 'MULTIPLE_CHOICE', 'B1', 'vocabulary', '¿Cómo se dice «la maleta»?', null, '{}'::jsonb, '["la valise","le billet","le sac","la carte"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«La valise» = la maleta; «le billet» = el billete; «le sac» = la bolsa o el bolso.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n1-e2', n.id, null, 'MATCH_PAIRS', 'B1', 'vocabulary', 'Une cada palabra con su traducción', null, '{"left":["le billet","atterrir","le séjour","la plage"],"right":["la playa","aterrizar","el billete","la estancia"]}'::jsonb, '[]'::jsonb, '{"pairs":[["le billet","el billete"],["atterrir","aterrizar"],["le séjour","la estancia"],["la plage","la playa"]]}'::jsonb, '{}'::text[], 'Le billet (billete), atterrir (aterrizar), le séjour (estancia), la plage (playa).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n1-e3', n.id, null, 'FILL_BLANK', 'B1', 'vocabulary', 'Completa la frase', null, '{"sentence":"J''ai ___ mon train de cinq minutes."}'::jsonb, '["raté","atterri","réservé"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Rater» = perder un tren o un avión por llegar tarde.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n1-e4', n.id, null, 'MULTIPLE_CHOICE', 'B1', 'vocabulary', '«Notre séjour a duré une semaine.» ¿Qué significa «séjour» aquí?', null, '{}'::jsonb, '["la estancia","el salón","el viaje de vuelta"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le séjour» también puede ser el salón de una casa, pero con «a duré une semaine» es la estancia.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n1-e5', n.id, null, 'TRANSLATION_FR_ES', 'B1', 'translation', 'Traduce al español', null, '{"source":"Nous avons acheté les billets en ligne."}'::jsonb, '[]'::jsonb, '{"text":"Compramos los billetes por internet."}'::jsonb, array['Hemos comprado los billetes por internet.', 'Compramos los billetes en línea.', 'Hemos comprado los billetes en línea.', 'Compramos los billetes online.', 'Hemos comprado los billetes online.', 'Compramos las entradas por internet.']::text[], '«En ligne» = por internet / en línea.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n1-e6', n.id, null, 'TRANSLATION_ES_FR', 'B1', 'translation', 'Traduce al francés', null, '{"source":"El avión aterrizó a mediodía."}'::jsonb, '[]'::jsonb, '{"text":"L''avion a atterri à midi."}'::jsonb, '{}'::text[], 'Atterrir usa avoir: l''avion a atterri. Mediodía = midi.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u1-n2', u.id, 2, 'grammar', 'Avoir ou être ?', null, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 8
from public.course_units u where u.slug = 'b1-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e1', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'FILL_BLANK', 'B1', 'grammar', 'Completa la frase', null, '{"sentence":"Nous ___ partis en Bretagne."}'::jsonb, '["sommes","avons","êtes"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Partir es un verbo de movimiento → être: nous sommes partis.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e2', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'FILL_BLANK', 'B1', 'grammar', 'Completa la frase', null, '{"sentence":"Elle ___ visité le musée."}'::jsonb, '["a","est","ont"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Visiter lleva complemento directo y usa avoir: elle a visité.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e3', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'CONJUGATION', 'B1', 'grammar', 'Conjuga «aller» (passé composé)', null, '{"verb":"aller","tense":"passé composé","pronoun":"elle","sentence":"Hier, elle ___ à la plage."}'::jsonb, '[]'::jsonb, '{"text":"est allée"}'::jsonb, '{}'::text[], 'Aller usa être y el participio concuerda con el sujeto femenino: elle est allée.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e4', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'ERROR_CORRECTION', 'B1', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Ils ont arrivé en retard."}'::jsonb, '["Ils sont arrivés en retard.","Ils sont arrivé en retard.","Ils ont arrivés en retard."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Arriver usa être y el participio concuerda en plural: ils sont arrivés.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e5', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'TRANSLATION_ES_FR', 'B1', 'translation', 'Traduce al francés', null, '{"source":"Nos quedamos diez días."}'::jsonb, '[]'::jsonb, '{"text":"Nous sommes restés dix jours."}'::jsonb, array['On est restés dix jours.', 'Nous sommes restées dix jours.', 'On est restées dix jours.', 'Nous sommes restés 10 jours.']::text[], 'Rester usa être: nous sommes restés (concuerda en plural).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e6', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'ORDER_WORDS', 'B1', 'grammar', 'Ordena las palabras', null, '{"translation":"Se levantaron muy temprano."}'::jsonb, '["Ils","se","levés","sont","très","tôt"]'::jsonb, '{"text":"Ils se sont levés très tôt"}'::jsonb, '{}'::text[], 'Los verbos pronominales usan être: ils se sont levés.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n2-e7', n.id, (select id from public.grammar_topics where slug = 'b1-passe-compose'), 'MULTIPLE_CHOICE', 'B1', 'grammar', '¿Qué frase es correcta?', null, '{}'::jsonb, '["J''ai sorti la valise de la voiture.","Je suis sorti la valise de la voiture.","J''ai sortie la valise de la voiture."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Sortir con complemento directo (la valise) usa avoir, y con avoir el participio no concuerda con el sujeto.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u1-n3', u.id, 3, 'audio', 'Un voyage en Bretagne', null, null, 8
from public.course_units u where u.slug = 'b1-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n3-e1', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿Cómo viajaron?', null, '{"tts_text":"L''été dernier, nous sommes partis en Bretagne. Nous avons pris le train, mais j''ai failli le rater ! Il a plu les deux premiers jours, puis il a fait très beau. Nous sommes restés dix jours."}'::jsonb, '["En coche","En tren","En avión"]'::jsonb, '{"index":1}'::jsonb, '{}'::text[], '«Nous avons pris le train».', 2, (select audio_url from public.audio_exercises where title = 'Un voyage en Bretagne' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n3-e2', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿Qué tiempo hizo al principio?', null, '{"tts_text":"L''été dernier, nous sommes partis en Bretagne. Nous avons pris le train, mais j''ai failli le rater ! Il a plu les deux premiers jours, puis il a fait très beau. Nous sommes restés dix jours."}'::jsonb, '["Llovió","Hizo sol","Nevó"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Il a plu les deux premiers jours»: plu es el participio de pleuvoir (llover).', 2, (select audio_url from public.audio_exercises where title = 'Un voyage en Bretagne' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n3-e3', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿Cuántos días se quedaron?', null, '{"tts_text":"L''été dernier, nous sommes partis en Bretagne. Nous avons pris le train, mais j''ai failli le rater ! Il a plu les deux premiers jours, puis il a fait très beau. Nous sommes restés dix jours."}'::jsonb, '["Siete","Diez","Catorce"]'::jsonb, '{"index":1}'::jsonb, '{}'::text[], '«Nous sommes restés dix jours».', 2, (select audio_url from public.audio_exercises where title = 'Un voyage en Bretagne' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n3-e4', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿Qué estuvo a punto de pasarle al narrador?', null, '{"tts_text":"L''été dernier, nous sommes partis en Bretagne. Nous avons pris le train, mais j''ai failli le rater ! Il a plu les deux premiers jours, puis il a fait très beau. Nous sommes restés dix jours."}'::jsonb, '["Perder el tren","Perder la maleta","Ponerse enfermo"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«J''ai failli le rater»: faillir + infinitivo = estar a punto de.', 2, (select audio_url from public.audio_exercises where title = 'Un voyage en Bretagne' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n3-e5', n.id, null, 'DICTATION', 'B1', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Il a plu les deux premiers jours."}'::jsonb, '[]'::jsonb, '{"text":"Il a plu les deux premiers jours."}'::jsonb, '{}'::text[], '«Il a plu» viene de pleuvoir (llover), no de plaire (gustar).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u1-n4', u.id, 4, 'practice', 'Raconter un voyage', null, null, 8
from public.course_units u where u.slug = 'b1-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n4-e1', n.id, null, 'TRANSLATION_ES_FR', 'B1', 'translation', 'Traduce al francés', null, '{"source":"El verano pasado fuimos a Italia."}'::jsonb, '[]'::jsonb, '{"text":"L''été dernier, nous sommes allés en Italie."}'::jsonb, array['L''été dernier, on est allés en Italie.', 'L''été dernier, nous sommes allées en Italie.', 'L''été dernier, on est allées en Italie.']::text[], 'Aller usa être y concuerda con el sujeto; con países femeninos se usa en: en Italie.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n4-e2', n.id, null, 'READING_COMPREHENSION', 'B1', 'reading', '¿Por qué no se bañó?', null, '{"passage":"Pendant mes vacances, j''ai loué un petit appartement à Biarritz. Le premier jour, je suis allée à la plage, mais il faisait trop froid pour se baigner. Alors, j''ai visité la ville à vélo. Le soir, j''ai mangé des tapas basques avec des amis."}'::jsonb, '["Hacía demasiado frío","Estaba cansada","La playa estaba cerrada"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Il faisait trop froid pour se baigner».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n4-e3', n.id, null, 'READING_COMPREHENSION', 'B1', 'reading', '¿Qué hizo en su lugar?', null, '{"passage":"Pendant mes vacances, j''ai loué un petit appartement à Biarritz. Le premier jour, je suis allée à la plage, mais il faisait trop froid pour se baigner. Alors, j''ai visité la ville à vélo. Le soir, j''ai mangé des tapas basques avec des amis."}'::jsonb, '["Visitó la ciudad en bici","Alquiló un coche","Volvió al apartamento"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Alors, j''ai visité la ville à vélo».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n4-e4', n.id, null, 'READING_COMPREHENSION', 'B1', 'grammar', '¿Cómo sabes que quien escribe es una mujer?', null, '{"passage":"Pendant mes vacances, j''ai loué un petit appartement à Biarritz. Le premier jour, je suis allée à la plage, mais il faisait trop froid pour se baigner. Alors, j''ai visité la ville à vélo. Le soir, j''ai mangé des tapas basques avec des amis."}'::jsonb, '["Por «je suis allée»","Por «j''ai loué»","Por «j''ai mangé»"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Con être el participio concuerda con el sujeto: allée (femenino). Con avoir no hay concordancia.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n4-e5', n.id, null, 'ORDER_WORDS', 'B1', 'grammar', 'Ordena las palabras', null, '{"translation":"Hemos perdido el avión."}'::jsonb, '["l''avion","avons","raté","Nous"]'::jsonb, '{"text":"Nous avons raté l''avion"}'::jsonb, '{}'::text[], 'Rater usa avoir: nous avons raté.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u1-n4-e6', n.id, null, 'DICTATION', 'B1', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Nous sommes arrivés à l''hôtel très tard."}'::jsonb, '[]'::jsonb, '{"text":"Nous sommes arrivés à l''hôtel très tard."}'::jsonb, '{}'::text[], 'Arriver usa être: nous sommes arrivés (plural).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u1-n5', u.id, 5, 'review', 'Révision de l''unité', null, null, 8
from public.course_units u where u.slug = 'b1-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u2', s.id, 2, 'Souvenirs', 'Contar recuerdos · imparfait o passé composé', null
from public.course_sections s where s.slug = 'b1-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u2-n1', u.id, 1, 'vocabulary', 'Souvenirs', null, null, 8
from public.course_units u where u.slug = 'b1-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n1-e1', n.id, null, 'MULTIPLE_CHOICE', 'B1', 'vocabulary', '¿Cómo se dice «la infancia»?', null, '{}'::jsonb, '["l''enfance","l''enfant","l''enseignement","l''endroit"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«L''enfance» = la infancia; «l''enfant» = el niño; «l''endroit» = el lugar.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n1-e2', n.id, null, 'MATCH_PAIRS', 'B1', 'vocabulary', 'Une cada palabra con su traducción', null, '{"left":["déménager","grandir","autrefois","se souvenir de"],"right":["acordarse de","mudarse","crecer","antiguamente"]}'::jsonb, '[]'::jsonb, '{"pairs":[["déménager","mudarse"],["grandir","crecer"],["autrefois","antiguamente"],["se souvenir de","acordarse de"]]}'::jsonb, '{}'::text[], 'Déménager (mudarse), grandir (crecer), autrefois (antiguamente), se souvenir de (acordarse de).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n1-e3', n.id, null, 'FILL_BLANK', 'B1', 'vocabulary', 'Completa la frase', null, '{"sentence":"Je ne ___ souviens pas de mon premier jour d''école."}'::jsonb, '["me","se","te"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Se souvenir es pronominal: je me souviens de…', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n1-e4', n.id, null, 'MULTIPLE_CHOICE', 'B1', 'vocabulary', '¿Qué es «la cour de récréation»?', null, '{}'::jsonb, '["El patio del colegio","El recreo de la tarde","La clase de música"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«La cour (de récréation)» es el patio donde los niños juegan durante el recreo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n1-e5', n.id, null, 'TRANSLATION_FR_ES', 'B1', 'translation', 'Traduce al español', null, '{"source":"Nous avons déménagé quand j''avais dix ans."}'::jsonb, '[]'::jsonb, '{"text":"Nos mudamos cuando yo tenía diez años."}'::jsonb, array['Nos mudamos cuando tenía diez años.', 'Nos mudamos cuando tenía 10 años.', 'Nos mudamos cuando yo tenía 10 años.']::text[], '«Déménager» = mudarse de casa; «j''avais dix ans» va en imparfait porque describe la edad.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n1-e6', n.id, null, 'MULTIPLE_CHOICE', 'B1', 'vocabulary', '«Autrefois, les gens écrivaient des lettres.» ¿Qué significa «autrefois»?', null, '{}'::jsonb, '["Antiguamente","Otra vez","A veces"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Autrefois» = antiguamente. No lo confundas con «une autre fois» (otra vez).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u2-n2', u.id, 2, 'grammar', 'Imparfait ou passé composé ?', null, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 8
from public.course_units u where u.slug = 'b1-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e1', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'FILL_BLANK', 'B1', 'grammar', 'Completa la frase', null, '{"sentence":"Quand j''___ petit, j''allais à la plage tous les étés."}'::jsonb, '["étais","ai été","serai"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Descripción de una etapa del pasado → imparfait: j''étais.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e2', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'FILL_BLANK', 'B1', 'grammar', 'Completa la frase', null, '{"sentence":"Je lisais quand le téléphone ___."}'::jsonb, '["a sonné","sonnait","sonne"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Acción puntual que interrumpe otra en curso → passé composé: a sonné.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e3', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'CONJUGATION', 'B1', 'grammar', 'Conjuga «faire» (imparfait)', null, '{"verb":"faire","tense":"imparfait","pronoun":"il","sentence":"Il ___ très beau ce jour-là."}'::jsonb, '[]'::jsonb, '{"text":"faisait"}'::jsonb, '{}'::text[], 'Describe el tiempo que hacía → imparfait: il faisait (raíz fais- de nous faisons + -ait).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e4', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'ERROR_CORRECTION', 'B1', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Hier, je visitais le Louvre pendant deux heures."}'::jsonb, '["Hier, j''ai visité le Louvre pendant deux heures.","Hier, je visite le Louvre pendant deux heures.","Hier, j''ai visitée le Louvre pendant deux heures."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Acción terminada y delimitada (hier, pendant deux heures) → passé composé con avoir, sin concordancia.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e5', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'TRANSLATION_ES_FR', 'B1', 'translation', 'Traduce al francés', null, '{"source":"Cuando era niña, vivía en Lyon."}'::jsonb, '[]'::jsonb, '{"text":"Quand j''étais petite, j''habitais à Lyon."}'::jsonb, array['Quand j''étais enfant, j''habitais à Lyon.', 'Quand j''étais petite, je vivais à Lyon.', 'Quand j''étais enfant, je vivais à Lyon.']::text[], 'Descripción del pasado (edad, dónde vivía) → imparfait en los dos verbos.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e6', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'ORDER_WORDS', 'B1', 'grammar', 'Ordena las palabras', null, '{"translation":"Dormía cuando llegaste."}'::jsonb, '["tu","es","dormais","Je","quand","arrivé"]'::jsonb, '{"text":"Je dormais quand tu es arrivé"}'::jsonb, array['Je dormais quand tu es arrivée']::text[], 'Acción en curso (imparfait: je dormais) interrumpida por otra puntual (passé composé: tu es arrivé).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n2-e7', n.id, (select id from public.grammar_topics where slug = 'b1-imparfait-passe-compose'), 'MULTIPLE_CHOICE', 'B1', 'grammar', '«Tous les dimanches, nous ___ chez mes grands-parents.»', null, '{}'::jsonb, '["déjeunions","avons déjeuné","déjeunerons"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Tous les dimanches» indica costumbre en el pasado → imparfait.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u2-n3', u.id, 3, 'story', 'Un été inoubliable', null, null, 8
from public.course_units u where u.slug = 'b1-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n3-e1', n.id, null, 'READING_COMPREHENSION', 'B1', 'reading', '¿Dónde pasaba los veranos?', null, '{"passage":"Quand j''avais douze ans, je passais tous mes étés en colonie de vacances dans les Alpes. Un matin, pendant une randonnée, je me suis perdu dans la forêt. Il pleuvait et j''avais très peur. Heureusement, un berger m''a trouvé et m''a ramené au camp. Depuis ce jour, je n''oublie jamais ma carte !"}'::jsonb, '["En una colonia en los Alpes","En casa de sus abuelos","En la playa"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Je passais tous mes étés en colonie de vacances dans les Alpes».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n3-e2', n.id, null, 'READING_COMPREHENSION', 'B1', 'reading', '¿Qué le pasó un día?', null, '{"passage":"Quand j''avais douze ans, je passais tous mes étés en colonie de vacances dans les Alpes. Un matin, pendant une randonnée, je me suis perdu dans la forêt. Il pleuvait et j''avais très peur. Heureusement, un berger m''a trouvé et m''a ramené au camp. Depuis ce jour, je n''oublie jamais ma carte !"}'::jsonb, '["Se perdió en el bosque","Se rompió una pierna","Perdió el tren"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Je me suis perdu dans la forêt».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n3-e3', n.id, null, 'READING_COMPREHENSION', 'B1', 'reading', '¿Quién lo encontró?', null, '{"passage":"Quand j''avais douze ans, je passais tous mes étés en colonie de vacances dans les Alpes. Un matin, pendant une randonnée, je me suis perdu dans la forêt. Il pleuvait et j''avais très peur. Heureusement, un berger m''a trouvé et m''a ramené au camp. Depuis ce jour, je n''oublie jamais ma carte !"}'::jsonb, '["Un pastor","Un monitor","Su padre"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Un berger» es un pastor.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n3-e4', n.id, null, 'READING_COMPREHENSION', 'B1', 'grammar', '¿Por qué «il pleuvait» está en imparfait?', null, '{"passage":"Quand j''avais douze ans, je passais tous mes étés en colonie de vacances dans les Alpes. Un matin, pendant une randonnée, je me suis perdu dans la forêt. Il pleuvait et j''avais très peur. Heureusement, un berger m''a trouvé et m''a ramené au camp. Depuis ce jour, je n''oublie jamais ma carte !"}'::jsonb, '["Describe el contexto de la escena","Es una acción puntual","Es una acción futura"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'El imparfait pinta el fondo de la historia (tiempo, sentimientos); el passé composé cuenta lo que pasó.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n3-e5', n.id, null, 'TRANSLATION_FR_ES', 'B1', 'translation', 'Traduce al español', null, '{"source":"Depuis ce jour, je n''oublie jamais ma carte."}'::jsonb, '[]'::jsonb, '{"text":"Desde ese día, nunca olvido mi mapa."}'::jsonb, array['Desde ese día nunca olvido el mapa.', 'Desde aquel día, nunca olvido mi mapa.', 'Desde ese día no olvido nunca mi mapa.', 'Desde aquel día nunca olvido el mapa.', 'Desde ese día nunca me olvido el mapa.', 'Desde ese día nunca me olvido mi mapa.']::text[], '«Ne… jamais» = nunca; «la carte» aquí es el mapa.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u2-n4', u.id, 4, 'audio', 'Souvenirs d''enfance', null, null, 8
from public.course_units u where u.slug = 'b1-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n4-e1', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿Cómo iba al colegio?', null, '{"tts_text":"Quand j''étais petite, j''habitais à la campagne. Tous les matins, je prenais le bus pour aller à l''école."}'::jsonb, '["En autobús","A pie","En bici"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Je prenais le bus»: imparfait porque es una costumbre.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n4-e2', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿Qué pasó?', null, '{"tts_text":"Nous regardions la télé quand il y a eu une panne d''électricité."}'::jsonb, '["Hubo un apagón","Se rompió la tele","Llegó un invitado"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Une panne d''électricité» = un apagón; acción puntual en passé composé (il y a eu).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n4-e3', n.id, null, 'DICTATION', 'B1', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Il faisait froid et il neigeait."}'::jsonb, '[]'::jsonb, '{"text":"Il faisait froid et il neigeait."}'::jsonb, '{}'::text[], 'Dos descripciones del tiempo → imparfait: faisait, neigeait (-ait).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n4-e4', n.id, null, 'DICTATION', 'B1', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Un jour, j''ai rencontré mon meilleur ami."}'::jsonb, '[]'::jsonb, '{"text":"Un jour, j''ai rencontré mon meilleur ami."}'::jsonb, '{}'::text[], 'Acción puntual → passé composé: j''ai rencontré.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b1-u2-n4-e5', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B1', 'listening', '¿A qué hora empezaba a trabajar el abuelo?', null, '{"tts_text":"Autrefois, mon grand-père travaillait dans une usine. Il commençait à six heures du matin."}'::jsonb, '["A las seis de la mañana","A las seis de la tarde","A las ocho"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Il commençait à six heures du matin»; commencer lleva ç delante de a.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b1-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b1-u2-n5', u.id, 5, 'review', 'Révision : souvenirs', null, null, 8
from public.course_units u where u.slug = 'b1-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u3', s.id, 3, 'Hébergement et imprévus', 'Resolver problemas en un viaje · pronombres y / en', null
from public.course_sections s where s.slug = 'b1-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u4', s.id, 4, 'Vivre à l''étranger', 'Comparar culturas · comparativos y superlativos', null
from public.course_sections s where s.slug = 'b1-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_sections (slug, level, position, title, description)
values ('b1-s2', 'B1', 2, 'Études et travail', 'Formación, búsqueda de empleo y vida en la oficina')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u5', s.id, 1, 'Les études', 'Hablar de tu formación · futur simple', null
from public.course_sections s where s.slug = 'b1-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u6', s.id, 2, 'Chercher un emploi', 'Candidaturas y entrevistas · conditionnel présent', null
from public.course_sections s where s.slug = 'b1-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u7', s.id, 3, 'Au bureau', 'Comunicación profesional · pronombres relativos qui, que, où, dont', null
from public.course_sections s where s.slug = 'b1-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u8', s.id, 4, 'Souhaits et obligations', 'Expresar deseos y obligaciones · introducción al subjuntivo', null
from public.course_sections s where s.slug = 'b1-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_sections (slug, level, position, title, description)
values ('b1-s3', 'B1', 3, 'Société et médias', 'Actualidad, medio ambiente y cultura')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u9', s.id, 1, 'Les médias', 'Entender noticias · voz pasiva', null
from public.course_sections s where s.slug = 'b1-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u10', s.id, 2, 'L''environnement', 'Debatir · causa y consecuencia', null
from public.course_sections s where s.slug = 'b1-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u11', s.id, 3, 'Rapporter des paroles', 'Contar lo que alguien dijo · estilo indirecto en presente', null
from public.course_sections s where s.slug = 'b1-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b1-u12', s.id, 4, 'Culture et loisirs', 'Recomendar y opinar · gérondif', null
from public.course_sections s where s.slug = 'b1-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;

-- =================================================================== B2
insert into public.course_sections (slug, level, position, title, description)
values ('b2-s1', 'B2', 1, 'Monde professionnel', 'Trabajo, negociación y argumentación')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u1', s.id, 1, 'Le monde du travail', 'Opinar y matizar · subjuntivo de necesidad y concesión', (select id from public.lessons where title = 'Le monde du travail' and level = 'B2' order by id limit 1)
from public.course_sections s where s.slug = 'b2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u1-n1', u.id, 1, 'vocabulary', 'Vocabulaire professionnel', null, null, 8
from public.course_units u where u.slug = 'b2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n1-e1', n.id, null, 'MULTIPLE_CHOICE', 'B2', 'vocabulary', '¿Cómo se dice «dimitir»?', null, '{}'::jsonb, '["démissionner","licencier","embaucher","négocier"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Démissionner» = dimitir (lo decide el trabajador); «licencier» = despedir (lo decide la empresa); «embaucher» = contratar.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n1-e2', n.id, null, 'MATCH_PAIRS', 'B2', 'vocabulary', 'Une cada palabra con su traducción', null, '{"left":["l''entretien","le salaire","l''embauche","le patron"],"right":["la contratación","la entrevista","el jefe","el sueldo"]}'::jsonb, '[]'::jsonb, '{"pairs":[["l''entretien","la entrevista"],["le salaire","el sueldo"],["l''embauche","la contratación"],["le patron","el jefe"]]}'::jsonb, '{}'::text[], 'L''entretien (entrevista), le salaire (sueldo), l''embauche (contratación), le patron (jefe).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n1-e3', n.id, null, 'FILL_BLANK', 'B2', 'vocabulary', 'Completa la frase', null, '{"sentence":"Je fais du ___ deux jours par semaine : je travaille depuis chez moi."}'::jsonb, '["télétravail","salaire","patron"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le télétravail» = el teletrabajo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n1-e4', n.id, null, 'MULTIPLE_CHOICE', 'B2', 'vocabulary', '«Elle a signé un CDI.» ¿Qué ha firmado?', null, '{}'::jsonb, '["Un contrato indefinido","Un contrato temporal","Una dimisión"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'CDI = contrat à durée indéterminée (indefinido). El temporal es un CDD (contrat à durée déterminée).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n1-e5', n.id, null, 'TRANSLATION_FR_ES', 'B2', 'translation', 'Traduce al español', null, '{"source":"J''ai un entretien d''embauche demain."}'::jsonb, '[]'::jsonb, '{"text":"Tengo una entrevista de trabajo mañana."}'::jsonb, array['Mañana tengo una entrevista de trabajo.', 'Tengo una entrevista de trabajo para mañana.']::text[], '«Un entretien d''embauche» = una entrevista de trabajo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n1-e6', n.id, null, 'TRANSLATION_ES_FR', 'B2', 'translation', 'Traduce al francés', null, '{"source":"El sueldo es negociable."}'::jsonb, '[]'::jsonb, '{"text":"Le salaire est négociable."}'::jsonb, '{}'::text[], '«Négociable» se escribe con é.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u1-n2', u.id, 2, 'grammar', 'Le subjonctif', null, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 8
from public.course_units u where u.slug = 'b2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e1', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'MULTIPLE_CHOICE', 'B2', 'grammar', 'Elige la forma correcta: «Il faut que tu ___ le rapport.»', null, '{}'::jsonb, '["finis","finisses","finir"]'::jsonb, '{"index":1}'::jsonb, '{}'::text[], 'Il faut que + subjuntivo: que tu finisses (raíz finiss- + -es).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e2', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'FILL_BLANK', 'B2', 'grammar', 'Completa la frase', null, '{"sentence":"Bien qu''il ___ tard, je continue à travailler."}'::jsonb, '["soit","est","sera"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Bien que siempre va seguido de subjuntivo: qu''il soit.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e3', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'CONJUGATION', 'B2', 'grammar', 'Conjuga «faire» (subjuntivo)', null, '{"verb":"faire","tense":"subjuntivo","pronoun":"nous","sentence":"Il faut que nous ___ une pause."}'::jsonb, '[]'::jsonb, '{"text":"fassions"}'::jsonb, '{}'::text[], 'Faire es irregular en subjuntivo: que nous fassions.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e4', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'TRANSLATION_ES_FR', 'B2', 'translation', 'Traduce al francés', null, '{"source":"Es necesario que vengas mañana."}'::jsonb, '[]'::jsonb, '{"text":"Il faut que tu viennes demain."}'::jsonb, array['Il est nécessaire que tu viennes demain.', 'Il faut que vous veniez demain.', 'Il est nécessaire que vous veniez demain.']::text[], 'Il faut que + subjuntivo de venir: que tu viennes.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e5', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'ORDER_WORDS', 'B2', 'grammar', 'Ordena las palabras', null, '{"translation":"Te lo explico para que lo entiendas."}'::jsonb, '["te","comprennes","tu","le","Je","pour","que","l''explique"]'::jsonb, '{"text":"Je te l''explique pour que tu le comprennes"}'::jsonb, '{}'::text[], 'Pour que + subjuntivo: que tu comprennes.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e6', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'ERROR_CORRECTION', 'B2', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Je veux que je parte plus tôt."}'::jsonb, '["Je veux partir plus tôt.","Je veux que je pars plus tôt.","Je veux que je partirai plus tôt."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Si el sujeto de los dos verbos es el mismo, se usa el infinitivo: je veux partir.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n2-e7', n.id, (select id from public.grammar_topics where slug = 'b2-subjonctif'), 'MULTIPLE_CHOICE', 'B2', 'grammar', '¿Qué frase lleva indicativo y no subjuntivo?', null, '{}'::jsonb, '["Je pense qu''il viendra.","Il faut qu''il vienne.","Bien qu''il vienne, rien ne change."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Penser que en afirmativo presenta una opinión como cierta → indicativo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u1-n3', u.id, 3, 'audio', 'Le télétravail en débat', null, null, 8
from public.course_units u where u.slug = 'b2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n3-e1', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B2', 'listening', 'Según el audio, ¿qué echan de menos los empleados?', null, '{"tts_text":"Bien que le télétravail permette de gagner du temps, beaucoup de salariés regrettent le contact avec leurs collègues. Il faudrait que les entreprises trouvent un équilibre entre présence au bureau et travail à distance."}'::jsonb, '["El sueldo","El contacto con los compañeros","El transporte"]'::jsonb, '{"index":1}'::jsonb, '{}'::text[], '«Beaucoup de salariés regrettent le contact avec leurs collègues».', 2, (select audio_url from public.audio_exercises where title = 'Le télétravail en débat' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n3-e2', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B2', 'listening', '¿Qué deberían buscar las empresas?', null, '{"tts_text":"Bien que le télétravail permette de gagner du temps, beaucoup de salariés regrettent le contact avec leurs collègues. Il faudrait que les entreprises trouvent un équilibre entre présence au bureau et travail à distance."}'::jsonb, '["Más horas","Un equilibrio entre oficina y casa","Solo teletrabajo"]'::jsonb, '{"index":1}'::jsonb, '{}'::text[], '«Il faudrait que les entreprises trouvent un équilibre…».', 2, (select audio_url from public.audio_exercises where title = 'Le télétravail en débat' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n3-e3', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B2', 'listening', '¿Qué ventaja del teletrabajo se menciona?', null, '{"tts_text":"Bien que le télétravail permette de gagner du temps, beaucoup de salariés regrettent le contact avec leurs collègues. Il faudrait que les entreprises trouvent un équilibre entre présence au bureau et travail à distance."}'::jsonb, '["Ganar tiempo","Ganar más dinero","Viajar más"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Bien que le télétravail permette de gagner du temps…».', 2, (select audio_url from public.audio_exercises where title = 'Le télétravail en débat' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n3-e4', n.id, null, 'LISTEN_MULTIPLE_CHOICE', 'B2', 'grammar', 'En «bien que le télétravail permette», ¿por qué «permette» va en subjuntivo?', null, '{"tts_text":"Bien que le télétravail permette de gagner du temps, beaucoup de salariés regrettent le contact avec leurs collègues. Il faudrait que les entreprises trouvent un équilibre entre présence au bureau et travail à distance."}'::jsonb, '["Porque va después de «bien que»","Porque es una pregunta","Porque habla del futuro"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Bien que (aunque) introduce una concesión y exige subjuntivo.', 2, (select audio_url from public.audio_exercises where title = 'Le télétravail en débat' order by id limit 1), 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n3-e5', n.id, null, 'DICTATION', 'B2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Il faudrait que les entreprises trouvent un équilibre."}'::jsonb, '[]'::jsonb, '{"text":"Il faudrait que les entreprises trouvent un équilibre."}'::jsonb, '{}'::text[], '«Il faudrait que» (condicional de il faut que) también exige subjuntivo: trouvent.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u1-n4', u.id, 4, 'practice', 'Au bureau', null, null, 8
from public.course_units u where u.slug = 'b2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n4-e1', n.id, null, 'TRANSLATION_ES_FR', 'B2', 'translation', 'Traduce al francés', null, '{"source":"Aunque esté cansada, voy a la reunión."}'::jsonb, '[]'::jsonb, '{"text":"Bien que je sois fatiguée, je vais à la réunion."}'::jsonb, array['Bien que je sois fatigué, je vais à la réunion.', 'Quoique je sois fatiguée, je vais à la réunion.', 'Quoique je sois fatigué, je vais à la réunion.']::text[], 'Bien que / quoique + subjuntivo: que je sois.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n4-e2', n.id, null, 'READING_COMPREHENSION', 'B2', 'reading', '¿Qué condición pone la empresa?', null, '{"passage":"Madame Laurent, suite à notre réunion de lundi, je vous confirme que la direction accepte votre demande de télétravail, à condition que vous soyez présente au bureau le mardi et le jeudi. Il est essentiel que l''équipe puisse vous joindre facilement. Cordialement, Marc Dubois, DRH"}'::jsonb, '["Ir a la oficina martes y jueves","Trabajar los fines de semana","Reducir el sueldo"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«À condition que vous soyez présente au bureau le mardi et le jeudi».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n4-e3', n.id, null, 'READING_COMPREHENSION', 'B2', 'reading', '¿Qué es esencial para la empresa?', null, '{"passage":"Madame Laurent, suite à notre réunion de lundi, je vous confirme que la direction accepte votre demande de télétravail, à condition que vous soyez présente au bureau le mardi et le jeudi. Il est essentiel que l''équipe puisse vous joindre facilement. Cordialement, Marc Dubois, DRH"}'::jsonb, '["Que el equipo pueda localizarla fácilmente","Que llegue puntual","Que viaje más"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Il est essentiel que l''équipe puisse vous joindre facilement»: joindre = contactar.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n4-e4', n.id, null, 'FILL_BLANK', 'B2', 'grammar', 'Completa la frase', null, '{"sentence":"Le patron accepte, à condition que vous ___ disponibles le lundi."}'::jsonb, '["soyez","êtes","serez"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'À condition que + subjuntivo: que vous soyez.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u1-n4-e5', n.id, null, 'DICTATION', 'B2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Il est essentiel que tout le monde soit à l''heure."}'::jsonb, '[]'::jsonb, '{"text":"Il est essentiel que tout le monde soit à l''heure."}'::jsonb, '{}'::text[], 'Il est essentiel que + subjuntivo: soit.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u1-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u1-n5', u.id, 5, 'review', 'Révision de l''unité', null, null, 8
from public.course_units u where u.slug = 'b2-u1'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u2', s.id, 2, 'Négocier et convaincre', 'Negociar con matices · conditionnel passé', null
from public.course_sections s where s.slug = 'b2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u2-n1', u.id, 1, 'vocabulary', 'La négociation', null, null, 8
from public.course_units u where u.slug = 'b2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n1-e1', n.id, null, 'MULTIPLE_CHOICE', 'B2', 'vocabulary', '¿Cómo se dice «una subida de sueldo»?', null, '{}'::jsonb, '["une augmentation","une argumentation","une promotion","une prime"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Une augmentation (de salaire)»; «une prime» es una paga extra y «une promotion», un ascenso.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n1-e2', n.id, null, 'MATCH_PAIRS', 'B2', 'vocabulary', 'Une cada palabra con su traducción', null, '{"left":["céder","convaincre","un délai","une contrepartie"],"right":["ceder","un plazo","una contrapartida","convencer"]}'::jsonb, '[]'::jsonb, '{"pairs":[["céder","ceder"],["convaincre","convencer"],["un délai","un plazo"],["une contrepartie","una contrapartida"]]}'::jsonb, '{}'::text[], 'Céder (ceder), convaincre (convencer), un délai (un plazo), une contrepartie (una contrapartida).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n1-e3', n.id, null, 'FILL_BLANK', 'B2', 'vocabulary', 'Completa la frase', null, '{"sentence":"Après deux heures de discussion, les deux parties ont trouvé un ___."}'::jsonb, '["compromis","délai","argument"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Trouver un compromis» = llegar a un acuerdo en el que las dos partes ceden algo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n1-e4', n.id, null, 'MULTIPLE_CHOICE', 'B2', 'vocabulary', '«Le délai de livraison est de trois semaines.» ¿Qué significa «délai»?', null, '{}'::jsonb, '["Plazo","Retraso","Envío"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Falso amigo: «délai» = plazo. Retraso se dice «retard».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n1-e5', n.id, null, 'TRANSLATION_FR_ES', 'B2', 'translation', 'Traduce al español', null, '{"source":"Les syndicats revendiquent une hausse des salaires."}'::jsonb, '[]'::jsonb, '{"text":"Los sindicatos reivindican una subida de los sueldos."}'::jsonb, array['Los sindicatos reclaman una subida de los salarios.', 'Los sindicatos reivindican una subida salarial.', 'Los sindicatos reclaman una subida salarial.', 'Los sindicatos reivindican un aumento de los salarios.', 'Los sindicatos reivindican una subida de los salarios.', 'Los sindicatos reclaman una subida de los sueldos.', 'Los sindicatos reclaman un aumento de los salarios.', 'Los sindicatos reclaman un aumento salarial.']::text[], '«Revendiquer» = reivindicar o reclamar; «une hausse» = una subida.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n1-e6', n.id, null, 'TRANSLATION_ES_FR', 'B2', 'translation', 'Traduce al francés', null, '{"source":"No voy a ceder."}'::jsonb, '[]'::jsonb, '{"text":"Je ne vais pas céder."}'::jsonb, array['Je ne céderai pas.']::text[], 'Futur proche en negativo: je ne vais pas + infinitivo.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n1'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u2-n2', u.id, 2, 'grammar', 'Le conditionnel passé', null, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 8
from public.course_units u where u.slug = 'b2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e1', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'FILL_BLANK', 'B2', 'grammar', 'Completa la frase', null, '{"sentence":"Si j''avais su, j''___ négocié mon salaire."}'::jsonb, '["aurais","avais","aurai"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Hipótesis irreal del pasado: si + plus-que-parfait → conditionnel passé (j''aurais négocié).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e2', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'FILL_BLANK', 'B2', 'grammar', 'Completa la frase', null, '{"sentence":"Elle ___ venue si elle avait pu."}'::jsonb, '["serait","aurait","était"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Venir usa être: elle serait venue.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e3', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'CONJUGATION', 'B2', 'grammar', 'Conjuga «devoir» (conditionnel passé)', null, '{"verb":"devoir","tense":"conditionnel passé","pronoun":"tu","sentence":"Tu ___ lire le contrat avant de signer."}'::jsonb, '[]'::jsonb, '{"text":"aurais dû"}'::jsonb, '{}'::text[], 'Reproche sobre el pasado: tu aurais dû + infinitivo (deberías haber…).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e4', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'ERROR_CORRECTION', 'B2', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Si j''aurais eu le temps, j''aurais accepté."}'::jsonb, '["Si j''avais eu le temps, j''aurais accepté.","Si j''avais eu le temps, j''avais accepté.","Si j''aurais eu le temps, j''avais accepté."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Tras si nunca va condicional: si + plus-que-parfait (j''avais eu).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e5', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'TRANSLATION_ES_FR', 'B2', 'translation', 'Traduce al francés', null, '{"source":"Habríamos preferido otra fecha."}'::jsonb, '[]'::jsonb, '{"text":"Nous aurions préféré une autre date."}'::jsonb, array['On aurait préféré une autre date.']::text[], 'Préférer usa avoir: nous aurions préféré.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e6', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'ORDER_WORDS', 'B2', 'grammar', 'Ordena las palabras', null, '{"translation":"Si hubieras llamado, te habría ayudado."}'::jsonb, '["t''aurais","aidé","avais","Si","appelé","tu","je"]'::jsonb, '{"text":"Si tu avais appelé, je t''aurais aidé."}'::jsonb, '{}'::text[], 'Si + plus-que-parfait (tu avais appelé), conditionnel passé (je t''aurais aidé).', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n2-e7', n.id, (select id from public.grammar_topics where slug = 'b2-conditionnel-passe'), 'MULTIPLE_CHOICE', 'B2', 'grammar', '¿Qué expresa «J''aurais aimé travailler à l''étranger»?', null, '{}'::jsonb, '["Un arrepentimiento","Un plan futuro","Una orden"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'El conditionnel passé con aimer expresa un deseo que no se cumplió.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n2'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u2-n3', u.id, 3, 'story', 'La négociation de Claire', null, null, 8
from public.course_units u where u.slug = 'b2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n3-e1', n.id, null, 'READING_COMPREHENSION', 'B2', 'reading', '¿Cómo se preparó Claire?', null, '{"passage":"Claire voulait une augmentation depuis deux ans. Avant l''entretien avec sa directrice, elle a préparé des chiffres précis sur ses résultats. La directrice a d''abord refusé, en expliquant que le budget était limité. Claire n''a pas cédé : elle a proposé une contrepartie, prendre en charge un nouveau client important. Finalement, elles ont trouvé un compromis : une augmentation de 5 % dès janvier."}'::jsonb, '["Con cifras precisas sobre sus resultados","Hablando con sus compañeros","Buscando otro trabajo"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Elle a préparé des chiffres précis sur ses résultats».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n3-e2', n.id, null, 'READING_COMPREHENSION', 'B2', 'reading', '¿Qué argumento usó primero la directora?', null, '{"passage":"Claire voulait une augmentation depuis deux ans. Avant l''entretien avec sa directrice, elle a préparé des chiffres précis sur ses résultats. La directrice a d''abord refusé, en expliquant que le budget était limité. Claire n''a pas cédé : elle a proposé une contrepartie, prendre en charge un nouveau client important. Finalement, elles ont trouvé un compromis : une augmentation de 5 % dès janvier."}'::jsonb, '["Que el presupuesto era limitado","Que Claire no lo merecía","Que era demasiado pronto"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Le budget était limité».', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n3-e3', n.id, null, 'READING_COMPREHENSION', 'B2', 'reading', '¿Qué contrapartida ofreció Claire?', null, '{"passage":"Claire voulait une augmentation depuis deux ans. Avant l''entretien avec sa directrice, elle a préparé des chiffres précis sur ses résultats. La directrice a d''abord refusé, en expliquant que le budget était limité. Claire n''a pas cédé : elle a proposé une contrepartie, prendre en charge un nouveau client important. Finalement, elles ont trouvé un compromis : une augmentation de 5 % dès janvier."}'::jsonb, '["Ocuparse de un cliente nuevo importante","Trabajar los sábados","Renunciar a sus vacaciones"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Prendre en charge un nouveau client important»: prendre en charge = hacerse cargo de.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n3-e4', n.id, null, 'READING_COMPREHENSION', 'B2', 'reading', '¿Cuál fue el resultado?', null, '{"passage":"Claire voulait une augmentation depuis deux ans. Avant l''entretien avec sa directrice, elle a préparé des chiffres précis sur ses résultats. La directrice a d''abord refusé, en expliquant que le budget était limité. Claire n''a pas cédé : elle a proposé une contrepartie, prendre en charge un nouveau client important. Finalement, elles ont trouvé un compromis : une augmentation de 5 % dès janvier."}'::jsonb, '["Una subida del 5 % desde enero","Un ascenso","Ninguna subida"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Une augmentation de 5 % dès janvier»: dès = a partir de.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n3-e5', n.id, null, 'TRANSLATION_FR_ES', 'B2', 'translation', 'Traduce al español', null, '{"source":"Claire n''a pas cédé."}'::jsonb, '[]'::jsonb, '{"text":"Claire no cedió."}'::jsonb, array['Claire no ha cedido.', 'Claire no se rindió.', 'Claire no dio su brazo a torcer.']::text[], '«Céder» = ceder, dar el brazo a torcer.', 2, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n3'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u2-n4', u.id, 4, 'challenge', 'Défi : convaincre', null, null, 8
from public.course_units u where u.slug = 'b2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n4-e1', n.id, null, 'TRANSLATION_ES_FR', 'B2', 'translation', 'Traduce al francés', null, '{"source":"Si me hubieran ofrecido un contrato indefinido, habría aceptado."}'::jsonb, '[]'::jsonb, '{"text":"Si on m''avait proposé un CDI, j''aurais accepté."}'::jsonb, array['Si on m''avait offert un CDI, j''aurais accepté.', 'Si on m''avait proposé un contrat à durée indéterminée, j''aurais accepté.', 'Si on m''avait offert un contrat à durée indéterminée, j''aurais accepté.', 'S''ils m''avaient proposé un CDI, j''aurais accepté.', 'S''ils m''avaient offert un CDI, j''aurais accepté.']::text[], 'Hipótesis irreal del pasado: si + plus-que-parfait, conditionnel passé. Contrato indefinido = CDI.', 4, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n4-e2', n.id, null, 'FILL_BLANK', 'B2', 'grammar', 'Completa la frase', null, '{"sentence":"Il est indispensable que nous ___ un accord avant vendredi."}'::jsonb, '["trouvions","trouvons","trouverons"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Il est indispensable que + subjuntivo: que nous trouvions.', 4, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n4-e3', n.id, null, 'MULTIPLE_CHOICE', 'B2', 'grammar', 'Elige el conector: «Le projet est intéressant ; ___, il coûte trop cher.»', null, '{}'::jsonb, '["cependant","donc","par conséquent"]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], '«Cependant» (sin embargo) introduce una oposición; «donc» y «par conséquent» expresan consecuencia.', 4, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n4-e4', n.id, null, 'ERROR_CORRECTION', 'B2', 'grammar', 'Detecta el error y elige la frase correcta', null, '{"sentence":"Bien que le budget est limité, nous pouvons négocier."}'::jsonb, '["Bien que le budget soit limité, nous pouvons négocier.","Bien que le budget sera limité, nous pouvons négocier.","Bien que le budget était limité, nous pouvons négocier."]'::jsonb, '{"index":0}'::jsonb, '{}'::text[], 'Bien que exige subjuntivo: soit.', 4, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n4-e5', n.id, null, 'DICTATION', 'B2', 'listening', 'Escucha y escribe lo que oyes', null, '{"tts_text":"Nous aurions dû négocier un délai plus long."}'::jsonb, '[]'::jsonb, '{"text":"Nous aurions dû négocier un délai plus long."}'::jsonb, '{}'::text[], 'Reproche en pasado: nous aurions dû + infinitivo. «Délai» = plazo.', 4, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.exercises (slug, node_id, grammar_topic_id, type, level, skill, prompt, instructions, content, options, answer, accepted_answers, explanation, difficulty, audio_url, status, source)
select 'b2-u2-n4-e6', n.id, null, 'CONJUGATION', 'B2', 'grammar', 'Conjuga «partir» (conditionnel passé)', null, '{"verb":"partir","tense":"conditionnel passé","pronoun":"ils","sentence":"Sans ce compromis, ils ___ partis."}'::jsonb, '[]'::jsonb, '{"text":"seraient"}'::jsonb, '{}'::text[], 'Partir usa être: ils seraient partis.', 4, null, 'approved', 'curated'
from public.lesson_nodes n where n.slug = 'b2-u2-n4'
on conflict (slug) do update set node_id = excluded.node_id, grammar_topic_id = excluded.grammar_topic_id, type = excluded.type,
  level = excluded.level, skill = excluded.skill, prompt = excluded.prompt, instructions = excluded.instructions, content = excluded.content,
  options = excluded.options, answer = excluded.answer, accepted_answers = excluded.accepted_answers, explanation = excluded.explanation,
  difficulty = excluded.difficulty, audio_url = coalesce(public.exercises.audio_url, excluded.audio_url);
insert into public.lesson_nodes (slug, unit_id, position, kind, title, description, grammar_topic_id, session_size)
select 'b2-u2-n5', u.id, 5, 'review', 'Révision de l''unité', null, null, 8
from public.course_units u where u.slug = 'b2-u2'
on conflict (slug) do update set unit_id = excluded.unit_id, position = excluded.position, kind = excluded.kind, title = excluded.title,
  description = excluded.description, grammar_topic_id = excluded.grammar_topic_id, session_size = excluded.session_size;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u3', s.id, 3, 'Réunions et argumentation', 'Defender una postura · conectores lógicos', null
from public.course_sections s where s.slug = 'b2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u4', s.id, 4, 'L''entretien d''embauche', 'Venderte con precisión · pronombres relativos compuestos', null
from public.course_sections s where s.slug = 'b2-s1'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_sections (slug, level, position, title, description)
values ('b2-s2', 'B2', 2, 'Débats de société', 'Actualidad, opinión y matices')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u5', s.id, 1, 'L''actualité', 'Comentar noticias · voz pasiva y nominalización', null
from public.course_sections s where s.slug = 'b2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u6', s.id, 2, 'Opinions et nuances', 'Matizar · subjuntivo tras verbos de opinión', null
from public.course_sections s where s.slug = 'b2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u7', s.id, 3, 'Environnement et avenir', 'Proyectar el futuro · futur antérieur', null
from public.course_sections s where s.slug = 'b2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u8', s.id, 4, 'Technologie et éthique', 'Debatir · participio presente y gérondif', null
from public.course_sections s where s.slug = 'b2-s2'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_sections (slug, level, position, title, description)
values ('b2-s3', 'B2', 3, 'Langue avancée', 'Discurso, registro y comprensión exigente')
on conflict (slug) do update set level = excluded.level, position = excluded.position, title = excluded.title, description = excluded.description;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u9', s.id, 1, 'Rapporter un discours', 'Estilo indirecto en pasado · concordancia de tiempos', null
from public.course_sections s where s.slug = 'b2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u10', s.id, 2, 'Textes complexes', 'Comprender textos largos · expresión de la concesión', null
from public.course_sections s where s.slug = 'b2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u11', s.id, 3, 'Registre soutenu', 'Leer textos formales · passé simple', null
from public.course_sections s where s.slug = 'b2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;
insert into public.course_units (slug, section_id, position, title, description, legacy_lesson_id)
select 'b2-u12', s.id, 4, 'Comprendre les médias', 'Comprensión auditiva avanzada', null
from public.course_sections s where s.slug = 'b2-s3'
on conflict (slug) do update set section_id = excluded.section_id, position = excluded.position, title = excluded.title,
  description = excluded.description, legacy_lesson_id = excluded.legacy_lesson_id;

commit;
