// Progreso educativo: Repaso de hoy, Carnet d'erreurs, mapa de competencias, informe semanal y objetivo.
// Todo se calcula en el servidor a partir de learning_evidence (datos reales, sin IA).
import { supabase } from './supabase';
import type { SessionStart } from './types';

export type Skill = 'listening' | 'reading' | 'speaking' | 'writing' | 'grammar' | 'vocabulary' | 'pronunciation';
export const SKILLS: Skill[] = ['listening', 'reading', 'speaking', 'writing', 'grammar', 'vocabulary', 'pronunciation'];

/** Estado del modelo de dominio (servidor: _concept_state). 'clean' = sin ningún fallo. */
export type MistakeStatus = 'new' | 'in_progress' | 'improving' | 'mastered' | 'clean';

export interface Mistake {
  concept: string;
  label: string;
  category: string;
  topic_id: number | null;
  topic_title: string | null;
  errors: number;
  recent_errors: number;
  last_error_at: string;
  first_error_at: string;
  corrects_since: number;
  status: MistakeStatus;
  priority: number;
  /** Fallos por semana, de hace 3 semanas a esta */
  weekly: number[];
  sample: { wrong?: string; right?: string; note?: string } | null;
  active_errors: number;
  recent_accuracy: number | null;
  total_attempts: number;
  total_correct: number;
  trend: number | null;
}

export type Period = 'week' | 'month' | 'all';
export const PERIODS: Period[] = ['week', 'month', 'all'];

/** Un concepto del panel «Mis errores»: histórico (nunca se borra) ≠ errores activos (lo que queda por trabajar). */
export interface DashboardConcept {
  concept: string;
  label: string;
  category: string;
  topic_id: number | null;
  topic_title: string | null;
  status: MistakeStatus;
  active_errors: number;
  priority: number;
  historical_errors: number;
  total_attempts: number;
  total_correct: number;
  period_correct: number;
  period_incorrect: number;
  period_partial: number;
  /** 0–1; null si no hubo intentos en el periodo */
  period_accuracy: number | null;
  recent_accuracy: number | null;
  /** Puntos: precisión últimos 7 días − 30 anteriores (null = datos insuficientes) */
  trend: number | null;
  streak_correct: number;
  last_error_at: string | null;
  last_correct_at: string | null;
  /** Hay ≥ 3 ejercicios de ESE concepto (la práctica es estricta: no se rellena con otros) */
  can_practice: boolean;
}

export interface MistakeDashboard {
  period: Period;
  from: string | null;
  summary: { attempts: number; correct: number; incorrect: number; partial: number; accuracy: number | null };
  improved: { concept: string; label: string; trend: number }[];
  declined: { concept: string; label: string; trend: number }[];
  concepts: DashboardConcept[];
}

export interface ConceptHistory {
  concept: string;
  label: string | null;
  topic_id: number | null;
  can_practice: boolean;
  state: {
    status: MistakeStatus; active_errors: number; priority: number; historical_errors: number; total_attempts: number;
    total_correct: number; total_partial: number; streak_correct: number; recent_accuracy: number | null;
    last7_accuracy: number | null; prev30_accuracy: number | null; trend: number | null; first_at: string | null;
    last_error_at: string | null; last_correct_at: string | null;
  } | null;
  days: { date: string; correct: number; incorrect: number }[];
  weeks: { week: string; correct: number; incorrect: number }[];
  months: { month: string; correct: number; incorrect: number }[];
  common_errors: { error_type: string; count: number; sample: { wrong?: string; right?: string; note?: string } | null; last_seen_at: string }[];
  examples: { at: string; prompt: string; context: string | null; answer: string; correct: string; fixed_later: boolean }[];
}

export interface SkillScore {
  skill: Skill;
  /** null = datos insuficientes (nunca se inventa un porcentaje) */
  score: number | null;
  sufficient: boolean;
  evidence: number;
  last_at: string | null;
  trend: number | null;
  /** Puntuación de hace 30 días, solo si entonces había datos suficientes */
  score_30d?: number | null;
  sufficient_30d?: boolean;
}

