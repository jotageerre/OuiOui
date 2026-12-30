// Tipos de Vocabulario/Repaso (FSRS), Écrire, Parler, Home y Perfil.
// Reflejan las respuestas de las funciones de Supabase (RPC y Edge Functions).
import type { Achievement, Level, LevelSummary, StructureIssue } from './types';
import type { WordTarget } from './words';

// ------------------------------------------------- Vocabulario y repaso (FSRS)

export type CardState = 0 | 1 | 2 | 3; // nueva · aprendiendo · repaso · reaprendiendo
export type Rating = 1 | 2 | 3 | 4;    // otra vez · difícil · bien · fácil
export type ReviewMode = 'recall' | 'choice_meaning' | 'produce' | 'cloze' | 'listen' | 'sentence';
export type DeckSize = 10 | 20 | 30 | 50;

export interface VocabCard {
  id: number;
  french: string;
  spanish: string;
  ipa: string | null;
  part_of_speech: string;
  gender: 'm' | 'f' | 'mf' | null;
  example_fr: string;
  example_es: string;
  notes: string | null;
  audio_word_url: string | null;
  audio_example_url: string | null;
}

export interface DeckStats {
  total: number;
  new: number;
  learning: number;
  due: number;
  mastered: number;
  streak: number;
}

export interface DeckSummary {
  id: number;
  title: string;
  topic: string;
  level: Level;
  emoji: string;
  source: 'curated' | 'ai';
  created_at: string;
  stats: DeckStats;
}

export interface CatalogDeck {
  id: number;
  title: string;
  level: Level;
  emoji: string;
  description: string | null;
  card_count: number;
}

export interface VocabularyHome {
  settings: { daily_new_cards: number; show_ipa: boolean; current_level: Level | null };
  my_decks: DeckSummary[];
  catalog: CatalogDeck[];
}

export interface DeckDetail {
  deck: { id: number; title: string; topic: string; level: Level; emoji: string; source: 'curated' | 'ai'; owned: boolean; created_at: string };
  stats: DeckStats;
  cards: (VocabCard & { state: CardState | null; due: string | null; stability: number | null })[];
}

export interface ReviewPreview {
  again: string;
  hard: string;
  good: string;
  easy: string;
}

export interface QueueCard {
  card: VocabCard;
  deck_id: number;
  state: CardState;
  mode: ReviewMode;
  cloze: string | null;
  choices: string[] | null;
  preview: ReviewPreview;
}

export interface ReviewQueue {
  counts: { review: number; learning: number; new: number };
  cards: QueueCard[];
}

export interface ReviewCounts {
  new: number;
  new_available: number;
  learning: number;
  review: number;
  /** Repasos vencidos que el límite diario deja para mañana. */
  review_postponed?: number;
  daily_review_limit?: number | null;
  reviewed_today: number;
  learned: number;
  mastered: number;
}

export interface ReviewResult {
  card_id: number;
  rating: Rating;
  state: CardState;
  due: string;
  scheduled_days: number;
  stability: number;
  xp: number;
}

export interface TopicSuggestion {
  fr: string;
  es: string;
  emoji: string;
}

export interface TopicSuggestions {
  level: Level;
  unit: { id: number; slug: string; title: string } | null;
  curated: TopicSuggestion[];
  ai: { label_fr: string; label_es: string; emoji: string }[] | null;
  ai_fresh: boolean;
  studied: string[] | null;
}

export interface WeakConcept {
  concept: string;
  label: string;
  topic_id: number;
  topic_title: string;
  errors: number;
  mastery: number | null;
}

export interface ReviewSummary {
  counts: ReviewCounts;
  weak_concepts: WeakConcept[];
  daily_new_cards: number;
}

