-- =====================================================================
-- OuiOui v5 · IA en la lengua de apoyo y Conversation con situaciones
--
-- 1. Escenarios 6–8 de Conversation en inglés.
-- 2. Situaciones curadas por escenario (restaurante: reserva, sin reserva,
--    alergia, menú, pedido, postre, cuenta, error…): cada conversación elige
--    una distinta de la última, con su primera frase por nivel y una ayuda
--    («Te pregunta si tienes reserva») en la lengua de apoyo.
-- 3. Cada conversación guarda su lengua de apoyo (feedback y resumen coherentes)
--    y admite mensajes de ayuda (role 'help').
-- 4. Tarjetas de IA bilingües: una sola generación con meaning_es y meaning_en
--    (i18n.en); la caché compartida de mazos sirve a ES y a EN sin mezclar
--    idiomas, y reconoce el tema canónico (canonical_topic).
-- 5. Sugerencias de temas bilingües (label_es + label_en) en una caché común.
-- Idempotente; no borra datos.
-- =====================================================================

-- ------------------------------------------------------------------ 1. escenarios en inglés
update public.conversation_scenarios s set i18n = jsonb_build_object('en', jsonb_build_object(
  'title_es', v.title, 'user_role_es', v.role, 'goal_es', v.goal))
from (values
  ('travail', 'At work', 'You are a colleague.', 'Organise a meeting, share out the tasks and suggest a solution to a problem.'),
  ('medecin', 'At the doctor''s', 'You are a patient with a minor health problem.',
   'Explain your symptoms, answer the questions and understand the advice.'),
  ('achats', 'Shopping', 'You are a customer looking for clothes.',
   'Ask for a size, ask about prices, try something on and exchange an item.')
) as v(slug, title, role, goal)
where s.slug = v.slug;

-- ------------------------------------------------------------------ 2. situaciones
alter table public.conversation_scenarios add column if not exists variants jsonb not null default '[]'::jsonb;

