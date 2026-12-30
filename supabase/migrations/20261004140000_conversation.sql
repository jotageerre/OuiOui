-- =====================================================================
-- OuiOui v4 · Conversation (Practicar)
--
-- Conversaciones guiadas por escenarios curados (Restaurant, Hôtel, Entretien
-- d'embauche, Voyage, Université, Travail, Chez le médecin, Faire des achats),
-- adaptadas al nivel (A2/B1/B2), por texto o por voz.
-- La IA (Edge Function `conversation`) solo genera la respuesta del personaje,
-- un «Petit conseil» tras 3–5 turnos y el resumen final; nunca toca XP, vidas,
-- gemas, progreso, SRS ni permisos (las escrituras sensibles son RPC del servidor).
-- Los errores del resumen alimentan user_errors; «Ajouter à mon vocabulaire»
-- añade una palabra del resumen al mazo «Mes conversations».
-- Idempotente y sin borrar datos.
-- =====================================================================

create table if not exists public.conversation_scenarios (
  id          bigint generated always as identity primary key,
  slug        text not null unique,
  position    int  not null,
  title_fr    text not null,
  title_es    text not null,
  icon        text not null,
  ai_role_fr  text not null,           -- quién es el personaje (va en las instrucciones del modelo)
  user_role_es text not null,          -- quién es el alumno (se muestra en la app)
  goal_es     text not null,
  opener      jsonb not null,          -- primera frase por nivel {A2, B1, B2}
  expressions jsonb not null default '[]'
);

create table if not exists public.conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  scenario_id bigint not null references public.conversation_scenarios(id),
  level       text not null check (level in ('A2', 'B1', 'B2')),
  mode        text not null default 'text' check (mode in ('text', 'voice')),
  status      text not null default 'active' check (status in ('active', 'finished', 'abandoned')),
  user_turns  int  not null default 0,
  tip_given   boolean not null default false,
  summary     jsonb,
  added_words int[] not null default '{}',
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists conversations_user on public.conversations (user_id, created_at desc);

create table if not exists public.conversation_messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant', 'tip')),
  content         text not null check (char_length(content) between 1 and 800),
  created_at      timestamptz not null default now()
);
create index if not exists conversation_messages_conv on public.conversation_messages (conversation_id, id);

alter table public.conversation_scenarios enable row level security;
alter table public.conversations          enable row level security;
alter table public.conversation_messages  enable row level security;
drop policy if exists "legible" on public.conversation_scenarios;
drop policy if exists "solo el dueño" on public.conversations;
drop policy if exists "solo el dueño" on public.conversation_messages;
create policy "legible" on public.conversation_scenarios for select to authenticated using (true);
create policy "solo el dueño" on public.conversations for select to authenticated using ((select auth.uid()) = user_id);
create policy "solo el dueño" on public.conversation_messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
revoke all on public.conversation_scenarios, public.conversations, public.conversation_messages from anon, authenticated;
grant select on public.conversation_scenarios, public.conversations, public.conversation_messages to authenticated;

-- Errores de conversación en la capa común de errores
alter table public.user_errors drop constraint if exists user_errors_last_source_check;
alter table public.user_errors add constraint user_errors_last_source_check
  check (last_source in ('path', 'practice', 'vocabulary', 'writing', 'speaking', 'conversation'));

-- Registro de IA: nuevos tipos
alter table public.ai_generations drop constraint if exists ai_generations_kind_check;
alter table public.ai_generations add constraint ai_generations_kind_check check (kind in
  ('tts', 'vocabulary', 'exercises', 'story', 'dialogue', 'writing_eval', 'speaking_eval', 'stt', 'topic_suggestions',
   'practice', 'conversation_turn', 'conversation_summary'));

