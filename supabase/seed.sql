-- =====================================================================
-- OuiOui · Datos de ejemplo (una lección por nivel + insignias)
-- Ejecutar DESPUÉS de schema.sql. Las URLs de audio apuntan al bucket público
-- "audio" del proyecto (YOUR-PROJECT-REF); cámbialas si usas otro proyecto.
-- =====================================================================

-- Insignias
insert into public.achievements (id, title, description, icon, kind, threshold) values
  ('first_steps', 'Premiers pas',     'Completa tu primera sección',        '🐣', 'sections',      1),
  ('studious',    'Studieux',         'Completa 10 secciones',              '📚', 'sections',      10),
  ('points_100',  'Cent points',      'Consigue 100 puntos',                '⭐', 'points',        100),
  ('points_500',  'Cinq cents',       'Consigue 500 puntos',                '🏅', 'points',        500),
  ('points_1000', 'Champion',         'Consigue 1000 puntos',               '🏆', 'points',        1000),
  ('weekly_200',  'Semaine en feu',   'Gana 200 puntos en una misma semana','🔥', 'weekly_points', 200);

-- Lecciones
insert into public.lessons (level, title, description, position) values
  ('A2', 'Se présenter',        'Hablar de ti, tu familia y tu rutina',       1),
  ('B1', 'Les voyages',         'Contar un viaje usando el passé composé',    1),
  ('B2', 'Le monde du travail', 'Expresar opiniones y matices con subjuntivo', 1);

-- Vocabulario
insert into public.vocabulary_items (lesson_id, word_fr, translation_es, example_fr)
select l.id, v.word_fr, v.translation_es, v.example_fr
from public.lessons l
join (values
  ('Se présenter', 'le frère',        'el hermano',        'Mon frère s''appelle Paul.'),
  ('Se présenter', 'le travail',      'el trabajo',        'Je vais au travail en bus.'),
  ('Se présenter', 'se lever',        'levantarse',        'Je me lève à sept heures.'),
  ('Se présenter', 'le quartier',     'el barrio',         'J''habite dans un quartier calme.'),
  ('Se présenter', 'le week-end',     'el fin de semana',  'Le week-end, je fais du sport.'),
  ('Se présenter', 'la voisine',      'la vecina',         'Ma voisine est très gentille.'),
  ('Les voyages',  'la valise',       'la maleta',         'J''ai oublié ma valise à l''hôtel.'),
  ('Les voyages',  'le billet',       'el billete',        'Nous avons acheté les billets en ligne.'),
  ('Les voyages',  'atterrir',        'aterrizar',         'L''avion a atterri à midi.'),
  ('Les voyages',  'le séjour',       'la estancia',       'Notre séjour a duré une semaine.'),
  ('Les voyages',  'la plage',        'la playa',          'On est allés à la plage tous les jours.'),
  ('Les voyages',  'rater',           'perder (un tren)',  'J''ai raté mon train de cinq minutes.'),
  ('Le monde du travail', 'l''entretien',  'la entrevista',   'J''ai un entretien d''embauche demain.'),
  ('Le monde du travail', 'le salaire',    'el sueldo',       'Le salaire est négociable.'),
  ('Le monde du travail', 'démissionner',  'dimitir',         'Elle a décidé de démissionner.'),
  ('Le monde du travail', 'le télétravail','el teletrabajo',  'Je fais du télétravail deux jours par semaine.'),
  ('Le monde du travail', 'l''embauche',   'la contratación', 'L''embauche se fera en septembre.'),
  ('Le monde du travail', 'le patron',     'el jefe',         'Il faut que le patron soit d''accord.')
) as v(lesson_title, word_fr, translation_es, example_fr) on v.lesson_title = l.title;