update public.conversation_scenarios s set variants = v.variants
from jsonb_each('{"restaurant": [{"key": "reservation", "twist_fr": "Le client a réservé : vérifie le nom et accompagne-le à sa table.", "goal": {"es": "Confirma tu reserva, pide una mesa tranquila y pide algo de beber.", "en": "Confirm your booking, ask for a quiet table and order a drink."}, "opener": {"A2": "Bonsoir ! Vous avez réservé ? C''est à quel nom ?", "B1": "Bonsoir et bienvenue ! Vous avez une réservation ? À quel nom, s''il vous plaît ?", "B2": "Bonsoir et bienvenue ! Vous avez réservé, je suppose ? Je vérifie tout de suite : c''est à quel nom ?"}, "help": {"es": "Te pregunta si tienes reserva y a qué nombre está.", "en": "She''s asking whether you have a reservation and what name it''s under."}}, {"key": "sans_reservation", "twist_fr": "Le client n''a pas réservé et le restaurant est presque complet : propose une solution (attendre, le bar, la terrasse).", "goal": {"es": "Explica que no tienes reserva, negocia una mesa (terraza, barra o esperar) y pregunta cuánto hay que esperar.", "en": "Explain that you haven''t booked, negotiate a table (terrace, bar or waiting) and ask how long the wait is."}, "opener": {"A2": "Bonsoir ! Vous êtes combien ? Vous n''avez pas réservé ?", "B1": "Bonsoir ! Ce soir, c''est un peu plein… Vous avez réservé ?", "B2": "Bonsoir ! Nous sommes presque complets ce soir. Vous n''aviez pas réservé, je suppose ?"}, "help": {"es": "Te dice que el restaurante está casi lleno y te pregunta si tienes reserva.", "en": "She says the restaurant is almost full and asks whether you booked."}}, {"key": "allergie", "twist_fr": "Le client a une allergie alimentaire : réponds précisément sur les ingrédients et propose des plats sans risque.", "goal": {"es": "Explica tu alergia, pregunta qué platos puedes comer y pide uno con seguridad.", "en": "Explain your allergy, ask which dishes are safe for you and order one."}, "opener": {"A2": "Bonsoir ! Voici la carte. Vous avez des allergies ?", "B1": "Bonsoir ! Voici la carte du jour. Vous avez des allergies ou un régime particulier ?", "B2": "Bonsoir ! Avant de prendre la commande, je demande toujours : y a-t-il des allergies ou des régimes particuliers à la table ?"}, "help": {"es": "Te da la carta y te pregunta si tienes alergias o alguna restricción.", "en": "She''s giving you the menu and asking about allergies or dietary restrictions."}}, {"key": "menu", "twist_fr": "Le client hésite : explique les plats du jour et le menu à prix fixe, et fais des recommandations.", "goal": {"es": "Pregunta por el menú del día, pide una recomendación y elige entrante y plato principal.", "en": "Ask about the set menu, ask for a recommendation and choose a starter and a main course."}, "opener": {"A2": "Bonsoir ! Le menu du jour est à vingt euros. Vous voulez la carte ?", "B1": "Bonsoir ! Ce soir, nous avons un menu à vingt-cinq euros : entrée, plat, dessert. Je vous l''explique ?", "B2": "Bonsoir ! Le chef propose ce soir un menu de saison ; je peux vous le détailler si vous voulez."}, "help": {"es": "Te presenta el menú del día y su precio, y se ofrece a explicártelo.", "en": "She''s telling you about the set menu and its price and offering to explain it."}}, {"key": "commande", "twist_fr": "Prends la commande complète : cuisson de la viande, accompagnement, boisson.", "goal": {"es": "Pide un plato con su punto de cocción, una guarnición y una bebida.", "en": "Order a dish saying how you''d like it cooked, a side dish and a drink."}, "opener": {"A2": "Vous avez choisi ? Qu''est-ce que vous prenez ?", "B1": "Vous avez fait votre choix ? Je prends votre commande.", "B2": "Alors, vous avez eu le temps de regarder la carte ? Je vous écoute."}, "help": {"es": "Te pregunta si ya has elegido y qué vas a tomar.", "en": "She''s asking whether you''ve decided and what you''d like to order."}}, {"key": "dessert", "twist_fr": "Le repas est fini : propose les desserts et les cafés, et décris un dessert maison.", "goal": {"es": "Di qué te ha parecido la comida, pregunta por los postres y pide uno con un café.", "en": "Say what you thought of the meal, ask about the desserts and order one with a coffee."}, "opener": {"A2": "C''était bon ? Vous voulez un dessert ?", "B1": "Tout s''est bien passé ? Je vous apporte la carte des desserts ?", "B2": "J''espère que le repas vous a plu. Vous garderez bien une petite place pour un dessert maison ?"}, "help": {"es": "Te pregunta si te ha gustado la comida y si quieres postre.", "en": "She''s asking whether you enjoyed the meal and if you''d like a dessert."}}, {"key": "addition", "twist_fr": "Le client veut payer : gère l''addition, le paiement par carte, le partage de la note et le pourboire.", "goal": {"es": "Pide la cuenta, pregunta si puedes pagar con tarjeta y divide la cuenta.", "en": "Ask for the bill, ask whether you can pay by card and split the bill."}, "opener": {"A2": "Je vous apporte l''addition ?", "B1": "Je vous apporte l''addition ? Vous payez ensemble ou séparément ?", "B2": "Je vous prépare l''addition ? Dites-moi si vous préférez régler ensemble ou chacun de votre côté."}, "help": {"es": "Te pregunta si te trae la cuenta y si pagáis juntos o por separado.", "en": "She''s asking whether to bring the bill and whether you''re paying together or separately."}}, {"key": "erreur", "twist_fr": "Il y a une erreur : le plat servi n''est pas celui que le client a commandé. Excuse-toi et trouve une solution.", "goal": {"es": "Explica con educación que no es el plato que pediste y pide una solución.", "en": "Politely explain that it isn''t the dish you ordered and ask for a solution."}, "opener": {"A2": "Voilà votre plat. Bon appétit !", "B1": "Et voici votre plat. Bon appétit ! Tout va bien ?", "B2": "Et voici votre assiette, bon appétit ! Tout est à votre convenance ?"}, "help": {"es": "Te sirve el plato y pregunta si todo está bien… pero no es lo que pediste.", "en": "She''s serving your dish and asking if everything is fine… but it isn''t what you ordered."}}], "hotel": [{"key": "checkin", "twist_fr": "Le client arrive pour faire son check-in.", "goal": {"es": "Haz el check-in, pregunta por el desayuno y por el wifi.", "en": "Check in and ask about breakfast and the wifi."}, "opener": {"A2": "Bonjour ! Bienvenue à l''hôtel. C''est à quel nom ?", "B1": "Bonjour et bienvenue ! Vous avez fait bon voyage ? Vous avez une réservation chez nous ?", "B2": "Bonjour ! Bienvenue parmi nous. Vous avez réservé directement chez nous ou via une agence ?"}, "help": {"es": "Te da la bienvenida y pregunta a qué nombre está la reserva.", "en": "He''s welcoming you and asking what name the booking is under."}}, {"key": "probleme", "twist_fr": "Le client revient de sa chambre avec un problème (bruit, climatisation, douche). Trouve une solution.", "goal": {"es": "Explica el problema de la habitación y pide un cambio o una solución.", "en": "Explain the problem with your room and ask for a change or a solution."}, "opener": {"A2": "Bonsoir ! Il y a un problème avec la chambre ?", "B1": "Bonsoir ! Je peux vous aider ? Tout va bien dans votre chambre ?", "B2": "Bonsoir ! Vous avez l''air contrarié… Il y a un souci avec la chambre ?"}, "help": {"es": "Te pregunta si hay algún problema con la habitación.", "en": "He''s asking whether there''s a problem with your room."}}, {"key": "depart", "twist_fr": "Le client part : gère le check-out, la facture, la consigne des bagages et un taxi.", "goal": {"es": "Haz el check-out, revisa la factura y pide que te guarden el equipaje.", "en": "Check out, go through the bill and ask them to keep your luggage."}, "opener": {"A2": "Bonjour ! Vous partez aujourd''hui ?", "B1": "Bonjour ! Vous nous quittez déjà ? Je vous prépare la facture ?", "B2": "Bonjour ! C''est déjà le jour du départ ? J''espère que le séjour vous a plu. Je vous prépare la note ?"}, "help": {"es": "Te pregunta si te vas hoy y si te prepara la factura.", "en": "He''s asking whether you''re leaving today and if he should prepare your bill."}}, {"key": "renseignements", "twist_fr": "Le client demande des conseils pour visiter la ville : lieux, transports, restaurants.", "goal": {"es": "Pide consejos para visitar la ciudad, pregunta cómo llegar y por un buen restaurante.", "en": "Ask for tips on visiting the city, how to get around and a good restaurant."}, "opener": {"A2": "Bonjour ! Je peux vous aider ?", "B1": "Bonjour ! Vous voulez des idées pour visiter la ville ?", "B2": "Bonjour ! Vous avez déjà prévu votre programme ou je peux vous suggérer quelques adresses ?"}, "help": {"es": "Te ofrece ayuda o ideas para visitar la ciudad.", "en": "He''s offering help or ideas for visiting the city."}}], "entretien": [{"key": "presentation", "twist_fr": "Entretien classique : présentation, parcours et motivation.", "goal": {"es": "Preséntate, habla de tu experiencia y tus puntos fuertes, y haz una pregunta sobre el puesto.", "en": "Introduce yourself, talk about your experience and strengths, and ask a question about the job."}, "opener": {"A2": "Bonjour, asseyez-vous. Vous pouvez vous présenter ?", "B1": "Bonjour et merci d''être venu. Pour commencer, parlez-moi un peu de vous et de votre parcours.", "B2": "Bonjour, merci d''être venu. J''ai lu votre CV avec attention ; j''aimerais comprendre ce qui vous a motivé à postuler chez nous."}, "help": {"es": "Te pide que te presentes y hables de tu trayectoria o tu motivación.", "en": "She''s asking you to introduce yourself and talk about your background or motivation."}}, {"key": "defauts", "twist_fr": "Pose des questions difficiles : qualités, défauts, une situation de conflit au travail.", "goal": {"es": "Habla de tus cualidades, de un defecto y de cómo lo mejoras.", "en": "Talk about your strengths, one weakness and how you''re working on it."}, "opener": {"A2": "Bonjour ! Quelles sont vos qualités ?", "B1": "Bonjour. Pour commencer, citez-moi une qualité et un défaut.", "B2": "Bonjour. Je vais être directe : quel est, selon vous, votre principal point faible ?"}, "help": {"es": "Te pregunta por tus cualidades y tus defectos.", "en": "She''s asking about your strengths and weaknesses."}}, {"key": "conditions", "twist_fr": "Fin d''entretien : parlez du salaire, des horaires, du télétravail et de la date de début.", "goal": {"es": "Pregunta por el sueldo, el horario y el teletrabajo, y negocia con educación.", "en": "Ask about the salary, the hours and remote work, and negotiate politely."}, "opener": {"A2": "Vous avez des questions sur le poste ?", "B1": "Nous arrivons à la fin. Vous avez des questions sur les conditions du poste ?", "B2": "Avant de conclure, abordons les conditions : avez-vous des attentes particulières en matière de salaire ou d''organisation ?"}, "help": {"es": "Te pregunta si tienes preguntas sobre el puesto o sus condiciones.", "en": "She''s asking whether you have any questions about the job or its conditions."}}], "voyage": [{"key": "billet", "twist_fr": "Vente de billet au guichet.", "goal": {"es": "Compra un billete y pregunta por los horarios y el andén.", "en": "Buy a ticket and ask about times and the platform."}, "opener": {"A2": "Bonjour ! Vous allez où ?", "B1": "Bonjour ! Je peux vous aider ? Vous cherchez un billet pour aujourd''hui ?", "B2": "Bonjour ! Attention, il y a des perturbations sur plusieurs lignes ce matin. Où souhaitez-vous aller ?"}, "help": {"es": "Te pregunta adónde vas.", "en": "She''s asking where you''re going."}}, {"key": "retard", "twist_fr": "Le train du client est annulé ou très en retard : explique les options (remboursement, autre train).", "goal": {"es": "Pregunta qué opciones tienes y consigue otro tren o un reembolso.", "en": "Ask about your options and get another train or a refund."}, "opener": {"A2": "Bonjour. Votre train est annulé, désolée.", "B1": "Bonjour. Je suis désolée, votre train a deux heures de retard.", "B2": "Bonjour. Malheureusement, suite à un incident technique, votre train est supprimé. Voyons ensemble les solutions."}, "help": {"es": "Te dice que tu tren está cancelado o lleva retraso.", "en": "She''s telling you that your train is cancelled or delayed."}}, {"key": "objet_perdu", "twist_fr": "Le client a oublié un objet dans le train : remplis une déclaration de perte avec lui.", "goal": {"es": "Explica qué has perdido, descríbelo y da los datos del viaje.", "en": "Explain what you''ve lost, describe it and give the details of your journey."}, "opener": {"A2": "Bonjour ! Vous avez perdu quelque chose ?", "B1": "Bonjour ! C''est pour un objet perdu ? Dans quel train ?", "B2": "Bonjour ! Vous venez pour une déclaration de perte ? Décrivez-moi l''objet et le trajet."}, "help": {"es": "Te pregunta si has perdido algo y en qué tren.", "en": "She''s asking whether you''ve lost something and on which train."}}], "universite": [{"key": "accueil", "twist_fr": "Accueil d''un étudiant Erasmus qui vient d''arriver.", "goal": {"es": "Pregunta por las asignaturas, la biblioteca y la vida en el campus.", "en": "Ask about the courses, the library and life on campus."}, "opener": {"A2": "Salut ! Tu es nouveau ? Tu viens d''où ?", "B1": "Salut ! Tu es l''étudiant Erasmus dont on m''a parlé ? Ça se passe bien, ton installation ?", "B2": "Salut ! Bienvenue sur le campus. Alors, premières impressions ? Tu as déjà choisi tes cours pour le semestre ?"}, "help": {"es": "Te saluda y te pregunta si eres nuevo y de dónde eres.", "en": "He''s greeting you and asking whether you''re new and where you''re from."}}, {"key": "logement", "twist_fr": "L''étudiant cherche un logement : parle des colocations, des résidences et des prix.", "goal": {"es": "Explica qué alojamiento buscas y tu presupuesto, y pide consejo.", "en": "Explain what accommodation you''re looking for and your budget, and ask for advice."}, "opener": {"A2": "Salut ! Tu as trouvé un appartement ?", "B1": "Salut ! Alors, tu cherches toujours un logement ?", "B2": "Salut ! Il paraît que tu as du mal à trouver un logement ? Raconte, je connais peut-être quelques bons plans."}, "help": {"es": "Te pregunta si ya has encontrado alojamiento.", "en": "He''s asking whether you''ve found somewhere to live yet."}}, {"key": "examens", "twist_fr": "Les examens approchent : organisez des révisions ensemble.", "goal": {"es": "Habla de tus exámenes, propón estudiar juntos y fija un día y un lugar.", "en": "Talk about your exams, suggest studying together and agree on a day and a place."}, "opener": {"A2": "Salut ! Tu as un examen bientôt ?", "B1": "Salut ! Les examens commencent dans deux semaines. Tu as commencé à réviser ?", "B2": "Salut ! Avec les partiels qui approchent, ça te dirait qu''on monte un groupe de révision ?"}, "help": {"es": "Te pregunta por los exámenes y si ya estás estudiando.", "en": "He''s asking about your exams and whether you''ve started revising."}}], "travail": [{"key": "reunion", "twist_fr": "Vous préparez ensemble la réunion avec le client.", "goal": {"es": "Organiza una reunión, reparte tareas y propone una solución a un problema.", "en": "Organise a meeting, share out the tasks and suggest a solution to a problem."}, "opener": {"A2": "Bonjour ! Tu as cinq minutes ? On doit parler de la réunion de demain.", "B1": "Salut ! Tu as un moment ? Il faut qu''on prépare la réunion de jeudi avec le client.", "B2": "Salut ! Le client vient de repousser la date de livraison, et on doit revoir tout le planning avant jeudi. On en parle ?"}, "help": {"es": "Te pide un momento para hablar de la reunión.", "en": "She''s asking for a moment to talk about the meeting."}}, {"key": "conflit", "twist_fr": "Un collègue n''a pas fait sa partie du travail : discutez calmement d''une solution.", "goal": {"es": "Habla del retraso sin culpar a nadie y propone un nuevo plan.", "en": "Talk about the delay without blaming anyone and suggest a new plan."}, "opener": {"A2": "Salut. Le rapport n''est pas fini…", "B1": "Salut. Tu as vu ? Le rapport pour le client n''est toujours pas prêt.", "B2": "Salut. Je voulais t''en parler directement : on a encore pris du retard sur le rapport, et le client commence à s''impatienter."}, "help": {"es": "Te dice que el informe todavía no está terminado.", "en": "She''s telling you the report still isn''t finished."}}, {"key": "conges", "twist_fr": "Le collègue veut poser des congés pendant une période chargée : négociez.", "goal": {"es": "Explica por qué necesitas esas vacaciones y negocia una solución.", "en": "Explain why you need that time off and negotiate a solution."}, "opener": {"A2": "Tu veux des vacances en août ?", "B1": "Tu m''as dit que tu voulais poser des congés en août ? C''est une période chargée…", "B2": "J''ai vu ta demande de congés pour fin août ; ça tombe en plein lancement du projet. On en discute ?"}, "help": {"es": "Te pregunta por tus vacaciones, que coinciden con una época de mucho trabajo.", "en": "She''s asking about your holiday request, which falls in a busy period."}}], "medecin": [{"key": "consultation", "twist_fr": "Consultation pour un problème de santé léger.", "goal": {"es": "Explica tus síntomas, responde a las preguntas y entiende las recomendaciones.", "en": "Explain your symptoms, answer the questions and understand the advice."}, "opener": {"A2": "Bonjour, entrez. Qu''est-ce qui ne va pas ?", "B1": "Bonjour, asseyez-vous. Alors, qu''est-ce qui vous amène aujourd''hui ?", "B2": "Bonjour, installez-vous. Vous m''avez dit au téléphone que ça durait depuis quelques jours : racontez-moi."}, "help": {"es": "Te pregunta qué te pasa.", "en": "He''s asking what''s wrong."}}, {"key": "pharmacie", "twist_fr": "Tu es pharmacien : le client a une ordonnance ou demande un conseil pour un petit problème.", "goal": {"es": "Explica tu problema, pregunta cómo tomar el medicamento y cuánto cuesta.", "en": "Explain your problem, ask how to take the medicine and how much it costs."}, "opener": {"A2": "Bonjour ! Vous avez une ordonnance ?", "B1": "Bonjour ! Je peux vous aider ? Vous avez une ordonnance ?", "B2": "Bonjour ! C''est pour une ordonnance ou vous souhaitez un conseil ?"}, "help": {"es": "Te pregunta si tienes receta o si quieres un consejo.", "en": "He''s asking whether you have a prescription or would like some advice."}}, {"key": "rendezvous", "twist_fr": "Au téléphone, tu es la secrétaire médicale : le client prend rendez-vous (disponibilités, motif).", "goal": {"es": "Pide una cita, explica el motivo y acuerda un día y una hora.", "en": "Book an appointment, explain why and agree on a day and a time."}, "opener": {"A2": "Cabinet du docteur Martin, bonjour !", "B1": "Cabinet du docteur Martin, bonjour. C''est pour un rendez-vous ?", "B2": "Cabinet médical du docteur Martin, bonjour. Je vous écoute : c''est pour une première consultation ?"}, "help": {"es": "Es la consulta del médico al teléfono: te pregunta si quieres una cita.", "en": "It''s the doctor''s surgery on the phone: they''re asking if you''d like an appointment."}}], "achats": [{"key": "conseil", "twist_fr": "Le client cherche un vêtement et a besoin de conseils.", "goal": {"es": "Pide una talla, pregunta precios y pruébate algo.", "en": "Ask for a size, ask about prices and try something on."}, "opener": {"A2": "Bonjour ! Je peux vous aider ?", "B1": "Bonjour ! Vous cherchez quelque chose de précis ou vous regardez ?", "B2": "Bonjour ! Nous avons de nouvelles collections et quelques promotions intéressantes cette semaine. Vous cherchez quelque chose pour une occasion particulière ?"}, "help": {"es": "Te pregunta si puede ayudarte o si buscas algo concreto.", "en": "She''s asking whether she can help or if you''re looking for something specific."}}, {"key": "echange", "twist_fr": "Le client revient pour échanger ou rendre un article.", "goal": {"es": "Explica qué problema tiene el artículo y pide un cambio o un reembolso.", "en": "Explain what''s wrong with the item and ask for an exchange or a refund."}, "opener": {"A2": "Bonjour ! Je peux vous aider ?", "B1": "Bonjour ! C''est pour un échange ?", "B2": "Bonjour ! Vous venez pour un échange ou un remboursement ? Vous avez gardé le ticket ?"}, "help": {"es": "Te pregunta si vienes a cambiar o devolver algo.", "en": "She''s asking whether you''re here to exchange or return something."}}, {"key": "cadeau", "twist_fr": "Le client cherche un cadeau : pose des questions sur la personne et le budget.", "goal": {"es": "Explica para quién es el regalo y tu presupuesto, y elige algo.", "en": "Explain who the present is for and your budget, and choose something."}, "opener": {"A2": "Bonjour ! C''est pour vous ou pour un cadeau ?", "B1": "Bonjour ! Vous cherchez un cadeau ? Pour qui ?", "B2": "Bonjour ! Vous avez l''air de chercher l''inspiration… C''est pour offrir ?"}, "help": {"es": "Te pregunta si buscas un regalo y para quién es.", "en": "She''s asking whether you''re looking for a present and who it''s for."}}]}'::jsonb) as v(slug, variants)
where s.slug = v.slug;