// ------------------------------------------------------------- Écrire
export interface WritingPrompt {
  id: number;
  slug: string;
  level: Level;
  title: string;
  task_fr: string;
  task_es: string;
  context_es: string | null;
  objectives: string[];
  hint_words: string[];
  min_words: number;
  max_words: number;
  /** recommended = orientativo (no bloquea) · required = obligatorio (p. ej. DELF) */
  word_target_mode?: 'recommended' | 'required';
  text_type: string;
  node_id: number | null;
  attempts: number;
  best_score: number | null;
}

export interface WritingErrorItem {
  original: string;
  correction: string;
  explanation_es: string;
  concept: string;
  error_type: string;
}

export interface WritingEvaluation {
  overall_score: number;
  task_completion: number;
  grammar: number;
  vocabulary: number;
  coherence: number;
  orthography: number;
  model: string;
  created_at: string;
  result: {
    level_feedback: string;
    strengths: string[];
    errors: WritingErrorItem[];
    corrected_text: string;
    natural_version: string;
    priority_tips: string[];
    next_exercise: { concept: string; suggestion_es: string } | null;
    /** Estructuras detectadas en el texto (sin IA); ausente en correcciones anteriores a v7. */
    structures?: StructureAnalysis;
  };
}

export interface WritingSubmission {
  id: string;
  text: string;
  word_count: number;
  status: 'submitted' | 'evaluated' | 'failed' | 'ai_unavailable';
  level: Level;
  created_at: string;
  previous_id: string | null;
  node_id: number | null;
  prompt: Pick<WritingPrompt, 'id' | 'title' | 'task_fr' | 'task_es' | 'min_words' | 'max_words' | 'hint_words' | 'objectives' | 'context_es' | 'level' | 'text_type' | 'node_id'>;
  evaluation: WritingEvaluation | null;
  previous: { id: string; text: string; created_at: string; overall_score: number | null } | null;
}

export interface WritingHistoryItem {
  id: string;
  created_at: string;
  word_count: number;
  status: WritingSubmission['status'];
  level: Level;
  title: string;
  prompt_id: number;
  overall_score: number | null;
  excerpt: string;
}

/** Borrador de Parler: lo que reconoció el STT, pendiente de revisar y confirmar (no ha gastado ningún uso de IA). */
export interface SpeakingDraft {
  draft_id: string;
  transcript: string;
  /** última versión del alumno si una evaluación anterior falló */
  edited_text?: string | null;
  duration?: number | null;
  empty?: boolean;
  message?: string;
}

/** Fila de «Mis audios». */
export interface AudioHistoryItem {
  id: string;
  kind: 'attempt' | 'draft';
  created_at: string;
  title: string;
  level: Level;
  status: 'evaluated' | 'transcribed' | 'draft';
  score: number | null;
  prompt_id: number;
  node_id: number | null;
  excerpt: string;
  edited: boolean;
  /** actividad o lección de origen */
  origin: string | null;
}

/** Detalle de un audio (intento evaluado o borrador). Los intentos antiguos: original = final. */
export interface AudioDetail {
  id: string;
  kind: 'attempt' | 'draft';
  created_at: string;
  status: 'evaluated' | 'transcribed' | 'draft';
  prompt_id: number;
  node_id: number | null;
  title: string;
  instruction: string;
  level: Level;
  origin: string | null;
  duration_s: number | null;
  original: string;
  final: string;
  edited: boolean;
  score: number | null;
  evaluation: SpeakingEvaluation | null;
}

export interface ActivityNodeResult {
  node_id: number;
  xp_awarded: number;
  next_node_id: number | null;
}

export interface SubmitWritingResult {
  submission_id: string;
  word_count: number;
  meets_min: boolean;
  xp: number;
  node: ActivityNodeResult | null;
}

// ------------------------------------------------------------- Parler
export type SpeakingKind = 'repeat' | 'answer' | 'situation';