export type PlanItemKind = 'concept' | 'vocabulary' | 'speaking' | 'writing' | 'listening' | 'mission' | 'delf';
export interface PlanItem {
  kind: PlanItemKind;
  key?: string;
  label: string | null;
  target: number;
  done: number;
  status: 'pending' | 'in_progress' | 'completed';
  mastered: boolean;
  minutes: number;
  added?: boolean;
  /** v10: minutos previstos y origen (p. ej. 'delf' si viene de «Ajouter à mon plan») */
  planned_minutes?: number;
  origin?: 'delf';
  level?: string;
  /** v11: por qué el DELF cambia este objetivo (prueba más floja / prueba que mejora) */
  reason?: 'delf_weakest' | 'delf_improving';
  delf_part?: 'listening' | 'reading' | 'writing' | 'speaking';
  delf_score?: number;
}
export interface WeeklyPlan {
  week_start: string;
  week_end?: string;
  exists: boolean;
  items: PlanItem[];
  total?: number;
  completed?: number;
  minutes_left?: number;
}

export interface DiagnosticResult {
  session_id: string;
  finished: boolean;
  answered: number;
  total: number;
  sufficient: boolean;
  by_level: { level: 'A2' | 'B1' | 'B2' | 'C1'; answered: number; accuracy: number | null }[];
  level: { code: 'pre-A2' | 'A2' | 'B1' | 'B2'; qualifier: 'pre' | 'initial' | 'mid' | 'advanced' } | null;
  skills: { skill: 'grammar' | 'vocabulary' | 'reading' | 'listening'; answered: number; accuracy: number; sufficient: boolean; level: string | null }[];
  not_measured: string[];
  recommendation: { start_level: 'A2' | 'B1' | 'B2'; review: { concept: string; label: string; topic_id: number | null; topic_title: string | null }[] } | null;
  current_level: string | null;
}

export interface SessionSummary {
  total: number;
  correct: number;
  incorrect: number;
  xp: number;
  replays: number;
  improved: { concept: string; label: string }[];
  to_review: { concept: string; label: string; topic_id: number | null }[];
  next: ReviewSection | null;
}

export interface CorrectivePreview {
  available: boolean;
  concepts: { concept: string; label: string; errors: number; practicable: boolean }[];
}

export interface VocabSuggestion {
  card_id: number;
  french: string;
  meaning: string;
  fails: number;
}

/** `done`: ya hecho HOY según los datos guardados (sesión terminada, grabaciones…), no según la app. */
export type ReviewSection =
  | { kind: 'vocabulary'; items: number; minutes: number; done: boolean }
  | {
      kind: 'mistake'; concept: string; label: string; status: MistakeStatus; items: number; minutes: number; done: boolean;
      /** active = errores activos · declining = precisión reciente en caída · done = repasado hoy */
      reason: 'active' | 'declining' | 'done';
      active_errors: number; historical_errors: number; recent_accuracy: number | null; trend: number | null;
    }
  | { kind: 'listening'; items: number; minutes: number; score: number | null; done: boolean }
  | { kind: 'pronunciation'; items: number; minutes: number; score: number | null; done: boolean };

export interface ReviewPlan {
  sections: ReviewSection[];
  /** Solo lo pendiente */
  total_items: number;
  estimated_minutes: number;
  pending: number;
  done: number;
}

export interface WeeklyReport {
  week_start: string;
  week_end: string;
  days_studied: number;
  minutes: number;
  words_reviewed: number;
  exercises: number;
  accuracy: number | null;
  speaking_minutes: number;
  texts_written: number;
  listening_exercises: number;
  conversations: number;
  xp: number;
  improved: Skill[];
  declined: Skill[];
  to_work: { concept: string; label: string; errors: number }[];
}