-- ------------------------------------------------------------------ 3. conversaciones
alter table public.conversations add column if not exists support_language text not null default 'es';
alter table public.conversations add column if not exists variant text;
do $$ begin
  alter table public.conversations add constraint conversations_support_language_check check (support_language in ('es', 'en'));
exception when duplicate_object then null; end $$;

alter table public.conversation_messages drop constraint if exists conversation_messages_role_check;
alter table public.conversation_messages add constraint conversation_messages_role_check
  check (role in ('user', 'assistant', 'tip', 'help'));

create or replace function public.get_conversation(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lang text := public._support_lang(auth.uid());
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'id', c.id, 'level', c.level, 'mode', c.mode, 'status', c.status, 'user_turns', c.user_turns,
      'summary', c.summary, 'added_words', c.added_words, 'created_at', c.created_at,
      'support_language', c.support_language,
      'scenario', json_build_object('id', s.id, 'slug', s.slug, 'title_fr', s.title_fr,
                                    'title_es', public._tr(s.i18n, 'title_es', s.title_es, v_lang), 'icon', s.icon,
                                    'user_role_es', public._tr(s.i18n, 'user_role_es', s.user_role_es, v_lang),
                                    'goal_es', public._tr(s.i18n, 'goal_es', s.goal_es, v_lang), 'expressions', s.expressions),
      -- Situación concreta de esta conversación (objetivo en la lengua de apoyo)
      'situation', (select json_build_object('key', x->>'key', 'goal', coalesce(x->'goal'->>v_lang, x->'goal'->>'es'))
                    from jsonb_array_elements(s.variants) x where x->>'key' = c.variant),
      'messages', (select coalesce(json_agg(json_build_object('id', m.id, 'role', m.role, 'content', m.content) order by m.id), '[]'::json)
                   from public.conversation_messages m where m.conversation_id = c.id))
    from public.conversations c join public.conversation_scenarios s on s.id = c.scenario_id
    where c.id = p_id and c.user_id = v_user);
