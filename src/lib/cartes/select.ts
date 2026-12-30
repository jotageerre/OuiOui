// Selección de tarjetas para una sesión y registro de progreso de Cartes express (puro, serializable).
import type { BankCard, CardCategory } from '../../content/cartes-bank.ts';
import type { Level } from '../types.ts';
import { gradeFor, isLearned, isMastered, overdueMs, review, type Memory } from './srs.ts';

export type Pool = 'new' | 'learned' | 'errors' | 'due';
export type AnswerMode = 'voice' | 'text' | 'mixed';

export interface SessionSetup {
  level: Level;
  /** null = todas las categorías */
  category: CardCategory | null;
  count: 10 | 20 | 30 | 50;
  mode: AnswerMode;
  pools: Pool[];
}

export interface CardRecord {
  /** Veces superada (pasó al menos una vez). */
  passes: number;
  fails: number;
  lastSeen: number;
  /** Fallada en la última sesión en que apareció. */
  lastWasFail: boolean;
  /** Estado FSRS (repetición espaciada). Ausente en tarjetas anteriores a esta función: se crea en la siguiente sesión. */
  mem?: Memory;
}

export interface CartesProgress {
  version: 1;
  cards: Record<string, CardRecord>;
  /** Sesiones guardadas (las últimas N) para estadísticas. */
  sessions: SessionRecord[];
  /** Ids de sesión ya contabilizados: evita duplicar estadísticas y recompensas. */
  settled: string[];
  /** Evolución del dominio: una muestra por sesión contabilizada. */
  history?: { at: number; learned: number; mastered: number }[];
}

export interface SessionRecord {
  id: string;
  at: number;
  completed: boolean;
  level: Level;
  mode: AnswerMode;
  total: number;
  passed: number;
  attempts: number;
  firstTryCorrect: number;
  seconds: number;
}

export const emptyProgress = (): CartesProgress => ({ version: 1, cards: {}, sessions: [], settled: [] });

export const MAX_SESSIONS = 60;

/** Orden estable pseudoaleatorio (semilla) para poder probar la selección. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const a = [...items];
  let x = (seed >>> 0) || 1;
  const rand = () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 0xffffffff;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Niveles que se mezclan: el elegido y, si faltan tarjetas, el inmediatamente inferior. */
const LEVEL_ORDER: Level[] = ['A2', 'B1', 'B2', 'C1'];

export function pickCards(bank: readonly BankCard[], progress: CartesProgress, setup: SessionSetup, seed: number): BankCard[] {
  const inScope = (c: BankCard) => (setup.category === null || c.category === setup.category);
  const wanted = (c: BankCard) => {
    const r = progress.cards[c.id];
    const isNew = !r;
    const isLearned = !!r && r.passes > 0 && !r.lastWasFail;
    const isError = !!r && r.lastWasFail;
    const isDueNow = !!r?.mem && new Date(r.mem.due).getTime() <= Date.now();
    return (setup.pools.includes('due') && isDueNow) || (setup.pools.includes('new') && isNew) || (setup.pools.includes('learned') && isLearned) || (setup.pools.includes('errors') && isError);
  };

  const idx = LEVEL_ORDER.indexOf(setup.level);
  const exact = bank.filter((c) => c.level === setup.level && inScope(c) && wanted(c));
  let chosen = seededShuffle(exact, seed);
  if (chosen.length < setup.count && idx > 0) {
    const lower = bank.filter((c) => c.level === LEVEL_ORDER[idx - 1] && inScope(c) && wanted(c));
    chosen = [...chosen, ...seededShuffle(lower, seed + 1)];
  }
  // Los errores primero (son lo que más conviene repasar) y luego el resto, sin perder la variedad.
  const errors = chosen.filter((c) => progress.cards[c.id]?.lastWasFail);
  const rest = chosen.filter((c) => !progress.cards[c.id]?.lastWasFail);
  // Dentro de cada grupo, lo más atrasado según FSRS primero (el orden barajado se conserva entre iguales)
  const now = new Date();
  const byDue = (x: BankCard, y: BankCard) => overdueMs(progress.cards[y.id]?.mem, now) - overdueMs(progress.cards[x.id]?.mem, now);
  return [...[...errors].sort(byDue), ...[...rest].sort(byDue)].slice(0, setup.count);
}

export interface SettleInput {
  sessionId: string;
  now: number;
  setup: Pick<SessionSetup, 'level' | 'mode'>;
  completed: boolean;
  total: number;
  passed: number;
  attempts: number;
  firstTryCorrect: number;
  seconds: number;
  /** Resultado por tarjeta de la sesión. */
  cards: Record<string, { passed: boolean; failures: number }>;
}

/**
 * Incorpora una sesión al progreso. IDEMPOTENTE: la misma sesión no se cuenta dos veces (reintento de guardado,
 * doble toque, reapertura de la app).
 */
export function settleSession(p: CartesProgress, s: SettleInput): { progress: CartesProgress; counted: boolean } {
  if (p.settled.includes(s.sessionId)) return { progress: p, counted: false };
  const cards = { ...p.cards };
  for (const [id, r] of Object.entries(s.cards)) {
    const prev = cards[id] ?? { passes: 0, fails: 0, lastSeen: 0, lastWasFail: false };
    // «lastWasFail» solo se limpia si la tarjeta se SUPERÓ; una abandonada con fallos sigue como error
    const lastWasFail = r.passed ? false : r.failures > 0 ? true : prev.lastWasFail;
    const grade = gradeFor(r);
    cards[id] = {
      passes: prev.passes + (r.passed ? 1 : 0),
      fails: prev.fails + r.failures,
      lastSeen: s.now,
      lastWasFail,
      ...(grade ? { mem: review(prev.mem, grade, new Date(s.now)) } : prev.mem ? { mem: prev.mem } : {}),
    };
  }
  const record: SessionRecord = {
    id: s.sessionId, at: s.now, completed: s.completed, level: s.setup.level, mode: s.setup.mode,
    total: s.total, passed: s.passed, attempts: s.attempts, firstTryCorrect: s.firstTryCorrect, seconds: s.seconds,
  };
  return {
    counted: true,
    progress: {
      version: 1,
      cards,
      sessions: [record, ...p.sessions].slice(0, MAX_SESSIONS),
      settled: [s.sessionId, ...p.settled].slice(0, 200),
      history: [...(p.history ?? []), { at: s.now, learned: Object.values(cards).filter((c) => isLearned(c.mem)).length, mastered: Object.values(cards).filter((c) => isMastered(c.mem)).length }].slice(-60),
    },
  };
}

/** Tarjetas «dominadas»: superadas al menos 3 veces y sin fallo reciente. */
export const masteredCount = (p: CartesProgress) =>
  Object.values(p.cards).filter((r) => r.passes >= 3 && !r.lastWasFail).length;

export const totalPassedCards = (p: CartesProgress) => Object.values(p.cards).reduce((n, r) => n + r.passes, 0);