-- ---------------------------------------------------------------------
-- Escenarios curados (contenido de OuiOui, no generado)
-- ---------------------------------------------------------------------
insert into public.conversation_scenarios (slug, position, title_fr, title_es, icon, ai_role_fr, user_role_es, goal_es, opener, expressions) values
('restaurant', 1, 'Au restaurant', 'En el restaurante', 'silverware-fork-knife',
 'Tu es Camille, serveuse dans une brasserie parisienne. Tu es aimable et efficace.',
 'Eres un cliente que quiere cenar.',
 'Pide mesa, elige un menú, pregunta por un plato y pide la cuenta.',
 '{"A2": "Bonsoir ! Vous êtes combien ? Vous avez réservé ?",
   "B1": "Bonsoir et bienvenue ! Vous avez une réservation, ou je vous trouve une table ?",
   "B2": "Bonsoir ! Nous sommes un peu complets ce soir, mais je peux sûrement vous trouver une place. Vous aviez réservé ?"}',
 '["Je voudrais une table pour deux, s''il vous plaît.", "Qu''est-ce que vous me conseillez ?", "Je vais prendre…", "Est-ce que ce plat contient des noix ?", "L''addition, s''il vous plaît.", "On peut payer par carte ?"]'),
('hotel', 2, 'À l''hôtel', 'En el hotel', 'bed-outline',
 'Tu es Julien, réceptionniste dans un hôtel trois étoiles à Lyon. Tu es poli et serviable.',
 'Eres un huésped que llega al hotel.',
 'Haz el check-in, pregunta por el desayuno y resuelve un problema con la habitación.',
 '{"A2": "Bonjour ! Bienvenue à l''hôtel. C''est à quel nom ?",
   "B1": "Bonjour et bienvenue ! Vous avez fait bon voyage ? Vous avez une réservation chez nous ?",
   "B2": "Bonjour ! Bienvenue parmi nous. Je vois qu''il y a beaucoup d''arrivées aujourd''hui : vous avez réservé directement chez nous ou via une agence ?"}',
 '["J''ai réservé une chambre au nom de…", "Le petit-déjeuner est servi à quelle heure ?", "Il y a un problème avec la climatisation.", "Est-ce que je pourrais changer de chambre ?", "À quelle heure faut-il libérer la chambre ?", "Vous pouvez garder mes bagages ?"]'),
('entretien', 3, 'Entretien d''embauche', 'Entrevista de trabajo', 'briefcase-outline',
 'Tu es Mme Lefèvre, responsable des ressources humaines d''une entreprise. Tu mènes un entretien professionnel et bienveillant.',
 'Eres un candidato a un puesto.',
 'Preséntate, habla de tu experiencia y tus puntos fuertes, y haz una pregunta sobre el puesto.',
 '{"A2": "Bonjour, asseyez-vous. Vous pouvez vous présenter ?",
   "B1": "Bonjour et merci d''être venu. Pour commencer, parlez-moi un peu de vous et de votre parcours.",
   "B2": "Bonjour, merci d''être venu. J''ai lu votre CV avec attention ; j''aimerais comprendre ce qui vous a motivé à postuler chez nous."}',
 '["J''ai travaillé pendant trois ans comme…", "Mon point fort, c''est…", "Je suis quelqu''un de…", "J''aimerais en savoir plus sur…", "Ce poste m''intéresse parce que…", "Quelles sont les prochaines étapes ?"]'),
('voyage', 4, 'En voyage', 'De viaje', 'train',
 'Tu es Nadia, agente au guichet d''une gare SNCF. Tu aides les voyageurs avec patience.',
 'Eres un viajero que necesita un billete.',
 'Compra un billete, pregunta horarios y andén, y resuelve un retraso.',
 '{"A2": "Bonjour ! Vous allez où ?",
   "B1": "Bonjour ! Je peux vous aider ? Vous cherchez un billet pour aujourd''hui ?",
   "B2": "Bonjour ! Attention, il y a des perturbations sur plusieurs lignes ce matin. Où souhaitez-vous aller ?"}',
 '["Je voudrais un aller-retour pour…", "Le train part à quelle heure ?", "C''est quel quai ?", "Il faut changer de train ?", "Mon train a du retard, qu''est-ce que je peux faire ?", "Est-ce que je peux échanger mon billet ?"]'),
