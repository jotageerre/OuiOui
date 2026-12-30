// Sincroniza con el servidor las actividades de práctica (XP y logros). El cliente NO envía XP: solo qué actividad terminó,
// con una referencia estable; el servidor decide el XP (valores fijos, topes diarios, idempotencia por referencia).
// Si el servidor no responde (sin conexión, o la migración aún no está aplicada) la actividad queda en una cola local y se
// reintenta; reintentar es seguro porque la referencia es idempotente.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export type PracticeKind = 'cartes_session' | 'verb_practice' | 'reading';
export interface PracticeDetail { passed?: number; score?: number; completed?: boolean }
export interface PracticeReward { xp: number; duplicate: boolean; newAchievements: unknown[] }
interface Pending { kind: PracticeKind; ref: string; detail: PracticeDetail; cards?: string[] }

const key = (userId: string) => `ouioui:pxp:v1:${userId}`;
const MAX_PENDING = 50;

async function load(userId: string): Promise<Pending[]> {
  try { const raw = await AsyncStorage.getItem(key(userId)); const v = raw ? (JSON.parse(raw) as unknown) : []; return Array.isArray(v) ? (v as Pending[]) : []; } catch { return []; }
}
async function save(userId: string, list: Pending[]) {
  try { if (list.length) await AsyncStorage.setItem(key(userId), JSON.stringify(list.slice(-MAX_PENDING))); else await AsyncStorage.removeItem(key(userId)); } catch { /* sin almacenamiento */ }
}

/** Referencia segura para el servidor (solo letras, números y : _ . -). */
export const safeRef = (s: string) => s.replace(/[^A-Za-z0-9:_.-]/g, '_').slice(0, 80);

async function send(p: Pending): Promise<PracticeReward | null> {
  const { data, error } = await supabase.rpc('record_practice_activity', { p_kind: p.kind, p_ref: safeRef(p.ref), p_detail: p.detail });
  if (error) return null;
  if (p.cards?.length) await supabase.rpc('record_practice_cards', { p_cards: p.cards.slice(0, 60) }).then(() => undefined, () => undefined);
  const d = data as { xp?: number; duplicate?: boolean; new_achievements?: unknown[] } | null;
  return { xp: Number(d?.xp) || 0, duplicate: d?.duplicate === true, newAchievements: Array.isArray(d?.new_achievements) ? d!.new_achievements : [] };
}

/** Registra una actividad terminada. Devuelve la recompensa real del servidor, o null si quedó pendiente de sincronizar. */
export async function recordActivity(userId: string, kind: PracticeKind, ref: string, detail: PracticeDetail, cards?: string[]): Promise<PracticeReward | null> {
  const item: Pending = { kind, ref: safeRef(ref), detail, ...(cards?.length ? { cards: cards.slice(0, 60) } : {}) };
  try {
    const reward = await send(item);
    if (reward) return reward;
  } catch { /* se encola */ }
  const cur = await load(userId);
  if (!cur.some((p) => p.kind === item.kind && p.ref === item.ref)) await save(userId, [...cur, item]);
  return null;
}

/** Reintenta la cola (al abrir la app o tras iniciar sesión). Devuelve el XP concedido en este reintento. */
export async function flushPending(userId: string): Promise<number> {
  const cur = await load(userId);
  if (!cur.length) return 0;
  const left: Pending[] = [];
  let xp = 0;
  for (const p of cur) {
    try { const r = await send(p); if (r) xp += r.xp; else left.push(p); } catch { left.push(p); }
  }
  await save(userId, left);
  return xp;
}
