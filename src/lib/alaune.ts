// À la une: corrección de las preguntas de comprensión (determinista) y progreso local por usuario.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReadingQuestion } from '../content/alaune';

export type Answer = number | boolean | undefined;

export function isCorrect(q: ReadingQuestion, answer: Answer): boolean {
  if (answer === undefined) return false;
  return q.kind === 'tf' ? answer === q.correct : answer === q.correct;
}

export function score(questions: readonly ReadingQuestion[], answers: Record<string, Answer>) {
  const correct = questions.filter((q) => isCorrect(q, answers[q.id])).length;
  return { correct, total: questions.length, percent: questions.length ? Math.round((correct / questions.length) * 100) : 0 };
}

const key = (userId: string) => `ouioui:alaune:v1:${userId}`;
export interface ReadingProgress { [activityId: string]: { best: number; attempts: number; lastAt: number } }

export async function loadReading(userId: string): Promise<ReadingProgress> {
  try { const raw = await AsyncStorage.getItem(key(userId)); const v = raw ? (JSON.parse(raw) as unknown) : {}; return v && typeof v === 'object' ? (v as ReadingProgress) : {}; } catch { return {}; }
}

/** Guarda el mejor porcentaje; repetir no «infla» nada (el mejor resultado es lo único que cuenta). */
export async function saveReading(userId: string, activityId: string, percent: number, now: number): Promise<ReadingProgress> {
  const cur = await loadReading(userId);
  const prev = cur[activityId];
  const next = { ...cur, [activityId]: { best: Math.max(prev?.best ?? 0, percent), attempts: (prev?.attempts ?? 0) + 1, lastAt: now } };
  try { await AsyncStorage.setItem(key(userId), JSON.stringify(next)); } catch { /* no se guarda */ }
  return next;
}
