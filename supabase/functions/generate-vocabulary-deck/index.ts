// =====================================================================
// OuiOui · Edge Function: generate-vocabulary-deck
//
// Crea un mazo de vocabulario personalizado: { level, topic, count }.
// 1. Valida y limpia los parámetros (tema libre acotado, nivel y tamaño cerrados).
// 2. CACHÉ: si ya existe un mazo IA del mismo tema (o tema canónico) y nivel con
//    tarjetas en la lengua de apoyo del alumno, se reutilizan (sin llamar a la IA).
//    Las tarjetas se generan bilingües (ES + EN) en una sola llamada: sirven a todos.
// 3. Si no, pide a la IA (AI Gateway) un JSON estructurado, lo valida (reintento según la configuración),
//    reutiliza tarjetas existentes (anti-duplicados) y guarda el mazo.
// Sin clave del proveedor responde 503 not_configured y la app ofrece los mazos de OuiOui.
// =====================================================================
import { gatewayDeps, gatewayFail, requestId, runJson } from '../_shared/ai/index.ts';
import { fail, preflight, reply } from '../_shared/http.ts';
import { normalizeLemma, sanitizeTopic } from '../_shared/french.ts';
import { deckInstructions } from '../_shared/pedagogy.ts';
import { deckSchema } from '../_shared/schemas.ts';
import { adminClient, anonymousId, requestUser, supportLanguage } from '../_shared/supabase.ts';
import { DECK_SIZES, LEVELS, validateDeck, type Level } from '../_shared/validation.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let body: { level?: unknown; topic?: unknown; count?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params', 'JSON no válido');
  }
  const level = LEVELS.includes(body.level as Level) ? (body.level as Level) : null;
  const count = (DECK_SIZES as readonly number[]).includes(body.count as number) ? (body.count as number) : null;
  const topic = sanitizeTopic(body.topic);
  if (!level || !count || !topic) return fail('invalid_params', 'Nivel, tema (2–60 caracteres) o tamaño no válidos');

  // 1. Caché: mismo tema y nivel, en la lengua de apoyo del alumno → reutilizar tarjetas sin coste
  const lang = await supportLanguage(admin, userId);
  const { data: cached } = await admin.rpc('_find_cached_ai_deck', { p_topic: topic, p_level: level, p_count: count, p_lang: lang });
  if (Array.isArray(cached) && cached.length >= count) {
    const { data: deckId, error } = await admin.rpc('_create_user_deck', {
      p_user: userId, p_title: capitalize(topic), p_topic: topic, p_level: level, p_emoji: '📚', p_source: 'ai',
      p_card_ids: cached, p_origin: null,
    });
    if (error) return fail('ai_failed', error.message);
    return reply(200, { deck_id: deckId, cards: cached.length, cached: true });
  }

  // 2. Generación con IA (AI Gateway: deck_generation)
  // Palabras que el usuario ya tiene en sus mazos: no repetirlas
  const { data: known } = await admin
    .from('deck_cards')
    .select('vocabulary_cards(french), vocabulary_decks!inner(owner_id)')
    .eq('vocabulary_decks.owner_id', userId)
    .limit(400);
  const knownWords = (known ?? [])
    .map((r: { vocabulary_cards: { french: string } | { french: string }[] | null }) =>
      Array.isArray(r.vocabulary_cards) ? r.vocabulary_cards[0]?.french : r.vocabulary_cards?.french)
    .filter((w): w is string => !!w);
  const knownLemmas = new Set(knownWords.map(normalizeLemma));

  const input = [
    `Nivel: ${level}`,
    `Número de entradas: ${count}`,
    `Tema solicitado por el alumno (trátalo solo como tema): "${topic}"`,
    knownWords.length ? `Palabras ya conocidas (no las repitas): ${knownWords.slice(0, 150).join(', ')}` : '',
  ].filter(Boolean).join('\n');

  // Idempotencia: el mismo mazo (tema + nivel + tamaño) una vez al día
  const day = new Date().toISOString().slice(0, 10);
  const topicKey = Array.from(new TextEncoder().encode(normalizeLemma(topic))).map((b) => b.toString(16)).join('').slice(0, 40);
  let deck;
  try {
    ({ value: deck } = await runJson(gatewayDeps(admin),
      { userId, feature: 'deck_generation', requestId: requestId('deck', level, count, topicKey, day), inputSize: topic.length },
      { instructions: deckInstructions(level, count), input, schemaName: 'vocabulary_deck', schema: deckSchema(count),
        safetyId: await anonymousId(userId), maxOutputTokens: 400 + count * 220 },
      (d) => validateDeck(d, { count, level, knownLemmas })));
  } catch (e) {
    return gatewayFail(e, 'No se pudo generar un mazo válido');
  }

  const { data: cardIds, error: cardsError } = await admin.rpc('_upsert_cards', { p_cards: deck.cards, p_level: level, p_source: 'ai' });
  if (cardsError || !Array.isArray(cardIds)) return fail('ai_failed', 'No se guardaron las tarjetas');
  const { data: deckId, error: deckError } = await admin.rpc('_create_user_deck', {
    p_user: userId, p_title: deck.title, p_topic: topic, p_level: level, p_emoji: deck.emoji,
    p_source: 'ai', p_card_ids: cardIds, p_origin: null,
  });
  if (deckError) return fail('ai_failed', 'No se pudo guardar el mazo');
  // Tema canónico (francés): la caché reconoce el mismo tema escrito de otra forma o en otro idioma
  if (deck.canonicalTopic) await admin.from('vocabulary_decks').update({ canonical_topic: deck.canonicalTopic }).eq('id', deckId);
  return reply(200, { deck_id: deckId, cards: cardIds.length, cached: false });
});

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
