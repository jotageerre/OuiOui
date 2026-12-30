// API de Vocabulario y Repaso. El planificador FSRS se ejecuta en Supabase:
// la app solo envía la calificación y muestra los intervalos que calcula el servidor.
import { invokeAi } from './ai';
import * as cache from './cache';
import type {
  DeckDetail, DeckSize, Rating, ReviewCounts, ReviewMode, ReviewQueue, ReviewResult, ReviewSummary, TopicSuggestions,
  VocabularyHome,
} from './study-types';
import { supabase } from './supabase';
import type { Level } from './types';

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  if (data === null) throw new Error('Respuesta vacía del servidor');
  return data;
}

export async function getVocabularyHome(): Promise<VocabularyHome> {
  const home = unwrap<VocabularyHome>(await supabase.rpc('get_vocabulary_home'));
  cache.write('vocabHome', home);
  return home;
}

export async function getDeck(deckId: number): Promise<DeckDetail> {
  const deck = unwrap<DeckDetail>(await supabase.rpc('get_deck', { p_deck_id: deckId }));
  cache.write(`deck:${deckId}`, deck);
  return deck;
}

export async function addCatalogDeck(deckId: number): Promise<number> {
  return unwrap<number>(await supabase.rpc('add_catalog_deck', { p_deck_id: deckId }));
}

export async function deleteDeck(deckId: number): Promise<void> {
  const { error } = await supabase.rpc('delete_deck', { p_deck_id: deckId });
  if (error) throw new Error(error.message);
}

export async function getReviewCounts(): Promise<ReviewCounts> {
  return unwrap(await supabase.rpc('get_review_counts'));
}

export async function getReviewSummary(): Promise<ReviewSummary> {
  const summary = unwrap<ReviewSummary>(await supabase.rpc('get_review_summary'));
  cache.write('reviewSummary', summary);
  return summary;
}

/** Cola de repaso. learnAheadMinutes > 0 adelanta tarjetas en pasos de aprendizaje. */
export async function getReviewQueue(opts: { deckId?: number | null; limit?: number; extraNew?: number; learnAheadMinutes?: number } = {}): Promise<ReviewQueue> {
  return unwrap(
    await supabase.rpc('get_review_queue', {
      p_deck_id: opts.deckId ?? null,
      p_limit: opts.limit ?? 40,
      p_extra_new: opts.extraNew ?? 0,
      p_learn_ahead_minutes: opts.learnAheadMinutes ?? 0,
    }),
  );
}

export async function reviewCard(input: {
  cardId: number;
  rating: Rating;
  mode: ReviewMode;
  correct: boolean | null;
  durationMs: number;
  deckId: number | null;
}): Promise<ReviewResult> {
  return unwrap(
    await supabase.rpc('review_card', {
      p_card_id: input.cardId,
      p_rating: input.rating,
      p_mode: input.mode,
      p_correct: input.correct,
      p_duration_ms: Math.round(input.durationMs),
      p_deck_id: input.deckId,
    }),
  );
}

export async function getTopicSuggestions(level: Level | null): Promise<TopicSuggestions> {
  return unwrap(await supabase.rpc('get_topic_suggestions', { p_level: level }));
}

/** Pide a Grok (vía Edge Function) sugerencias para la unidad actual; se cachean en el servidor. */
export async function refreshAiSuggestions(level: Level): Promise<void> {
  await invokeAi('suggest-topics', { level });
}

/** Crea un mazo con IA (o reutiliza uno cacheado). Lanza AiError si no es posible. */
export async function createAiDeck(input: { level: Level; topic: string; count: DeckSize }): Promise<{ deck_id: number; cards: number; cached: boolean }> {
  return invokeAi('generate-vocabulary-deck', input);
}
