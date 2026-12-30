// Estadísticas de práctica y logros de las funciones nuevas (Cartes express, conjugador, expresión libre, À la une).
// Todo se DERIVA de los registros locales: no hay contadores que se puedan inflar. Los logros se calculan sobre elementos
// DISTINTOS (tarjetas, verbos, actividades, días), así que repetir lo mismo no da recompensas ilimitadas, y como son
// una función de los datos, son idempotentes por construcción.
// Nota: el XP, las vidas y la racha oficiales son del servidor y no se tocan aquí.
import type { Attempt } from '../expression/store';
import type { CartesProgress } from '../cartes/select';
import type { ReadingProgress } from '../alaune';
import { overview, type SrsOverview } from '../cartes/srs.ts';

export interface StatsInput {
  cartes: CartesProgress;
  attempts: readonly Attempt[];
  reading: ReadingProgress;
  /** Concepto pedagógico de una tarjeta (null si no se conoce). */
  conceptOf: (cardId: string) => string | null;
  now: number;
  /** Kind de actividad de expresión (image/opinion) por id. */
  kindOf: (activityId: string) => 'image' | 'opinion' | null;
}

export interface AchievementDef { id: string; target: number; value: (s: Stats) => number }
export interface AchievementState { id: string; target: number; value: number; unlocked: boolean }

export interface Stats {
  cardsMastered: number;
  distinctCardsPassed: number;
  totalPassesAllTime: number;
  sessions: number;
  completedSessions: number;
  accuracy: number | null;
  studySeconds: number;
  verbsPracticed: number;
  expressionAnswers: number;
  imageDescriptions: number;
  opinionAnswers: number;
  readingDone: number;
  longestWords: number;
  writingTrend: { at: number; total: number }[];
  weakConcepts: { concept: string; count: number }[];
  activeDays: string[];
  /** Días distintos con actividad en los últimos 7 días (incluido hoy). */
  weekActiveDays: number;
  weekSeconds: number;
  achievements: AchievementState[];
  /** Repetición espaciada (FSRS) de Cartes express. */
  srs: SrsOverview;
  masteryHistory: { at: number; learned: number; mastered: number }[];
  frequentErrors: { id: string; fails: number }[];
}

const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DAY = 86_400_000;

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_deck', target: 1, value: (s) => s.completedSessions },
  { id: 'cards_100', target: 100, value: (s) => s.distinctCardsPassed },
  { id: 'descriptions_10', target: 10, value: (s) => s.expressionAnswers },
  { id: 'verbs_50', target: 50, value: (s) => s.verbsPracticed },
  { id: 'week_streak', target: 7, value: (s) => longestRun(s.activeDays) },
  { id: 'first_100_words', target: 100, value: (s) => s.longestWords },
];

/** Racha más larga de días consecutivos con actividad. */
export function longestRun(days: readonly string[]): number {
  const set = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of set) {
    const [y, m, dd] = d.split('-').map(Number);
    const t = Date.UTC(y, m - 1, dd);
    run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    prev = t;
    best = Math.max(best, run);
  }
  return best;
}

export function buildStats(i: StatsInput): Stats {
  const cardRecords = Object.entries(i.cartes.cards);
  const passed = cardRecords.filter(([, r]) => r.passes > 0);
  const sessions = i.cartes.sessions;
  const attemptsTotal = sessions.reduce((n, s) => n + s.attempts, 0);
  const passedTotal = sessions.reduce((n, s) => n + s.passed, 0);

  const verbs = new Set<string>();
  for (const [id] of passed) { const m = /^vb:(.+):[a-z_]+:\d$/.exec(id); if (m) verbs.add(m[1]); }

  // Respuestas de expresión: se cuentan por actividad distinta con al menos un intento
  const byActivity = new Map<string, Attempt[]>();
  for (const a of i.attempts) byActivity.set(a.activityId, [...(byActivity.get(a.activityId) ?? []), a]);
  const distinct = [...byActivity.keys()];

  const concepts = new Map<string, number>();
  for (const [id, r] of cardRecords) {
    if (!r.lastWasFail) continue;
    const c = i.conceptOf(id);
    if (c) concepts.set(c, (concepts.get(c) ?? 0) + Math.max(1, r.fails));
  }
  for (const a of i.attempts.slice(0, 10)) for (const e of a.result.errors) if (e.severity === 'error' && e.concept) concepts.set(e.concept, (concepts.get(e.concept) ?? 0) + 1);

  const days = new Set<string>();
  for (const s of sessions) days.add(dayKey(s.at));
  for (const a of i.attempts) days.add(dayKey(a.at));
  for (const r of Object.values(i.reading)) days.add(dayKey(r.lastAt));
  const weekStart = i.now - 6 * DAY;
  const weekDays = new Set([...sessions.map((s) => s.at), ...i.attempts.map((a) => a.at), ...Object.values(i.reading).map((r) => r.lastAt)].filter((t) => t >= weekStart - DAY && dayKey(t) >= dayKey(weekStart)).map(dayKey));

  const base: Stats = {
    cardsMastered: cardRecords.filter(([, r]) => r.passes >= 3 && !r.lastWasFail).length,
    distinctCardsPassed: passed.length,
    totalPassesAllTime: cardRecords.reduce((n, [, r]) => n + r.passes, 0),
    sessions: sessions.length,
    completedSessions: sessions.filter((s) => s.completed).length,
    accuracy: attemptsTotal ? Math.round((passedTotal / attemptsTotal) * 100) : null,
    studySeconds: sessions.reduce((n, s) => n + s.seconds, 0),
    verbsPracticed: verbs.size,
    expressionAnswers: distinct.length,
    imageDescriptions: distinct.filter((id) => i.kindOf(id) === 'image').length,
    opinionAnswers: distinct.filter((id) => i.kindOf(id) === 'opinion').length,
    readingDone: Object.keys(i.reading).length,
    longestWords: i.attempts.reduce((m, a) => Math.max(m, a.words), 0),
    writingTrend: [...i.attempts].sort((a, b) => a.at - b.at).slice(-10).map((a) => ({ at: a.at, total: a.result.total })),
    weakConcepts: [...concepts.entries()].map(([concept, count]) => ({ concept, count })).sort((a, b) => b.count - a.count || a.concept.localeCompare(b.concept)).slice(0, 5),
    activeDays: [...days].sort(),
    weekActiveDays: weekDays.size,
    weekSeconds: sessions.filter((s) => s.at >= weekStart).reduce((n, s) => n + s.seconds, 0),
    achievements: [],
    srs: overview(cardRecords.map(([, r]) => r.mem), new Date(i.now)),
    masteryHistory: (i.cartes.history ?? []).slice(-12),
    frequentErrors: cardRecords.filter(([, r]) => r.fails >= 2).map(([id, r]) => ({ id, fails: r.fails })).sort((a, b) => b.fails - a.fails || a.id.localeCompare(b.id)).slice(0, 5),
  };
  base.achievements = ACHIEVEMENTS.map((a) => { const value = a.value(base); return { id: a.id, target: a.target, value: Math.min(value, a.target), unlocked: value >= a.target }; });
  return base;
}