export type LearningGoal = 'travel' | 'studies' | 'work' | 'delf' | 'living' | 'relationships' | 'culture' | 'other';
export const LEARNING_GOALS: LearningGoal[] = ['travel', 'studies', 'work', 'delf', 'living', 'relationships', 'culture', 'other'];

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const getReviewPlan = () => rpc<ReviewPlan>('get_review_plan');
export const getMistakes = () => rpc<Mistake[]>('get_mistakes');
/** Panel «Mis errores» de un periodo (una sola consulta para todos los conceptos). */
export const getMistakeDashboard = (period: Period) => rpc<MistakeDashboard>('get_mistake_dashboard', { p_period: period });
/** Evolución de un concepto: semana, 8 semanas, 6 meses, errores frecuentes y respuestas falladas. */
export const getConceptHistory = (concept: string) => rpc<ConceptHistory>('get_concept_history', { p_concept: concept });
export const getSkillMap = () => rpc<SkillScore[]>('get_skill_map');
export const getWeeklyReport = (offset = 0) => rpc<WeeklyReport>('get_weekly_report', { p_offset: offset });
export const setLearningGoal = (goal: LearningGoal | null) => rpc<{ learning_goal: LearningGoal | null }>('set_learning_goal', { p_goal: goal });

export const getWeeklyPlan = (offset = 0) => rpc<WeeklyPlan>('get_weekly_plan', { p_offset: offset });
export const startDiagnostic = () => rpc<SessionStart>('start_diagnostic');
export const getDiagnosticResult = (sessionId?: string) => rpc<DiagnosticResult | null>('get_diagnostic_result', { p_session_id: sessionId ?? null });
export const applyDiagnosticLevel = (sessionId: string) => rpc<{ current_level: string }>('apply_diagnostic_level', { p_session_id: sessionId });
export const getSessionSummary = (sessionId: string) => rpc<SessionSummary>('get_session_summary', { p_session_id: sessionId });
/** «Corregir mis errores» tras Écrire (submission) o Parler (grabación). */
export type CorrectiveSource = 'writing' | 'speaking' | 'carnet';
export const getCorrectivePreview = (source: CorrectiveSource, ref: string) =>
  rpc<CorrectivePreview>('get_corrective_preview', { p_source: source, p_ref: ref });
export const startCorrectiveSession = (source: CorrectiveSource, ref: string) =>
  rpc<SessionStart>('start_corrective_session', { p_source: source, p_ref: ref });
export const getVocabSuggestions = () => rpc<VocabSuggestion[]>('get_vocab_suggestions');
export const acceptVocabSuggestions = (cardIds: number[]) => rpc<{ added: number; deck_id: number | null }>('accept_vocab_suggestions', { p_card_ids: cardIds });
export const dismissVocabSuggestion = (cardId: number) => rpc<void>('dismiss_vocab_suggestion', { p_card_id: cardId });

/** Repaso corto con el motor de ejercicios de siempre: un concepto, comprensión oral o una competencia. */
export const startReviewSession = (kind: 'concept' | 'listening' | 'skill', key?: string) =>
  rpc<SessionStart>('start_review_session', { p_kind: kind, p_key: key ?? null });

export async function getLearningGoal(userId: string): Promise<LearningGoal | null> {
  const { data } = await supabase.from('profiles').select('learning_goal').eq('id', userId).maybeSingle();
  return ((data as { learning_goal?: LearningGoal | null } | null)?.learning_goal) ?? null;
}

// ------------------------------------------------------------------ v10: objetivo con fecha, tiempo y coach
export interface Goal {
  goal: LearningGoal | null;
  level: 'A2' | 'B1' | 'B2' | 'C1' | null;
  target_date: string | null;
  /** Semanas hasta la fecha (solo planificación) */
  weeks_left: number | null;
  minutes_week: number | null;
}
export interface WeeklyCoach {
  username: string | null;
  goal: Goal;
  last_week: { improved: Skill[]; declined: Skill[]; days_studied: number; minutes: number };
  difficulties: { concept: string; label: string }[];
  plan: WeeklyPlan & { budget?: number | null; planned_minutes?: number; by_kind?: Partial<Record<PlanItemKind, number>> };
}
export const getGoal = () => rpc<Goal>('get_goal');
export const setGoal = (goal: LearningGoal | null, level: Goal['level'], targetDate: string | null) =>
  rpc<Goal>('set_goal', { p_goal: goal, p_level: level, p_target_date: targetDate });
export const setStudyTime = (minutesWeek: number | null) => rpc<Goal>('set_study_time', { p_minutes_week: minutesWeek });
export const getWeeklyCoach = () => rpc<WeeklyCoach>('get_weekly_coach');