export interface SpeakingPrompt {
  id: number;
  slug: string;
  level: Level;
  kind: SpeakingKind;
  prompt_fr: string;
  instruction_es: string;
  target_text: string | null;
  hint_words: string[];
  model_answer: string | null;
  node_id: number | null;
  attempts: number;
  /** Objetivo orientativo de palabras (de la consigna o por nivel); null al repetir una frase. */
  word_target?: WordTarget | null;
}

export interface SpeakingEvaluation {
  task_achieved: boolean;
  task_feedback_es: string;
  task_completion: number;
  grammar: number;
  vocabulary: number;
  strengths: string[];
  errors: WritingErrorItem[];
  improved_version: string;
  tip_es: string;
}

export interface SpeakingResult {
  attempt_id?: string;
  transcript: string;
  empty?: boolean;
  message?: string;
  duration?: number | null;
  match?: { score: number; missing: string[]; extra: string[] } | null;
  evaluation?: SpeakingEvaluation | null;
  /** Por qué no hay evaluación (cupo, IA ocupada…): la transcripción sí se guardó */
  evaluation_error?: string | null;
  /** Reenvío de una grabación ya procesada: es el mismo intento */
  duplicate?: boolean;
  /** Flujo con revisión: lo que reconoció el STT y si el alumno lo editó antes de enviar */
  original_transcript?: string;
  edited?: boolean;
  xp?: number;
  node?: ActivityNodeResult | null;
  /** Estructuras detectadas en la transcripción (sin IA). */
  structures?: StructureAnalysis | null;
  /** XP del Défi du jour si esta grabación lo completó (0 si ya estaba hecho o no era el reto). */
  challenge_xp?: number;
  new_achievements?: Achievement[];
}

/** Análisis de estructuras de un texto producido (Parler, Écrire). */
export interface StructureAnalysis {
  used: { key: string; label: string }[];
  issues: StructureIssue[];
}

/** Défi du jour (get_home.challenge). */
export interface DailyChallenge {
  prompt_id: number;
  prompt_fr: string;
  level: Level;
  instruction: string;
  xp: number;
  done: boolean;
}

// ------------------------------------------------------------- Home y Perfil
export interface HomeData {
  username: string;
  xp: number;
  streak: number;
  best_streak: number;
  current_level: Level;
  levels: LevelSummary[];
  review: ReviewCounts;
  /** Reto del día (misma consigna todo el día); `done` = resultado válido guardado hoy (corrección / grabación). */
  writing: { id: number; title: string; level: Level; min_words: number; max_words: number; done: boolean } | null;
  speaking: { id: number; prompt_fr: string; kind: SpeakingKind; level: Level; word_target: WordTarget | null; done: boolean } | null;
  weak_concepts: WeakConcept[];
  /** Resumen del «Repaso de hoy» (el detalle lo da get_review_plan en Repasar) */
  review_plan?: { estimated_minutes: number; total_items: number; sections: number; done?: number };
  learning_goal?: string | null;
  challenge?: DailyChallenge | null;
}

export interface ProfileStats {
  username: string;
  xp: number;
  current_level: Level | null;
  daily_new_cards: number;
  show_ipa: boolean;
  timezone: string;
  member_since: string;
  streak: number;
  best_streak: number;
  weekly_xp: number;
  words_learned: number;
  words_mastered: number;
  reviews: number;
  writings: number;
  speaking_attempts: number;
  nodes_completed: number;
  accuracy: number | null;
  study_minutes: number;
  badges: number;
}

export type ErrorCategory = 'grammar' | 'vocabulary' | 'listening' | 'translation' | 'writing' | 'speaking';

export interface ErrorOverviewItem {
  concept: string;
  label: string;
  category: ErrorCategory;
  error_type: string;
  count: number;
  last_source: 'path' | 'practice' | 'vocabulary' | 'writing' | 'speaking' | 'conversation';
  last_seen_at: string;
  sample: { wrong: string | null; right: string; note: string } | null;
  topic_id: number | null;
  topic_title: string | null;
  mastery: number | null;
}
