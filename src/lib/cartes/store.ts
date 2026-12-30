// Persistencia local del progreso de Cartes express, por usuario (nunca se mezcla entre cuentas).
// Solo contiene ids de tarjetas y contadores: ningún audio ni transcripción.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyProgress, settleSession, type CartesProgress, type SettleInput } from './select';

const key = (userId: string) => `ouioui:cartes:v1:${userId}`;

function sanitize(raw: unknown): CartesProgress {
  const r = raw as Partial<CartesProgress> | null;
  if (!r || r.version !== 1 || typeof r.cards !== 'object' || !Array.isArray(r.sessions) || !Array.isArray(r.settled)) return emptyProgress();
  return r as CartesProgress;
}

export async function loadProgress(userId: string): Promise<CartesProgress> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    return raw ? sanitize(JSON.parse(raw)) : emptyProgress();
  } catch {
    return emptyProgress(); // almacenamiento ilegible: se empieza de cero, la app sigue
  }
}

// Escrituras en serie por usuario: dos guardados seguidos no se pisan.
const queues = new Map<string, Promise<unknown>>();

/** Contabiliza una sesión (idempotente por `sessionId`). Devuelve si realmente se contó. */
export function saveSession(userId: string, input: SettleInput): Promise<{ progress: CartesProgress; counted: boolean }> {
  const run = async () => {
    const current = await loadProgress(userId);
    const out = settleSession(current, input);
    if (out.counted) await AsyncStorage.setItem(key(userId), JSON.stringify(out.progress));
    return out;
  };
  const next = (queues.get(userId) ?? Promise.resolve()).then(run, run);
  queues.set(userId, next.catch(() => undefined));
  return next;
}

export async function clearProgress(userId: string): Promise<void> {
  try { await AsyncStorage.removeItem(key(userId)); } catch { /* nada que borrar */ }
}
