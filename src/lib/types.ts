// Tipos compartidos: reflejan las tablas y funciones de Supabase

export type Level = 'A2' | 'B1' | 'B2' | 'C1';
export type SectionKind = 'vocabulary' | 'audio' | 'grammar';

export const LEVELS: Level[] = ['A2', 'B1', 'B2', 'C1'];
export const SECTIONS: SectionKind[] = ['vocabulary', 'audio', 'grammar'];

export interface Profile {
  id: string;
  username: string;
  total_points: number;
  daily_new_cards: number;
  show_ipa: boolean;
  current_level: Level | null;
  timezone: string;
  daily_review_limit: 50 | 100 | 200 | null;
  interface_language: 'es-ES' | 'en';
}

export interface Lesson {
  id: number;
  level: Level;
  title: string;
  description: string | null;
  position: number;
}

// Fila de vocabulary_items
export interface VocabularyItem {
  id: number;
  word_fr: string;
  translation_es: string;
  example_fr: string | null;
}

// Ejercicio generado en la app: palabra en español + opciones en francés
export interface VocabularyExercise {
  id: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  example: string | null;
}

export interface AudioQuestion {
  id: number;
  question: string;
  options: string[];
  correct_index: number;
}

export interface AudioExercise {
  id: number;
  title: string;
  audio_url: string;
  transcript: string | null;
  audio_questions: AudioQuestion[];
}

export interface GrammarExample {
  fr: string;
  es: string;
}

export interface GrammarSection {
  id: number;
  title: string;
  explanation: string;
  examples: GrammarExample[];
}

export interface LessonProgress {
  lesson_id: number;
  section: SectionKind;
  score: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  kind: 'points' | 'sections' | 'weekly_points' | 'family_correct' | 'family_structures' | 'family_speaking';
  threshold: number;
}

// Una fila por día de la semana actual (lunes → domingo)
export interface DayPoints {
  day: string; // 'YYYY-MM-DD'
  points: number;
}

// Respuesta de la función complete_section()
export interface CompleteSectionResult {
  points_awarded: number;
  total_points: number;
  new_achievements: Achievement[];
}

// ------------------------------------------------- Ruta de aprendizaje

export type NodeKind =
  | 'lesson'
  | 'practice'
  | 'story'
  | 'grammar'
  | 'vocabulary'
  | 'audio'
  | 'review'
  | 'exam'
  | 'challenge'
  | 'writing'
  | 'speaking';

export type NodeStatus = 'locked' | 'available' | 'in_progress' | 'completed' | 'perfect';

export interface PathNode {
  id: number;
  kind: NodeKind;
  title: string;
  description: string | null;
  position: number;
  grammar_topic_id: number | null;
  status: NodeStatus;
  mastery: number; // 0–100
}

export interface PathUnit {
  id: number;
  title: string;
  description: string | null;
  position: number;
  nodes: PathNode[]; // vacío = unidad del catálogo todavía sin contenido
}

export interface PathSection {
  id: number;
  title: string;
  description: string | null;
  position: number;
  units: PathUnit[];
}

// Respuesta de get_level_path()
export interface LevelPath {
  level: Level;
  next_node_id: number | null;
  completed: number;
  total: number;
  sections: PathSection[];
}

// Una fila de get_home_summary()
export interface LevelSummary {
  level: Level;
  total: number;
  completed: number;
  last_activity: string | null;
  next: {
    node_id: number;
    node_title: string;
    kind: NodeKind;
    grammar_topic_id: number | null;
    unit_title: string;
    unit_position: number;
    section_title: string;
  } | null;
}

export interface GrammarTopic {
  id: number;
  slug: string;
  level: Level;
  title: string;
  summary: string;
  rule: string;
  examples: GrammarExample[];
  exceptions: string[];
  common_mistakes: { wrong: string; right: string; note: string }[];
  legacy_grammar_section_id: number | null;
}

// --------------------------------------------------- Motor de ejercicios

export type ExerciseType =
  | 'MULTIPLE_CHOICE'
  | 'FILL_BLANK'
  | 'TRANSLATION_FR_ES'
  | 'TRANSLATION_ES_FR'
  | 'LISTEN_MULTIPLE_CHOICE'
  | 'LISTEN_TRANSCRIBE'
  | 'ORDER_WORDS'
  | 'MATCH_PAIRS'
  | 'CONJUGATION'
  | 'ERROR_CORRECTION'
  | 'READING_COMPREHENSION'
  | 'DICTATION'
  | 'PRONUNCIATION'
  | 'AUXILIARY_CHOICE'
  | 'TRANSFORM_SENTENCE'
  | 'WRITING_SHORT'
  | 'SPEAKING_SHORT';

export type Skill = 'vocabulary' | 'grammar' | 'listening' | 'reading' | 'translation' | 'writing' | 'speaking';