end; $$;

-- ------------------------------------------------------------------ 4. tarjetas bilingües y caché de mazos
alter table public.vocabulary_decks add column if not exists canonical_topic text;
alter table public.vocabulary_decks add column if not exists canonical_norm text;
create index if not exists vocabulary_decks_canonical on public.vocabulary_decks (level, canonical_norm) where source = 'ai';

create or replace function public._deck_canonical_norm()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.canonical_norm := nullif(public._normalize_topic(new.canonical_topic), '');
  return new;
end; $$;
drop trigger if exists vocabulary_decks_canonical_norm on public.vocabulary_decks;
create trigger vocabulary_decks_canonical_norm before insert or update of canonical_topic on public.vocabulary_decks
  for each row execute function public._deck_canonical_norm();

/**
 * Inserta tarjetas (o reutiliza las existentes por lema + categoría). Con meaning_en /
 * example_en / notes_en guarda la versión inglesa en i18n.en; si la tarjeta ya existía
 * sin inglés, se completa (nunca se pisa una traducción existente ni el contenido curado).
 */
create or replace function public._upsert_cards(p_cards jsonb, p_level text, p_source text)
returns bigint[] language plpgsql security definer set search_path = '' as $$
declare
  v_card jsonb;
  v_id   bigint;
  v_ids  bigint[] := '{}';
  v_i18n jsonb;
