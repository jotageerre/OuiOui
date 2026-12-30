// Préparer le DELF (preparación y simulación; OuiOui no certifica). Todo lo calcula el servidor:
// las pruebas de comprensión son sesiones del motor (kind 'delf'), la producción es Écrire / Parler.
import { supabase } from './supabase';
import type { SessionStart } from './types';

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export type DelfLevel = 'A2' | 'B1' | 'B2' | 'C1';
export type DelfMode = 'training' | 'mock';
export type DelfPart = 'listening' | 'reading' | 'writing' | 'speaking';
export const DELF_PARTS: DelfPart[] = ['listening', 'reading', 'writing', 'speaking'];

export interface DelfExam {
  id: number;
  slug: string;
  level: DelfLevel;
  title: string;
  /** speaking_prep: preparación de la Production orale (V2) */
  minutes: Record<DelfPart, number> & { speaking_prep?: number };
  items: { listening: number; reading: number };
  writing_prompt_id: number | null;
  speaking_prompt_id: number | null;
}

export interface DelfResult {
  scores: Record<DelfPart, number | null>;
  total: number | null;
  /** solid = preparación sólida · close = cerca del objetivo · not_yet = aún no (estimación, no aprobado oficial) */
  estimation: 'solid' | 'close' | 'not_yet' | null;
  sufficient: boolean;
  strengths: string[];
  to_work: { concept: string; label: string; errors: number; practicable: boolean }[];
  writing: { submission_id: string; score: number | null } | null;
  writing_timed_out?: boolean;
  speaking_missed?: boolean;
  speaking: { attempt_id: string; transcript: string; evaluated: boolean; feedback: string | null; errors: { original: string; correction: string; explanation_es: string }[] } | null;
}

export interface DelfAttempt {
  id: string;
  mode: DelfMode;
  status: 'in_progress' | 'finished';
  started_at: string;
  finished_at: string | null;
  exam: DelfExam;
  /** Hora del servidor al responder: el tiempo restante se calcula con ella (nunca solo con el reloj del móvil). */
  server_now: string;
  parts: {
    listening: { started: boolean; done: boolean; deadline: string | null };
    reading: { started: boolean; done: boolean; deadline: string | null };
    writing: DelfWritingState;
    speaking: DelfSpeakingState;
  };
  result: DelfResult | null;
}

/** Production écrite (V2): reloj del servidor; entregada = done (también vacía o por tiempo). */
export interface DelfWritingState {
  started: boolean;
  started_at: string | null;
  deadline: string | null;
  submission_id: string | null;
  done: boolean;
  timed_out: boolean;
  empty: boolean;
  evaluated: boolean;
}
/** Production orale (V2): preparación → producción. open = entrenamiento sin reloj. */
export interface DelfSpeakingState {
  started: boolean;
  prep_deadline: string | null;
  deadline: string | null;
  production_started_at: string | null;
  phase: 'not_started' | 'open' | 'prep' | 'production' | 'over' | 'done';
  missed: boolean;
  done: boolean;
  evaluated: boolean;
}
/** Estado de una producción para su pantalla (borrador del servidor incluido). */
export interface DelfProduction<S = DelfWritingState | DelfSpeakingState> {
  attempt_id: string;
  part: 'writing' | 'speaking';
  mode: DelfMode;
  server_now: string;
  minutes: number;
  prep_minutes: number;
  state: S;
  draft: string | null;
  draft_at: string | null;
  /** el examen blanco ya no admite cambios en esta parte */
  locked: boolean;
  prompt_id: number | null;
}

export type DelfTrend = { trend: 'up' | 'stable' | 'down' | 'insufficient'; n: number; delta: number | null };
export interface DelfHistoryGroup {
  level: DelfLevel;
  mode: DelfMode;
  attempts: {
    id: string;
    exam_title: string;
    finished_at: string;
    total: number | null;
    estimation: DelfResult['estimation'];
    scores: Record<DelfPart, number | null> | null;
    previous_total: number | null;
    delta_total: number | null;
  }[];
  trends: Record<'total' | DelfPart, DelfTrend>;
}

