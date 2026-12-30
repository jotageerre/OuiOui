// Motor de una sesión de Cartes express: cola, reintroducción de errores, turnos, pausa y estadísticas.
// Puro e inmutable (reducer): se prueba con node --test sin React ni voz.
//
// Garantías:
//  · Una tarjeta solo se elimina una vez: cada respuesta lleva el `turn` en que se mostró la tarjeta; si el turno no
//    coincide (transcripción tardía de la tarjeta anterior, evento duplicado) la respuesta se IGNORA.
//  · Una tarjeta fallada vuelve más adelante, no inmediatamente salvo que no quede otra.
//  · La sesión solo está «completed» cuando la cola queda vacía; terminar antes la deja «ended_early».
import type { Verdict } from './validate.ts';

export interface SessionCard {
  id: string;
}

export type SessionStatus = 'active' | 'paused' | 'completed' | 'ended_early';

export interface CardStats {
  attempts: number;
  failures: number;
  /** ¿Se acertó al primer intento? (null: aún sin resolver) */
  firstTry: boolean | null;
  passed: boolean;
}

export interface SessionState {
  status: SessionStatus;
  /** Cola pendiente: la tarjeta actual es queue[0]. */
  queue: string[];
  total: number;
  /** Se incrementa cada vez que cambia la tarjeta actual; invalida respuestas de turnos anteriores. */
  turn: number;
  stats: Record<string, CardStats>;
  startedAt: number;
  /** Tiempo acumulado en pausa (ms) y marca de la pausa en curso. */
  pausedMs: number;
  pausedAt: number | null;
  endedAt: number | null;
}

export function startSession(cardIds: readonly string[], now: number): SessionState {
  const unique = [...new Set(cardIds)];
  return {
    status: unique.length ? 'active' : 'completed',
    queue: unique,
    total: unique.length,
    turn: 1,
    stats: Object.fromEntries(unique.map((id) => [id, { attempts: 0, failures: 0, firstTry: null, passed: false }])),
    startedAt: now,
    pausedMs: 0,
    pausedAt: null,
    endedAt: unique.length ? null : now,
  };
}

export const currentCardId = (s: SessionState): string | null => (s.status === 'active' ? (s.queue[0] ?? null) : null);
export const remaining = (s: SessionState) => s.queue.length;

/** Veredictos que cuentan como intento fallido (near y uncertain no gastan intento). */
const FAIL: ReadonlySet<Verdict> = new Set<Verdict>(['incorrect']);
const PASS: ReadonlySet<Verdict> = new Set<Verdict>(['correct', 'variant', 'accent', 'article']);

/**
 * Posición de reinserción de una tarjeta fallada: unas cuantas tarjetas más adelante, más lejos cuantas más veces
 * falle (repetición adaptativa), sin pasarse del final. Si no quedan otras tarjetas, vuelve a ser la siguiente.
 */
export function reinsertIndex(queueLengthAfterRemoval: number, failures: number): number {
  if (queueLengthAfterRemoval <= 0) return 0;
  return Math.min(queueLengthAfterRemoval, 2 + failures * 2);
}

export type SessionAction =
  | { type: 'answer'; cardId: string; turn: number; verdict: Verdict }
  | { type: 'skip'; cardId: string; turn: number }
  | { type: 'pause'; now: number }
  | { type: 'resume'; now: number }
  | { type: 'end_early'; now: number };

export function reduce(s: SessionState, a: SessionAction): SessionState {
  switch (a.type) {
    case 'answer': {
      if (s.status !== 'active') return s;
      if (a.turn !== s.turn || s.queue[0] !== a.cardId) return s; // obsoleta o duplicada
      const stat = s.stats[a.cardId];
      if (!stat || stat.passed) return s;
      if (PASS.has(a.verdict)) {
        const attempts = stat.attempts + 1;
        const stats = { ...s.stats, [a.cardId]: { ...stat, attempts, firstTry: stat.firstTry ?? true, passed: true } };
        const queue = s.queue.slice(1);
        return { ...s, stats, queue, turn: s.turn + 1, status: queue.length ? 'active' : 'completed', endedAt: queue.length ? null : s.endedAt };
      }
      if (FAIL.has(a.verdict)) {
        const failures = stat.failures + 1;
        const stats = { ...s.stats, [a.cardId]: { ...stat, attempts: stat.attempts + 1, failures, firstTry: stat.firstTry ?? false } };
        const rest = s.queue.slice(1);
        const at = reinsertIndex(rest.length, failures);
        const queue = [...rest.slice(0, at), a.cardId, ...rest.slice(at)];
        return { ...s, stats, queue, turn: s.turn + 1 };
      }
      return s; // near / uncertain: no cambia nada
    }
    case 'skip': {
      // Saltar equivale a fallar sin penalizar el intento: la tarjeta vuelve más adelante.
      if (s.status !== 'active' || a.turn !== s.turn || s.queue[0] !== a.cardId) return s;
      const rest = s.queue.slice(1);
      const stat = s.stats[a.cardId];
      const at = reinsertIndex(rest.length, stat?.failures ?? 0);
      const stats = stat ? { ...s.stats, [a.cardId]: { ...stat, attempts: stat.attempts + 1, failures: stat.failures + 1, firstTry: stat.firstTry ?? false } } : s.stats;
      return { ...s, stats, queue: [...rest.slice(0, at), a.cardId, ...rest.slice(at)], turn: s.turn + 1 };
    }
    case 'pause':
      return s.status === 'active' ? { ...s, status: 'paused', pausedAt: a.now, turn: s.turn + 1 } : s;
    case 'resume':
      return s.status === 'paused'
        ? { ...s, status: 'active', pausedMs: s.pausedMs + Math.max(0, a.now - (s.pausedAt ?? a.now)), pausedAt: null, turn: s.turn + 1 }
        : s;
    case 'end_early':
      return s.status === 'active' || s.status === 'paused'
        ? { ...s, status: 'ended_early', endedAt: a.now, pausedMs: s.pausedAt ? s.pausedMs + Math.max(0, a.now - s.pausedAt) : s.pausedMs, pausedAt: null, turn: s.turn + 1 }
        : s;
  }
}

export interface SessionSummary {
  completed: boolean;
  total: number;
  passed: number;
  attempts: number;
  firstTryCorrect: number;
  /** 0–100: aciertos / intentos (los intentos fallidos bajan la precisión). */
  accuracy: number;
  activeSeconds: number;
  /** Tarjetas que han fallado al menos una vez (para repasar). */
  needsReview: string[];
}

export function summarize(s: SessionState, now: number = s.endedAt ?? s.startedAt): SessionSummary {
  const stats = Object.entries(s.stats);
  const passed = stats.filter(([, c]) => c.passed).length;
  const attempts = stats.reduce((n, [, c]) => n + c.attempts, 0);
  const end = s.endedAt ?? s.pausedAt ?? now;
  const activeMs = Math.max(0, end - s.startedAt - s.pausedMs);
  return {
    completed: s.status === 'completed',
    total: s.total,
    passed,
    attempts,
    firstTryCorrect: stats.filter(([, c]) => c.firstTry === true).length,
    accuracy: attempts ? Math.round((passed / attempts) * 100) : 0,
    activeSeconds: Math.round(activeMs / 1000),
    needsReview: stats.filter(([, c]) => c.failures > 0).map(([id]) => id),
  };
}