begin
  for v_card in select * from jsonb_array_elements(p_cards) loop
    v_i18n := case when nullif(btrim(v_card->>'meaning_en'), '') is not null then
      jsonb_build_object('en', jsonb_strip_nulls(jsonb_build_object(
        'spanish', btrim(v_card->>'meaning_en'),
        'example_es', nullif(btrim(v_card->>'example_en'), ''),
        'notes', nullif(btrim(v_card->>'notes_en'), ''))))
      else '{}'::jsonb end;
    v_id := null;
    insert into public.vocabulary_cards
      (french, french_norm, part_of_speech, gender, spanish, ipa, example_fr, example_es, notes, level, difficulty, tags, source,
       status, i18n)
    values (
      v_card->>'french', public._normalize_lemma(v_card->>'french'), v_card->>'part_of_speech',
      nullif(v_card->>'gender', ''), v_card->>'spanish', v_card->>'ipa', v_card->>'example_fr', v_card->>'example_es',
      nullif(v_card->>'notes', ''), p_level, coalesce((v_card->>'difficulty')::smallint, 2),
      coalesce(array(select jsonb_array_elements_text(v_card->'tags')), '{}'), p_source,
      case when p_source = 'ai' then 'generated' else 'approved' end, v_i18n)
    on conflict (french_norm, part_of_speech) do update set i18n = excluded.i18n || public.vocabulary_cards.i18n
      where excluded.i18n ? 'en' and not (public.vocabulary_cards.i18n ? 'en')
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.vocabulary_cards
      where french_norm = public._normalize_lemma(v_card->>'french') and part_of_speech = v_card->>'part_of_speech';
    end if;
    if not (v_id = any (v_ids)) then v_ids := v_ids || v_id; end if;
  end loop;
  return v_ids;