-- Audios (sube los mp3 al bucket público "audio" y pega su URL)
insert into public.audio_exercises (lesson_id, title, audio_url, transcript)
select l.id, a.title, a.audio_url, a.transcript
from public.lessons l
join (values
  ('Se présenter', 'Julie se présente',
   'https://YOUR-PROJECT-REF.supabase.co/storage/v1/object/public/audio/a2-julie.mp3',
   'Bonjour, je m''appelle Julie. J''ai vingt-cinq ans et j''habite à Lyon avec mon frère. Je travaille dans une boulangerie, alors je me lève très tôt, à cinq heures. Le week-end, j''aime faire du vélo.'),
  ('Les voyages', 'Un voyage en Bretagne',
   'https://YOUR-PROJECT-REF.supabase.co/storage/v1/object/public/audio/b1-bretagne.mp3',
   'L''été dernier, nous sommes partis en Bretagne. Nous avons pris le train, mais j''ai failli le rater ! Il a plu les deux premiers jours, puis il a fait très beau. Nous sommes restés dix jours.'),
  ('Le monde du travail', 'Le télétravail en débat',
   'https://YOUR-PROJECT-REF.supabase.co/storage/v1/object/public/audio/b2-teletravail.mp3',
   'Bien que le télétravail permette de gagner du temps, beaucoup de salariés regrettent le contact avec leurs collègues. Il faudrait que les entreprises trouvent un équilibre entre présence au bureau et travail à distance.')
) as a(lesson_title, title, audio_url, transcript) on a.lesson_title = l.title;

-- Preguntas de cada audio (correct_index empieza en 0)
insert into public.audio_questions (audio_exercise_id, question, options, correct_index)
select e.id, q.question, q.options, q.correct_index
from public.audio_exercises e
join (values
  ('Julie se présente', '¿Dónde vive Julie?',            array['En París', 'En Lyon', 'En Marsella'], 1),
  ('Julie se présente', '¿Dónde trabaja?',               array['En una panadería', 'En un banco', 'En una escuela'], 0),
  ('Julie se présente', '¿A qué hora se levanta?',       array['A las 7', 'A las 6', 'A las 5'], 2),
  ('Un voyage en Bretagne', '¿Cómo viajaron?',           array['En coche', 'En tren', 'En avión'], 1),
  ('Un voyage en Bretagne', '¿Qué tiempo hizo al principio?', array['Llovió', 'Hizo sol', 'Nevó'], 0),
  ('Un voyage en Bretagne', '¿Cuántos días se quedaron?', array['Siete', 'Diez', 'Catorce'], 1),
  ('Le télétravail en débat', 'Según el audio, ¿qué echan de menos los empleados?', array['El sueldo', 'El contacto con los compañeros', 'El transporte'], 1),
  ('Le télétravail en débat', '¿Qué deberían buscar las empresas?', array['Más horas', 'Un equilibrio oficina/casa', 'Solo teletrabajo'], 1)
) as q(exercise_title, question, options, correct_index) on q.exercise_title = e.title;

-- Gramática
insert into public.grammar_sections (lesson_id, title, explanation, examples, position)
select l.id, g.title, g.explanation, g.examples::jsonb, g.position
from public.lessons l
join (values
  ('Se présenter', 'Los verbos pronominales',
   'Los verbos como se lever o s''appeler llevan un pronombre que concuerda con el sujeto: je me, tu te, il/elle se, nous nous, vous vous, ils/elles se.',
   '[{"fr":"Je me lève à 7 h.","es":"Me levanto a las 7."},{"fr":"Nous nous appelons Léa et Tom.","es":"Nos llamamos Léa y Tom."}]', 1),
  ('Les voyages', 'Passé composé: avoir o être',
   'La mayoría de verbos usan avoir. Los de movimiento (aller, partir, arriver, rester…) y los pronominales usan être, y entonces el participio concuerda con el sujeto.',
   '[{"fr":"Nous avons pris le train.","es":"Cogimos el tren."},{"fr":"Elle est partie en Bretagne.","es":"Ella se fue a Bretaña."}]', 1),
  ('Le monde du travail', 'El subjuntivo tras expresiones de necesidad y concesión',
   'Il faut que, bien que, pour que y avant que van seguidos de subjuntivo. Se forma con la raíz de ils en presente + -e, -es, -e, -ions, -iez, -ent.',
   '[{"fr":"Il faut que tu finisses ce rapport.","es":"Hace falta que termines este informe."},{"fr":"Bien qu''il soit tard, je continue.","es":"Aunque sea tarde, sigo."}]', 1)
) as g(lesson_title, title, explanation, examples, position) on g.lesson_title = l.title;