('universite', 5, 'À l''université', 'En la universidad', 'school-outline',
 'Tu es Thomas, étudiant français en deuxième année. Tu accueilles un étudiant Erasmus.',
 'Eres un estudiante de intercambio recién llegado.',
 'Pregunta por las asignaturas, la biblioteca y la vida en el campus.',
 '{"A2": "Salut ! Tu es nouveau ? Tu viens d''où ?",
   "B1": "Salut ! Tu es l''étudiant Erasmus dont on m''a parlé ? Ça se passe bien, ton installation ?",
   "B2": "Salut ! Bienvenue sur le campus. Alors, premières impressions ? Tu as déjà choisi tes cours pour le semestre ?"}',
 '["Je suis en échange pour un semestre.", "Où est la bibliothèque ?", "Comment on s''inscrit aux cours ?", "Tu peux me prêter tes notes ?", "Il y a des associations étudiantes ?", "Les examens ont lieu quand ?"]'),
('travail', 6, 'Au travail', 'En el trabajo', 'laptop',
 'Tu es Sophie, collègue de bureau et cheffe de projet. Vous préparez ensemble une réunion.',
 'Eres un compañero de trabajo.',
 'Organiza una reunión, reparte tareas y propone una solución a un problema.',
 '{"A2": "Bonjour ! Tu as cinq minutes ? On doit parler de la réunion de demain.",
   "B1": "Salut ! Tu as un moment ? Il faut qu''on prépare la réunion de jeudi avec le client.",
   "B2": "Salut ! Le client vient de repousser la date de livraison, et on doit revoir tout le planning avant jeudi. On en parle ?"}',
 '["Je peux m''en occuper.", "On pourrait fixer la réunion à…", "Je te propose de…", "Qu''est-ce que tu en penses ?", "Il faudrait prévenir le client.", "Je t''envoie un mail récapitulatif."]'),
('medecin', 7, 'Chez le médecin', 'En el médico', 'stethoscope',
 'Tu es le docteur Martin, médecin généraliste. Tu es calme, précis et rassurant. Tu ne donnes que des conseils généraux de jeu de rôle, jamais un vrai diagnostic.',
 'Eres un paciente con un problema de salud leve.',
 'Explica tus síntomas, responde a las preguntas y entiende las recomendaciones.',
 '{"A2": "Bonjour, entrez. Qu''est-ce qui ne va pas ?",
   "B1": "Bonjour, asseyez-vous. Alors, qu''est-ce qui vous amène aujourd''hui ?",
   "B2": "Bonjour, installez-vous. Vous m''avez dit au téléphone que ça durait depuis quelques jours : racontez-moi."}',
 '["J''ai mal à la tête depuis deux jours.", "J''ai de la fièvre.", "Je tousse beaucoup.", "Je suis allergique à…", "Combien de fois par jour ?", "Est-ce que c''est grave ?"]'),
('achats', 8, 'Faire des achats', 'De compras', 'shopping-outline',
 'Tu es Léa, vendeuse dans une boutique de vêtements. Tu conseilles les clients avec enthousiasme.',
 'Eres un cliente que busca ropa.',
 'Pide una talla, pregunta precios, pruébate algo y cambia un artículo.',
 '{"A2": "Bonjour ! Je peux vous aider ?",
   "B1": "Bonjour ! Vous cherchez quelque chose de précis ou vous regardez ?",
   "B2": "Bonjour ! Nous avons de nouvelles collections et quelques promotions intéressantes cette semaine. Vous cherchez quelque chose pour une occasion particulière ?"}',
 '["Je cherche un pull en taille M.", "Est-ce que je peux l''essayer ?", "Vous l''avez dans une autre couleur ?", "C''est un peu trop grand.", "Combien ça coûte ?", "Je voudrais l''échanger, j''ai le ticket."]')