end; $$;

drop function if exists public._find_cached_ai_deck(text, text, int);
/** Tarjetas de un mazo de IA ya generado para ese tema (o su tema canónico) y nivel, en esa lengua de apoyo. */
create or replace function public._find_cached_ai_deck(p_topic text, p_level text, p_count int, p_lang text default 'es')
returns bigint[] language sql stable security definer set search_path = '' as $$
  select (array_agg(dc.card_id order by dc.position))[1:p_count]
  from public.deck_cards dc join public.vocabulary_cards c on c.id = dc.card_id
  where dc.deck_id = (
    select d2.id from public.vocabulary_decks d2
    where d2.source = 'ai' and d2.level = p_level
      and (d2.topic_norm = public._normalize_topic(p_topic) or d2.canonical_norm = public._normalize_topic(p_topic))
      and (select count(*) from public.deck_cards x join public.vocabulary_cards xc on xc.id = x.card_id
           where x.deck_id = d2.id and public._has_lang(xc.i18n, p_lang)) >= p_count
    order by d2.created_at desc limit 1)
    and public._has_lang(c.i18n, p_lang);
$$;
revoke all on function public._find_cached_ai_deck(text, text, int, text), public._upsert_cards(jsonb, text, text),
  public._deck_canonical_norm() from public, anon, authenticated;