// Campos opcionales de `content` según el tipo de ejercicio
export interface ExerciseContent {
  sentence?: string;    // FILL_BLANK, ERROR_CORRECTION, CONJUGATION ("___" marca el hueco)
  source?: string;      // TRANSLATION_*
  passage?: string;     // READING_COMPREHENSION
  translation?: string; // ORDER_WORDS: frase en español
  tts_text?: string;    // LISTEN_*, DICTATION: texto que se escucha
  verb?: string;        // CONJUGATION
  tense?: string;
  pronoun?: string;
  left?: string[];      // MATCH_PAIRS
  right?: string[];
  target?: string;      // PRONUNCIATION (futuro)
  words?: string[];     // WRITING_SHORT: palabras obligatorias
  model_answer?: string; // WRITING_SHORT: frase modelo
  situation?: string;   // WRITING_SHORT: situación a la que se responde (varias soluciones válidas)
  use?: string;         // TRANSFORM_SENTENCE: estructura que hay que usar («devoir», «il faut»…)
  left_audio?: boolean; // MATCH_PAIRS: la columna izquierda se escucha (audio ↔ significado)
}

/** Error de estructura detectado por el servidor (sin IA), con la forma correcta. */
export interface StructureIssue {
  wrong: string;
  right: string;
  label: string;
  note: string;
}

/** Resultado de cada pareja formada en MATCH_PAIRS. */
export interface PairResult {
  left: string;
  right: string;
  correct: boolean;
  expected: string | null;
}

// Ejercicio tal y como lo envía el servidor: SIN la respuesta correcta
export interface Exercise {
  id: number;
  type: ExerciseType;
  level: Level;
  skill: Skill;
  prompt: string;
  instructions: string | null;
  content: ExerciseContent;
  options: string[];
  difficulty: number;
  audio_url: string | null;
}

// Lo que la app envía al corregir
/** Ayuda usada en escucha antes de responder: frase con huecos o transcripción completa (no penaliza volver a escuchar). */
export type ListeningHint = 'gap' | 'transcript';
export type AnswerPayload = ({ index: number } | { text: string } | { pairs: [string, string][] }) & { hint?: ListeningHint; replays?: number };

/** Dictado: comparación palabra a palabra del servidor. */
export interface DictationDiff {
  tokens: { op: 'ok' | 'accent' | 'spelling' | 'wrong' | 'missing' | 'extra'; expected?: string; given?: string }[];
  total_words: number;
  correct_words: number;
  accent: number;
  spelling: number;
  wrong: number;
  missing: number;
  extra: number;
  accuracy: number;
}

// Respuesta de submit_answer()
export interface AnswerFeedback {
  correct: boolean;
  /** Correcta salvo acentos (política 'warn'): cuenta como acierto con aviso. */
  accent_warning: boolean;
  /** Solo acentos mal en un ejercicio estricto (dictado): cuenta como fallo. */
  accent_error?: boolean;
  /** Forma correcta más cercana a lo que escribió el alumno. */
  matched?: string | null;
  /** Aceptada por una regla de equivalencia (pronombres opcionales, cifras…). */
  equivalent?: boolean;
  /** Aceptada como respuesta libre válida (hay varias soluciones). */
  flexible?: boolean;
  correct_answer: string;
  explanation: string;
  /** Errores de estructura detectados en el texto (p. ej. «tu dois de pratiquer»). */
  issues?: StructureIssue[];
  /** Estructuras bien usadas (etiquetas ya localizadas). */
  structures?: string[];
  /** MATCH_PAIRS: resultado de cada pareja. */
  pair_results?: PairResult[] | null;
  /** DICTATION: palabra a palabra. */
  dictation?: DictationDiff | null;
  /** Concepto del ejercicio («À revoir» y «Ver regla»). */
  concept?: { key: string; label: string; topic_id: number | null } | null;
  /** Otro ejercicio del mismo concepto que se añade al final de la sesión (replay). */
  replay?: Exercise | null;
  xp: number;
  hearts?: number;
  heart_lost?: boolean;
  out_of_hearts?: boolean;
}

// Respuesta de start_session()
export interface SessionStart {
  session_id: string;
  xp_per_correct: number;
  exercises: Exercise[];
  /** Nodo de la ruta todavía no completado: cada fallo cuesta 1 vida. */
  competitive?: boolean;
  kind?: 'path' | 'practice' | 'heart_recovery';
  hearts?: number;
  hearts_max?: number;
  /** Sesión que se dejó a medias: se reanuda con los mismos ejercicios */
  resumed?: boolean;
  /** Ejercicios ya respondidos de la sesión reanudada, en orden */
  answered?: { exercise_id: number; correct: boolean }[];
}

// Respuesta de finish_session()
export interface SessionResult {
  correct: number;
  total: number;
  passed: boolean;
  perfect: boolean;
  xp_awarded: number;
  total_points: number;
  status: NodeStatus | null;
  mastery: number;
  next_node_id: number | null;
  new_achievements: Achievement[];
  kind?: 'path' | 'practice' | 'heart_recovery';
  hearts_lost?: number;
  heart_recovered?: boolean;
  gems_earned?: number;
  game?: GameStatus;
}

// Vidas, gemas y racha (get_game_status)
export interface GameStatus {
  hearts: number;
  hearts_max: number;
  next_heart_at: string | null;
  heart_regen_minutes: number;
  gems: number;
  streak: number;
  best_streak: number;
  streak_freezes: number;
  streak_freeze_max: number;
  streak_freeze_cost: number;
  heart_refill_cost: number;
  daily_goal_xp: number;
  today_xp: number;
  active_today: boolean;
  frozen_days: string[];
  recent_gems: { amount: number; reason: string; at: string }[];
  recoveries_left: number;
}
