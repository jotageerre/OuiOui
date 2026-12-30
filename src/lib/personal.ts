// Vocabulario útil, favoritos (⭐ Guardar) y Mon carnet. Guardar ≠ Añadir al repaso:
// los favoritos son una lista personal; el repaso es FSRS (mazo «Mis palabras guardadas»).
import { invokeAi } from './ai';
import { supabase } from './supabase';

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export interface VocabItem {
  card_id: number;
  french: string;
  meaning: string;
  example_fr: string | null;
  audio_url: string | null;
  saved: boolean;
  in_review: boolean;
}

export type FavoriteKind = 'word' | 'phrase' | 'rule' | 'correction' | 'example';
export interface Favorite {
  id: number;
  kind: FavoriteKind;
  text_fr: string;
  detail: string | null;
  card_id: number | null;
  topic_id: number | null;
  source: string | null;
  ref_id: string | null;
  created_at: string;
  in_review: boolean;
  /** se puede añadir al repaso (palabra del catálogo o frase de hasta 80 caracteres) */
  reviewable: boolean;
}

export interface NotebookEntry {
  id: number;
  text_fr: string;
  translation: string | null;
  note: string | null;
  in_review: boolean;
  created_at: string;
  updated_at: string;
  /** V2: correcciones decididas (original y versión aceptada / conservada, con fecha) */
  history?: { id: string; original: string; suggestion: string | null; decision: 'accepted' | 'kept'; decided_at: string }[];
  /** V2: corrección hecha y aún sin decidir para el texto actual */
  pending_correction?: string | null;
}

/** Corrección de una nota del carnet con el motor de Écrire (Original / Suggestion / Explication). */
export interface NotebookCorrection {
  id: string;
  entry_id: number;
  status: 'pending' | 'evaluated' | 'failed';
  original: string;
  suggestion: string | null;
  errors: { original: string; correction: string; explanation_es: string; concept: string | null; error_type: string }[];
  feedback: string | null;
  decision: 'accepted' | 'kept' | null;
  decided_at: string | null;
  errors_added: number;
  created_at: string;
  /** la IA no encontró nada que corregir */
  unchanged: boolean;
}

export const getExerciseVocab = (exerciseId: number) => rpc<VocabItem[]>('get_exercise_vocab', { p_exercise_id: exerciseId });
export const addFavorite = (f: {
  kind: FavoriteKind; text_fr: string; detail?: string | null; card_id?: number | null; topic_id?: number | null; source?: string; ref_id?: string | null;
}) =>
  rpc<{ id: number; duplicate: boolean }>('add_favorite', {
    p_kind: f.kind, p_text_fr: f.text_fr, p_detail: f.detail ?? null, p_card_id: f.card_id ?? null, p_topic_id: f.topic_id ?? null,
    p_source: f.source ?? null, p_ref_id: f.ref_id ?? null,
  });
export const removeFavorite = (id: number) => rpc<void>('remove_favorite', { p_id: id });
export const removeFavoriteCard = (cardId: number) => rpc<void>('remove_favorite_card', { p_card_id: cardId });
export const getFavorites = (o: { kind?: FavoriteKind | null; query?: string | null; source?: string | null } = {}) =>
  rpc<Favorite[]>('get_favorites', { p_kind: o.kind ?? null, p_query: o.query ?? null, p_source: o.source ?? null });
export const updateFavorite = (id: number, detail: string) => rpc<{ id: number }>('update_favorite', { p_id: id, p_detail: detail });
/** Favorito → repaso, solo cuando el alumno lo pide (TRANSLATION_REQUIRED si falta la traducción). */
export const favoriteToReview = (id: number, translation?: string | null) =>
  rpc<{ card_id: number; in_review: boolean }>('favorite_to_review', { p_id: id, p_translation: translation ?? null });
export const addCardsToReview = (cardIds: number[]) => rpc<{ added: number; deck_id: number }>('add_cards_to_review', { p_card_ids: cardIds });
export const addPhraseToReview = (textFr: string, translation: string) =>
  rpc<{ card_id: number; deck_id: number }>('add_phrase_to_review', { p_text_fr: textFr, p_translation: translation });

export const getNotebook = () => rpc<NotebookEntry[]>('get_notebook');
export const saveNotebookEntry = (e: { id?: number | null; text_fr: string; translation?: string | null; note?: string | null }) =>
  rpc<{ id: number }>('save_notebook_entry', { p_id: e.id ?? null, p_text_fr: e.text_fr, p_translation: e.translation ?? null, p_note: e.note ?? null });
export const deleteNotebookEntry = (id: number) => rpc<void>('delete_notebook_entry', { p_id: id });
export const notebookToReview = (id: number) => rpc<{ card_id: number }>('notebook_to_review', { p_id: id });
export const notebookEntryVocab = (id: number) => rpc<VocabItem[]>('notebook_entry_vocab', { p_id: id });

// Carnet V2: corrección con el motor de Écrire
export const requestNotebookCorrection = (entryId: number) => rpc<NotebookCorrection>('request_notebook_correction', { p_entry_id: entryId });
export const getNotebookCorrection = (id: string) => rpc<NotebookCorrection>('get_notebook_correction', { p_id: id });
/** Corrige la nota con la IA (evaluate-writing en modo carnet); no genera evidencias ni errores. */
export const evaluateNotebookCorrection = (id: string) => invokeAi<{ correction: unknown }>('evaluate-writing', { notebook_correction_id: id });
export const decideNotebookCorrection = (id: string, decision: 'accepted' | 'kept') =>
  rpc<NotebookCorrection>('decide_notebook_correction', { p_id: id, p_decision: decision });
export const notebookCorrectionToReview = (id: string) => rpc<{ added: number; already: boolean }>('notebook_correction_to_review', { p_id: id });
