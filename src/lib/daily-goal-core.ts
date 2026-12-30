// Objetivo diario COHERENTE: tres tipos distintos que no se mezclan.
//   · minutes    — tiempo de estudio de hoy (contador LOCAL del dispositivo)
//   · xp         — XP de hoy frente al objetivo de XP del servidor (el que ya existía)
//   · activities — actividades terminadas hoy (contador local)
// Si el alumno eligió minutos, el XP NO se usa para decidir si lo cumplió (y al revés). Si el dato necesario no se conoce,
// el resultado es null («no sé»), nunca «cumplido»: ante la duda se recuerda.
// Limitación declarada: el tiempo y las actividades son los que mide ESTE dispositivo (pantallas de estudio abiertas con la
// app en primer plano); el servidor no ofrece minutos diarios fiables.

export type GoalKind = 'minutes' | 'xp' | 'activities';
export const GOAL_KINDS: readonly GoalKind[] = ['minutes', 'xp', 'activities'];
export const ACTIVITY_TARGETS = [1, 2, 3, 5] as const;

export interface DailyRecord { day: string; seconds: number; activities: number }

export const dayKeyLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const emptyDay = (now: Date): DailyRecord => ({ day: dayKeyLocal(now), seconds: 0, activities: 0 });

/** Un registro de otro día cuenta como vacío (nuevo día = contadores a cero, también tras cambiar de zona horaria). */
export const forToday = (r: DailyRecord | null, now: Date): DailyRecord => (r && r.day === dayKeyLocal(now) ? r : emptyDay(now));

export function addStudy(r: DailyRecord | null, now: Date, seconds: number, activities = 0): DailyRecord {
  const cur = forToday(r, now);
  return { day: cur.day, seconds: Math.min(24 * 3600, cur.seconds + Math.max(0, Math.round(seconds))), activities: Math.min(999, cur.activities + Math.max(0, activities)) };
}

export interface GoalInput {
  kind: GoalKind;
  goalMinutes: number;
  goalActivities: number;
  daily: DailyRecord;
  xpToday: number | null;
  xpGoal: number | null;
}

export function goalProgress(i: GoalInput): { reached: boolean | null; done: number; target: number } {
  switch (i.kind) {
    case 'minutes': return { reached: Math.floor(i.daily.seconds / 60) >= i.goalMinutes, done: Math.floor(i.daily.seconds / 60), target: i.goalMinutes };
    case 'activities': return { reached: i.daily.activities >= i.goalActivities, done: i.daily.activities, target: i.goalActivities };
    case 'xp':
      if (i.xpToday === null || i.xpGoal === null || i.xpGoal <= 0) return { reached: null, done: 0, target: 0 };
      return { reached: i.xpToday >= i.xpGoal, done: i.xpToday, target: i.xpGoal };
  }
}

// ------------------------------------------------------------------------------------------ reloj de estudio
/** Pantallas que cuentan como «estudiar» (el resto —ajustes, perfil, tienda…— no suma tiempo). */
export const STUDY_ROUTES = new Set([
  'session', 'flashcards', 'lesson', 'cartes', 'expression', 'conjugator', 'tenses', 'alaune', 'speaking', 'writing', 'conversation', 'shadowing',
  'delf', 'missions', 'stories', 'real', 'pronunciation', 'diagnostic', 'audios', 'grammar', 'deck', 'errors', 'resources', 'escucha',
]);
export const isStudyRoute = (segments: readonly string[]) => segments[0] === '(app)' && !!segments[1] && STUDY_ROUTES.has(segments[1]);