export interface DelfOverviewItem {
  exam: DelfExam;
  in_progress: { id: string; mode: DelfMode } | null;
  last: { id: string; mode: DelfMode; finished_at: string; total: number | null; estimation: DelfResult['estimation'] } | null;
}

export interface DelfReviewItem {
  exercise_id: number;
  prompt: string;
  type: string;
  given: string | null;
  answered: boolean;
  correct: boolean;
  correct_answer: string;
  explanation: string;
  transcript: string | null;
}

export type DelfSessionStart = SessionStart & { delf?: { attempt_id: string; part: DelfPart; mode: DelfMode; deadline: string | null } };

export const getDelfOverview = () => rpc<DelfOverviewItem[]>('get_delf_overview');
export const startDelfAttempt = (examId: number, mode: DelfMode) => rpc<DelfAttempt>('start_delf_attempt', { p_exam_id: examId, p_mode: mode });
export const getDelfAttempt = (id: string) => rpc<DelfAttempt>('get_delf_attempt', { p_attempt_id: id });
export const startDelfPart = (id: string, part: 'listening' | 'reading') => rpc<DelfSessionStart>('start_delf_part', { p_attempt_id: id, p_part: part });
export const finishDelfPart = (id: string, part: 'listening' | 'reading') => rpc<DelfAttempt>('finish_delf_part', { p_attempt_id: id, p_part: part });
export const linkDelfProduction = (id: string, part: 'writing' | 'speaking', ref: string) =>
  rpc<DelfAttempt>('link_delf_production', { p_attempt_id: id, p_part: part, p_ref: ref });
export const finishDelfAttempt = (id: string) => rpc<DelfAttempt>('finish_delf_attempt', { p_attempt_id: id });
export const refreshDelfResult = (id: string) => rpc<DelfAttempt>('refresh_delf_result', { p_attempt_id: id });
export const getDelfReview = (id: string, part: 'listening' | 'reading') => rpc<DelfReviewItem[]>('get_delf_review', { p_attempt_id: id, p_part: part });
export const addDelfToPlan = (id: string) => rpc<{ added: number }>('add_delf_to_plan', { p_attempt_id: id });

// ------------------------------------------------------------------ V2: producción con reloj e historial
export const startDelfProduction = <S extends DelfWritingState | DelfSpeakingState>(id: string, part: 'writing' | 'speaking') =>
  rpc<DelfProduction<S>>('start_delf_production', { p_attempt_id: id, p_part: part });
export const beginDelfSpeaking = (id: string) => rpc<DelfProduction<DelfSpeakingState>>('begin_delf_speaking', { p_attempt_id: id });
export const saveDelfDraft = (id: string, text: string) =>
  rpc<{ saved: boolean; production: DelfProduction<DelfWritingState> }>('save_delf_draft', { p_attempt_id: id, p_text: text });
export const submitDelfWriting = (id: string, text: string) =>
  rpc<{ submission_id: string | null; timed_out: boolean; empty: boolean; word_count: number; attempt: DelfAttempt }>(
    'submit_delf_writing', { p_attempt_id: id, p_text: text });
export const getDelfHistory = () => rpc<DelfHistoryGroup[]>('get_delf_history');

// ------------------------------------------------------------------ shadowing
export interface ShadowItem {
  id: number;
  slug: string;
  cefr: DelfLevel;
  target_text: string;
  context_text: string | null;
  instruction: string;
  best: number | null;
}
export interface ShadowFeedback {
  target: string;
  transcript: string;
  total: number;
  recognized: number;
  omissions: number;
  substitutions: number;
  extra: number;
  tokens: { op: 'ok' | 'omission' | 'substitution' | 'extra'; expected?: string; given?: string }[];
  pronunciation: null;
}
export const getShadowing = () => rpc<{ level: 1 | 2 | 3 | 4; items: ShadowItem[] | null }[]>('get_shadowing');
export const getShadowingFeedback = (attemptId: string) => rpc<ShadowFeedback>('get_shadowing_feedback', { p_attempt_id: attemptId });
