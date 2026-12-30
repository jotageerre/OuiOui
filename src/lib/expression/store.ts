// Borradores e historial de expresión libre (locales, por usuario; todas las claves terminan en «:<userId>» para poder
// borrarse al eliminar la cuenta). El historial guarda el texto y la evaluación SOLO en este dispositivo.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ExpressionResult } from './core';

export const MAX_HISTORY = 30;
const draftKey = (activityId: string, userId: string) => `ouioui:expr:draft:${activityId}:${userId}`;
const histKey = (userId: string) => `ouioui:expr:hist:${userId}`;

export interface Draft { text: string; helpsUsed: boolean; usedDictation: boolean; savedAt: number }

export async function loadDraft(activityId: string, userId: string): Promise<Draft | null> {
  try {
    const raw = await AsyncStorage.getItem(draftKey(activityId, userId));
    const d = raw ? (JSON.parse(raw) as Partial<Draft>) : null;
    return d && typeof d.text === 'string' ? { text: d.text.slice(0, 2400), helpsUsed: d.helpsUsed === true, usedDictation: d.usedDictation === true, savedAt: Number(d.savedAt) || 0 } : null;
  } catch { return null; }
}

export async function saveDraft(activityId: string, userId: string, draft: Draft): Promise<void> {
  try {
    if (!draft.text.trim()) await AsyncStorage.removeItem(draftKey(activityId, userId));
    else await AsyncStorage.setItem(draftKey(activityId, userId), JSON.stringify(draft));
  } catch { /* sin almacenamiento: el borrador no se guarda */ }
}

export async function clearDraft(activityId: string, userId: string): Promise<void> {
  try { await AsyncStorage.removeItem(draftKey(activityId, userId)); } catch { /* nada */ }
}

export interface Attempt {
  id: string;
  activityId: string;
  at: number;
  modality: 'text' | 'dictation' | 'mixed';
  helpsUsed: boolean;
  words: number;
  text: string;
  result: ExpressionResult;
}

export async function loadHistory(userId: string): Promise<Attempt[]> {
  try {
    const raw = await AsyncStorage.getItem(histKey(userId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as Attempt[]).filter((a) => a && typeof a.id === 'string' && a.result && typeof a.activityId === 'string') : [];
  } catch { return []; }
}

const queues = new Map<string, Promise<unknown>>();

/** Añade un intento (idempotente por id: reintentar el guardado no duplica) y recorta el historial. */
export function addAttempt(userId: string, attempt: Attempt): Promise<Attempt[]> {
  const run = async () => {
    const cur = await loadHistory(userId);
    if (cur.some((a) => a.id === attempt.id)) return cur;
    const next = [attempt, ...cur].slice(0, MAX_HISTORY);
    try { await AsyncStorage.setItem(histKey(userId), JSON.stringify(next)); } catch { /* no se guarda */ }
    return next;
  };
  const p = (queues.get(userId) ?? Promise.resolve()).then(run, run);
  queues.set(userId, p.catch(() => undefined));
  return p;
}

export async function clearHistory(userId: string): Promise<void> {
  try { await AsyncStorage.removeItem(histKey(userId)); } catch { /* nada */ }
}

/** UUID v4 para la idempotencia de la petición (doble toque = una sola evaluación). */
export function newAttemptId(rand: () => number = Math.random): string {
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(rand() * 4)]}${hex(3)}-${hex(12)}`;
}
