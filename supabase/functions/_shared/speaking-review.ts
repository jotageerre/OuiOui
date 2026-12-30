// Parler con transcripción editable (lógica pura, sin Deno ni red: se prueba con node --test y dependencias falsas).
//   1. transcribeDraft: audio → STT → BORRADOR (texto). No evalúa, no llama al LLM y NO gasta usos de IA (el STT tiene sus
//      propios límites en el Gateway). Reenviar la misma grabación (request_id) devuelve el mismo borrador.
//   2. evaluateDraft: el texto DEFINITIVO que confirma el alumno → evaluador existente (1 uso, clave estable `draft:<id>`)
//      → intento guardado (transcript = texto evaluado, stt_transcript = lo que reconoció el STT) → borrador borrado.
//      Si la evaluación falla, el borrador sigue y se guarda la última versión del alumno (nunca se pierde el texto).
// El audio no se guarda: solo texto. La IA recibe únicamente texto: no se puntúa pronunciación ni fluidez acústica.
import { GatewayError } from './ai/errors.ts';

export const MAX_TEXT = 2000;

export class ReviewError extends Error {
  code: 'invalid_params' | 'not_found';
  constructor(code: 'invalid_params' | 'not_found', message?: string) {
    super(message ?? code);
    this.name = 'ReviewError';
    this.code = code;
  }
}

export interface PromptRow {
  id: number; slug: string; level: string; kind: string; node_id: number | null; prompt_fr: string; instruction_es: string;
  concept: string | null; i18n: Record<string, { instruction_es?: string }> | null;
}
export interface DraftRow {
  id: string; user_id: string; prompt_id: number; node_id: number | null; request_id: string;
  transcript: string; edited_text: string | null; duration_s: number | null;
}
export interface AttemptRow { id: string; transcript: string | null; duration_s: number | null; evaluation: unknown }

export interface ReviewStore {
  getPrompt(id: number): Promise<PromptRow | null>;
  findDraftByRequest(userId: string, rid: string): Promise<DraftRow | null>;
  findDraft(userId: string, id: string): Promise<DraftRow | null>;
  /** null si otra petición creó el mismo borrador a la vez */
  insertDraft(row: Omit<DraftRow, 'id' | 'edited_text'>): Promise<DraftRow | null>;
  saveEditedText(userId: string, id: string, text: string): Promise<void>;
  deleteDraft(userId: string, id: string): Promise<void>;
  purgeOldDrafts(userId: string): Promise<void>;
  findAttemptByRequest(userId: string, rid: string): Promise<AttemptRow | null>;
  /** null si el intento ya existía (doble envío) */
  insertAttempt(row: {
    user_id: string; prompt_id: number; node_id: number | null; request_id: string; transcript: string; stt_transcript: string;
    duration_s: number | null; evaluation: unknown; status: 'evaluated';
  }): Promise<{ id: string } | null>;
}

export interface ReviewAi {
  /** STT (feature speech_transcription: coste 0 usos). Lanza GatewayError. */
  transcribe(userId: string, rid: string, audio: Blob, filename: string): Promise<{ text: string; duration: number | null }>;
  /** Evaluador existente (1 uso, requestId estable). Lanza GatewayError. */
  evaluate(userId: string, prompt: PromptRow, text: string, rid: string): Promise<unknown>;
  /** XP, nodo, retos, aprendizaje, insignias… (igual que el flujo de una sola llamada) */
  finish(userId: string, prompt: PromptRow, attemptId: string, text: string, evaluation: unknown, nodeId: number | null): Promise<Record<string, unknown>>;
}

/** Texto del alumno: sin caracteres de control; se respeta tal cual lo escribió (puntuación incluida). */
export function cleanText(raw: unknown): string {
  // eslint-disable-next-line no-control-regex
  return typeof raw === 'string' ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() : '';
}

export const attemptRequestId = (draftId: string) => `draft:${draftId}`;