grant execute on function public._find_cached_ai_deck(text, text, int, text), public._upsert_cards(jsonb, text, text) to service_role;
grant execute on function public._support_lang(uuid) to service_role;

-- ------------------------------------------------------------------ 5. sugerencias bilingües
create or replace function public.get_topic_suggestions(p_level text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_lang  text := public._support_lang(auth.uid());
  v_level text;
  v_unit  json;
  v_ai    public.ai_topic_suggestions;
  v_bilingual boolean;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  v_level := coalesce(p_level, (select current_level from public.profiles where id = v_user), 'A2');
  if v_level not in ('A2', 'B1', 'B2') then raise exception 'Nivel no válido'; end if;
  v_unit := public._current_unit(v_user, v_level);
  select * into v_ai from public.ai_topic_suggestions where level = v_level and context_key = v_unit->>'slug';
  -- Una caché antigua (solo español) no sirve a un usuario en inglés: se regenera
  v_bilingual := v_ai.id is not null and (v_lang = 'es' or coalesce(v_ai.suggestions->0 ? 'label_en', false));

  return json_build_object(
    'level', v_level,
    'unit', v_unit,
    'curated', coalesce((
      select json_agg(t order by ord) from (
        select x as t, row_number() over () as ord
        from (
          select public._trj(u.i18n, 'vocab_topics', u.vocab_topics, v_lang) as vocab_topics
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
    -- label_es = etiqueta en la lengua de apoyo (nombre histórico del campo)
    'ai', case when not v_bilingual then null else (
      select json_agg(case when v_lang = 'es' then x else x || jsonb_build_object('label_es', coalesce(x->>'label_en', x->>'label_es')) end)
      from jsonb_array_elements(v_ai.suggestions) x) end,
    'ai_fresh', v_bilingual and v_ai.created_at > now() - interval '14 days',
    'studied', coalesce((select json_agg(distinct d.topic) from public.vocabulary_decks d where d.owner_id = v_user), '[]'::json)
  );
end; $$;