on conflict (slug) do update set
  position = excluded.position, title_fr = excluded.title_fr, title_es = excluded.title_es, icon = excluded.icon,
  ai_role_fr = excluded.ai_role_fr, user_role_es = excluded.user_role_es, goal_es = excluded.goal_es,
  opener = excluded.opener, expressions = excluded.expressions;

-- ---------------------------------------------------------------------
-- RPC para la app
-- ---------------------------------------------------------------------
create or replace function public.get_conversation_scenarios()
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'id', id, 'slug', slug, 'title_fr', title_fr, 'title_es', title_es, 'icon', icon,
    'user_role_es', user_role_es, 'goal_es', goal_es, 'expressions', expressions) order by position), '[]'::json)
  from public.conversation_scenarios;
$$;

create or replace function public.get_conversation(p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  return (
    select json_build_object(
      'id', c.id, 'level', c.level, 'mode', c.mode, 'status', c.status, 'user_turns', c.user_turns,
      'summary', c.summary, 'added_words', c.added_words, 'created_at', c.created_at,
      'scenario', json_build_object('id', s.id, 'slug', s.slug, 'title_fr', s.title_fr, 'title_es', s.title_es, 'icon', s.icon,
                                    'user_role_es', s.user_role_es, 'goal_es', s.goal_es, 'expressions', s.expressions),
      'messages', (select coalesce(json_agg(json_build_object('id', m.id, 'role', m.role, 'content', m.content) order by m.id), '[]'::json)
                   from public.conversation_messages m where m.conversation_id = c.id))
    from public.conversations c join public.conversation_scenarios s on s.id = c.scenario_id
    where c.id = p_id and c.user_id = v_user);
end; $$;

create or replace function public.get_conversation_history(p_limit int default 20)
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
    select c.id, c.level, c.status, c.user_turns, c.created_at, s.title_fr, s.icon
    from public.conversations c join public.conversation_scenarios s on s.id = c.scenario_id
    where c.user_id = auth.uid()
    order by c.created_at desc limit least(greatest(p_limit, 1), 50)) x;
$$;

/**
 * «Ajouter à mon vocabulaire»: añade la palabra p_index del resumen al mazo
 * «Mes conversations» del alumno (lo crea si no existe). Idempotente.
 */
create or replace function public.add_conversation_word(p_conversation_id uuid, p_index int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_conv  public.conversations;
  v_word  jsonb;
  v_ids   bigint[];
  v_deck  bigint;
begin
  if v_user is null then raise exception 'No autenticado'; end if;
  select * into v_conv from public.conversations where id = p_conversation_id and user_id = v_user for update;
  if not found then raise exception 'Conversación no encontrada'; end if;
  v_word := v_conv.summary->'new_vocabulary'->p_index;
  if v_word is null or p_index < 0 then raise exception 'Palabra no encontrada'; end if;
  if p_index = any (v_conv.added_words) then
    return json_build_object('added', false, 'already', true);
  end if;

  v_ids := public._upsert_cards(jsonb_build_array(v_word), v_conv.level, 'ai');
  select id into v_deck from public.vocabulary_decks
  where owner_id = v_user and topic_norm = 'mes conversations' order by id limit 1;
  if v_deck is null then
    v_deck := public._create_user_deck(v_user, 'Mes conversations', 'Mes conversations', v_conv.level, '💬', 'ai', v_ids, null);
  else
    insert into public.deck_cards (deck_id, card_id, position)
    select v_deck, c, (select coalesce(max(position), 0) + 1 from public.deck_cards where deck_id = v_deck)
    from unnest(v_ids) c
    on conflict do nothing;
  end if;
  update public.conversations set added_words = added_words || p_index where id = p_conversation_id;
  return json_build_object('added', true, 'deck_id', v_deck);
end; $$;

revoke all on function public.get_conversation_scenarios(), public.get_conversation(uuid),
  public.get_conversation_history(int), public.add_conversation_word(uuid, int) from public, anon;
grant execute on function public.get_conversation_scenarios(), public.get_conversation(uuid),
  public.get_conversation_history(int), public.add_conversation_word(uuid, int) to authenticated;