export async function transcribeDraft(store: ReviewStore, ai: ReviewAi, input: {
  userId: string; promptId: number; nodeId: number | null; rid: string; audio: Blob; filename: string;
}): Promise<Record<string, unknown>> {
  const prompt = await store.getPrompt(input.promptId);
  if (!prompt) throw new ReviewError('not_found');
  // Repetir / shadowing se comparan con la frase sin IA y no pasan por revisión
  if (prompt.kind === 'repeat') throw new ReviewError('invalid_params', 'Esta práctica no usa transcripción editable');

  const existing = await store.findDraftByRequest(input.userId, input.rid);
  if (existing) return draftReply(existing, true);

  await store.purgeOldDrafts(input.userId).catch(() => {});
  const { text, duration } = await ai.transcribe(input.userId, input.rid, input.audio, input.filename);
  const transcript = cleanText(text).slice(0, MAX_TEXT);
  if (!transcript) {
    return { empty: true, message: 'No se ha detectado voz. Acércate al micrófono e inténtalo otra vez.' };
  }
  const node = input.nodeId && input.nodeId === prompt.node_id ? input.nodeId : null;
  const row = await store.insertDraft({
    user_id: input.userId, prompt_id: prompt.id, node_id: node, request_id: input.rid, transcript, duration_s: duration,
  });
  if (row) return draftReply(row, false);
  const other = await store.findDraftByRequest(input.userId, input.rid);   // dos envíos simultáneos
  if (other) return draftReply(other, true);
  throw new ReviewError('invalid_params');
}

const draftReply = (d: DraftRow, duplicate: boolean) => ({
  draft_id: d.id, transcript: d.transcript, edited_text: d.edited_text, duration: d.duration_s, prompt_id: d.prompt_id, duplicate,
});

const attemptReply = (a: AttemptRow) => ({
  attempt_id: a.id, transcript: a.transcript, duration: a.duration_s, evaluation: a.evaluation, xp: 0, node: null, structures: null,
  challenge_xp: 0, new_achievements: [], duplicate: true,
});

export async function evaluateDraft(store: ReviewStore, ai: ReviewAi, input: {
  userId: string; draftId: string; text: unknown;
}): Promise<Record<string, unknown>> {
  const text = cleanText(input.text);
  if (!text || text.length > MAX_TEXT) throw new ReviewError('invalid_params', `Escribe entre 1 y ${MAX_TEXT} caracteres`);
  const rid = attemptRequestId(input.draftId);

  const done = await store.findAttemptByRequest(input.userId, rid);
  if (done) return attemptReply(done);               // ya evaluado: mismo resultado, sin IA y sin cobrar
  const draft = await store.findDraft(input.userId, input.draftId);
  if (!draft) throw new ReviewError('not_found');
  const prompt = await store.getPrompt(draft.prompt_id);
  if (!prompt) throw new ReviewError('not_found');

  let evaluation: unknown;
  try {
    evaluation = await ai.evaluate(input.userId, prompt, text, rid);
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      const again = await store.findAttemptByRequest(input.userId, rid);   // el doble toque ya terminó
      if (again) return attemptReply(again);
      throw new GatewayError('ai_in_progress', 3);
    }
    // El texto del alumno no se pierde: se guarda la última versión en el borrador y el uso se devuelve en el Gateway
    await store.saveEditedText(input.userId, draft.id, text).catch(() => {});
    throw e;
  }

  const saved = await store.insertAttempt({
    user_id: input.userId, prompt_id: prompt.id, node_id: draft.node_id, request_id: rid, transcript: text,
    stt_transcript: draft.transcript, duration_s: draft.duration_s, evaluation, status: 'evaluated',
  });
  if (!saved) {
    const other = await store.findAttemptByRequest(input.userId, rid);
    if (other) return attemptReply(other);
    await store.saveEditedText(input.userId, draft.id, text).catch(() => {});
    throw new GatewayError('ai_failed');
  }
  await store.deleteDraft(input.userId, draft.id).catch(() => {});
  const extra = await ai.finish(input.userId, prompt, saved.id, text, evaluation, draft.node_id);
  return {
    attempt_id: saved.id, transcript: text, original_transcript: draft.transcript, edited: text !== draft.transcript,
    duration: draft.duration_s, match: null, evaluation, pronunciation: null, duplicate: false, ...extra,
  };
}
