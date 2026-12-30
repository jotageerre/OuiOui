// Repetición espaciada de Cartes express con FSRS (ts-fsrs): el MISMO algoritmo de referencia con el que el proyecto
// verifica el planificador SQL del vocabulario del servidor (supabase/tests/fsrs_parity.test.sql). Aquí se ejecuta en el
// dispositivo (las tarjetas del banco no viven en la base de datos) y es DETERMINISTA: sin «fuzz» aleatorio.
// El estado se guarda dentro del registro de cada tarjeta (CardRecord.mem) y se actualiza una sola vez por sesión
// (settleSession es idempotente por id de sesión).
import { createEmptyCard, fsrs, Rating, State, type Card } from 'ts-fsrs';

export interface Memory {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number;
  last_review: string | null;
}

const scheduler = fsrs({ enable_fuzz: false, enable_short_term: true });

const toMemory = (c: Card): Memory => ({
  due: c.due.toISOString(), stability: c.stability, difficulty: c.difficulty, elapsed_days: c.elapsed_days, scheduled_days: c.scheduled_days,
  reps: c.reps, lapses: c.lapses, learning_steps: c.learning_steps, state: c.state, last_review: c.last_review ? c.last_review.toISOString() : null,
});
const toCard = (m: Memory): Card => ({
  due: new Date(m.due), stability: m.stability, difficulty: m.difficulty, elapsed_days: m.elapsed_days, scheduled_days: m.scheduled_days,
  reps: m.reps, lapses: m.lapses, learning_steps: m.learning_steps, state: m.state as State, last_review: m.last_review ? new Date(m.last_review) : undefined,
} as Card);

export type Grade = 'again' | 'hard' | 'good' | 'easy';
const RATING: Record<Grade, Rating.Again | Rating.Hard | Rating.Good | Rating.Easy> = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy };

/**
 * Calificación de una tarjeta tras una sesión:
 *  · superada a la primera → good · superada tras fallar → hard · no superada con fallos → again · sin tocar → null (no se repasa).
 */
export function gradeFor(r: { passed: boolean; failures: number }): Grade | null {
  if (r.passed) return r.failures === 0 ? 'good' : 'hard';
  return r.failures > 0 ? 'again' : null;
}

export function review(prev: Memory | undefined, grade: Grade, now: Date): Memory {
  const card = prev ? toCard(prev) : createEmptyCard(now);
  return toMemory(scheduler.next(card, now, RATING[grade]).card);
}

export const isDue = (m: Memory | undefined, now: Date) => !!m && new Date(m.due).getTime() <= now.getTime();

/** Aprendida = ya ha salido de «nuevo» y tiene al menos un repaso correcto. Dominada = estabilidad ≥ 21 días y en repaso. */
export const isLearned = (m: Memory | undefined) => !!m && m.reps > 0 && m.state === State.Review;
export const isMastered = (m: Memory | undefined) => !!m && m.state === State.Review && m.stability >= 21;

export interface SrsOverview {
  due: number;
  learned: number;
  mastered: number;
  /** Repasos que vencerán en las próximas 24 h / 3 días / 7 días (acumulado). */
  upcoming: { day1: number; day3: number; day7: number };
}

export function overview(mems: readonly (Memory | undefined)[], now: Date): SrsOverview {
  const t = now.getTime();
  const DAY = 86_400_000;
  const live = mems.filter((m): m is Memory => !!m);
  const in_ = (m: Memory, days: number) => { const d = new Date(m.due).getTime(); return d > t && d <= t + days * DAY; };
  return {
    due: live.filter((m) => isDue(m, now)).length,
    learned: live.filter(isLearned).length,
    mastered: live.filter(isMastered).length,
    upcoming: { day1: live.filter((m) => in_(m, 1)).length, day3: live.filter((m) => in_(m, 3)).length, day7: live.filter((m) => in_(m, 7)).length },
  };
}

/** Prioridad para elegir tarjetas: las más atrasadas primero. */
export const overdueMs = (m: Memory | undefined, now: Date) => (m ? now.getTime() - new Date(m.due).getTime() : -Infinity);
