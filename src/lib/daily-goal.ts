// Almacenamiento local del objetivo diario (la lógica pura está en daily-goal-core.ts, con tests).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addStudy, emptyDay, forToday, type DailyRecord } from './daily-goal-core';

export * from './daily-goal-core';

// ------------------------------------------------------------------------------------------ almacenamiento
const key = (userId: string) => `ouioui:daily:v1:${userId}`;

export async function loadDaily(userId: string, now: Date = new Date()): Promise<DailyRecord> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    const v = raw ? (JSON.parse(raw) as Partial<DailyRecord>) : null;
    const rec = v && typeof v.day === 'string' ? { day: v.day, seconds: Math.max(0, Number(v.seconds) || 0), activities: Math.max(0, Number(v.activities) || 0) } : null;
    return forToday(rec, now);
  } catch { return emptyDay(now); }
}

const listeners = new Set<() => void>();
/** Avisa de que el progreso diario cambió (los recordatorios se recalculan: si el objetivo ya está cumplido, se cancelan). */
export const onDailyChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

const queues = new Map<string, Promise<unknown>>();
/** Suma tiempo/actividades a hoy (en serie por usuario, sin pisarse). */
export function recordStudy(userId: string, seconds: number, activities = 0, now: Date = new Date()): Promise<DailyRecord> {
  const run = async () => {
    const next = addStudy(await loadDaily(userId, now), now, seconds, activities);
    try { await AsyncStorage.setItem(key(userId), JSON.stringify(next)); } catch { /* no se guarda */ }
    listeners.forEach((f) => { try { f(); } catch { /* un oyente roto no impide el guardado */ } });
    return next;
  };
  const p = (queues.get(userId) ?? Promise.resolve()).then(run, run);
  queues.set(userId, p.catch(() => undefined));
  return p;
}

