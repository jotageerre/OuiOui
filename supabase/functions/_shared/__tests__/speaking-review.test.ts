// Parler con transcripción editable con dependencias FALSAS (ni Groq, ni Anthropic, ni base de datos): el flujo
// grabar → transcribir → editar → confirmar → evaluar → guardar, las llamadas de IA que hace cada paso y los reintentos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GatewayError } from '../ai/errors.ts';
import {
  type AttemptRow, attemptRequestId, cleanText, type DraftRow, evaluateDraft, MAX_TEXT, type PromptRow, ReviewError,
  type ReviewAi, type ReviewStore, transcribeDraft,
} from '../speaking-review.ts';

const A = 'user-a';
const PROMPTS: Record<number, PromptRow> = {
  1: { id: 1, slug: 'p1', level: 'B1', kind: 'answer', node_id: 10, prompt_fr: 'Parle de ton week-end', instruction_es: 'x', concept: null, i18n: null },
  2: { id: 2, slug: 'p2', level: 'A2', kind: 'repeat', node_id: null, prompt_fr: 'Répète', instruction_es: 'x', concept: null, i18n: null },
};

function setup(opts: { stt?: string; evalFails?: GatewayError[] } = {}) {
  const drafts = new Map<string, DraftRow>();
  const attempts = new Map<string, AttemptRow & { stt_transcript: string; request_id: string; user_id: string }>();
  const calls = { stt: 0, evaluate: [] as { text: string; rid: string }[], finish: 0, purge: 0, savedText: [] as string[] };
  const fails = [...(opts.evalFails ?? [])];
  const store: ReviewStore = {
    getPrompt: async (id) => PROMPTS[id] ?? null,
    findDraftByRequest: async (u, rid) => [...drafts.values()].find((d) => d.user_id === u && d.request_id === rid) ?? null,
    findDraft: async (u, id) => { const d = drafts.get(id); return d && d.user_id === u ? d : null; },
    insertDraft: async (row) => {
      if ([...drafts.values()].some((d) => d.user_id === row.user_id && d.request_id === row.request_id)) return null;
      const d: DraftRow = { ...row, id: `00000000-0000-4000-8000-${String(drafts.size + 1).padStart(12, '0')}`, edited_text: null };
      drafts.set(d.id, d);
      return d;
    },
    saveEditedText: async (_u, id, text) => { calls.savedText.push(text); const d = drafts.get(id); if (d) d.edited_text = text; },
    deleteDraft: async (_u, id) => { drafts.delete(id); },
    purgeOldDrafts: async () => { calls.purge++; },
    findAttemptByRequest: async (u, rid) => [...attempts.values()].find((a) => a.user_id === u && a.request_id === rid) ?? null,
    insertAttempt: async (row) => {
      if ([...attempts.values()].some((a) => a.user_id === row.user_id && a.request_id === row.request_id)) return null;
      const id = `att-${attempts.size + 1}`;
      attempts.set(id, { id, transcript: row.transcript, duration_s: row.duration_s, evaluation: row.evaluation, stt_transcript: row.stt_transcript,
        request_id: row.request_id, user_id: row.user_id });
      return { id };
    },
  };
  const ai: ReviewAi = {
    transcribe: async () => { calls.stt++; return { text: opts.stt ?? 'je suis alé au marché', duration: 11.5 }; },
    evaluate: async (_u, _p, text, rid) => {
      calls.evaluate.push({ text, rid });
      const f = fails.shift();
      if (f) throw f;
      return { task_completion: 80, grammar: 70, vocabulary: 60, errors: [] };
    },
    finish: async () => { calls.finish++; return { xp: 2, node: null, structures: null, challenge_xp: 0, new_achievements: [] }; },
  };
  return { store, ai, drafts, attempts, calls };
}
const audio = new Blob(['x']);
const rec = (rid = 'rec-0001') => ({ userId: A, promptId: 1, nodeId: 10, rid, audio, filename: 'a.m4a' });

test('R1 · transcribir crea un borrador y NO llama al evaluador (ningún uso de IA), ni crea intento, XP o progreso', async () => {
  const s = setup();
  const out = await transcribeDraft(s.store, s.ai, rec());
  assert.equal(out.transcript, 'je suis alé au marché');
  assert.equal(s.calls.stt, 1);
  assert.equal(s.calls.evaluate.length, 0, 'sin evaluación');
  assert.equal(s.calls.finish, 0, 'sin XP ni nodo');
  assert.equal(s.attempts.size, 0, 'no hay intento hasta confirmar');
  assert.equal(s.drafts.size, 1);
  assert.equal([...s.drafts.values()][0].node_id, 10);
});

test('R2 · repetir/shadowing no entran en este flujo; sin voz no se crea borrador; misma grabación = mismo borrador y un solo STT', async () => {
  const s = setup();
  await assert.rejects(transcribeDraft(s.store, s.ai, { ...rec(), promptId: 2 }), (e: unknown) => e instanceof ReviewError && e.code === 'invalid_params');
  await assert.rejects(transcribeDraft(s.store, s.ai, { ...rec(), promptId: 99 }), (e: unknown) => e instanceof ReviewError && e.code === 'not_found');
  assert.equal(s.calls.stt, 0);
  const empty = setup({ stt: '   ' });
  assert.equal((await transcribeDraft(empty.store, empty.ai, rec())).empty, true);
  assert.equal(empty.drafts.size, 0);
  const a = await transcribeDraft(s.store, s.ai, rec());
  const b = await transcribeDraft(s.store, s.ai, rec());
  assert.equal(a.draft_id, b.draft_id);
  assert.equal(b.duplicate, true);
  assert.equal(s.calls.stt, 1, 'reenviar la grabación no vuelve a transcribir');
  assert.equal(s.drafts.size, 1);
});

test('R3 · confirmar: se evalúa el texto EDITADO, una sola vez; se guardan original y final y el borrador desaparece', async () => {
  const s = setup();
  const d = await transcribeDraft(s.store, s.ai, rec());
  const out = await evaluateDraft(s.store, s.ai, { userId: A, draftId: d.draft_id as string, text: '  Je suis allé au marché.  ' });
  assert.deepEqual(s.calls.evaluate.map((c) => c.text), ['Je suis allé au marché.']);
  assert.equal(s.calls.evaluate[0].rid, attemptRequestId(d.draft_id as string), 'identificador estable del intento');
  const att = [...s.attempts.values()][0];
  assert.equal(att.transcript, 'Je suis allé au marché.');
  assert.equal(att.stt_transcript, 'je suis alé au marché');
  assert.equal(out.edited, true);
  assert.equal(out.original_transcript, 'je suis alé au marché');
  assert.equal(s.drafts.size, 0);
  assert.equal(s.calls.finish, 1);
  assert.equal(out.pronunciation, null, 'sin nota de pronunciación');
});

test('R4 · sin editar: edited = false; repetir la confirmación NO vuelve a evaluar (mismo resultado, sin cobro)', async () => {
  const s = setup();
  const d = await transcribeDraft(s.store, s.ai, rec());
  const first = await evaluateDraft(s.store, s.ai, { userId: A, draftId: d.draft_id as string, text: 'je suis alé au marché' });
  assert.equal(first.edited, false);
  const again = await evaluateDraft(s.store, s.ai, { userId: A, draftId: d.draft_id as string, text: 'otro texto' });
  assert.equal(again.duplicate, true);
  assert.equal(again.attempt_id, first.attempt_id);
  assert.equal(s.calls.evaluate.length, 1, 'una sola evaluación');
  assert.equal(s.attempts.size, 1);
});

test('R5 · fallo técnico: el borrador y la última versión del alumno se conservan; el reintento usa el MISMO identificador', async () => {
  const s = setup({ evalFails: [new GatewayError('ai_provider_down')] });
  const d = await transcribeDraft(s.store, s.ai, rec());
  const id = d.draft_id as string;
  await assert.rejects(evaluateDraft(s.store, s.ai, { userId: A, draftId: id, text: 'Mi versión corregida' }),
    (e: unknown) => e instanceof GatewayError && e.code === 'ai_provider_down');
  assert.equal(s.attempts.size, 0, 'no se guarda un intento sin evaluación');
  assert.equal(s.drafts.get(id)!.edited_text, 'Mi versión corregida', 'el texto no se pierde');
  await evaluateDraft(s.store, s.ai, { userId: A, draftId: id, text: 'Mi versión corregida' });
  assert.equal(s.calls.evaluate.length, 2);
  assert.equal(s.calls.evaluate[0].rid, s.calls.evaluate[1].rid, 'misma clave → el Gateway cobra una sola vez');
  assert.equal(s.attempts.size, 1);
  assert.equal(s.drafts.size, 0);
});

test('R6 · sin usos de hoy: el error llega tal cual y el texto sigue guardado para mañana', async () => {
  const s = setup({ evalFails: [new GatewayError('ai_credits_exhausted', 3600)] });
  const d = await transcribeDraft(s.store, s.ai, rec());
  await assert.rejects(evaluateDraft(s.store, s.ai, { userId: A, draftId: d.draft_id as string, text: 'hola' }),
    (e: unknown) => e instanceof GatewayError && e.code === 'ai_credits_exhausted');
  assert.equal(s.drafts.size, 1);
  assert.equal(s.drafts.get(d.draft_id as string)!.edited_text, 'hola');
});

test('R7 · doble toque: si el primero terminó se devuelve su resultado; si sigue en curso, «en proceso»', async () => {
  const s = setup({ evalFails: [new GatewayError('ai_in_progress', 5)] });
  const d = await transcribeDraft(s.store, s.ai, rec());
  await assert.rejects(evaluateDraft(s.store, s.ai, { userId: A, draftId: d.draft_id as string, text: 'hola' }),
    (e: unknown) => e instanceof GatewayError && e.code === 'ai_in_progress');
  assert.equal(s.drafts.get(d.draft_id as string)!.edited_text, null, 'en curso: no se pisa el borrador');
  const s2 = setup({ evalFails: [new GatewayError('ai_duplicate')] });
  const d2 = await transcribeDraft(s2.store, s2.ai, rec());
  s2.attempts.set('att-x', { id: 'att-x', transcript: 'hola', duration_s: 1, evaluation: { task_completion: 1 }, stt_transcript: 'hola',
    request_id: attemptRequestId(d2.draft_id as string), user_id: A });
  const out = await evaluateDraft(s2.store, s2.ai, { userId: A, draftId: d2.draft_id as string, text: 'hola' });
  assert.equal(out.attempt_id, 'att-x');
});

test('R8 · texto vacío o demasiado largo: error de entrada y NINGUNA llamada de IA; los caracteres de control se eliminan', async () => {
  const s = setup();
  const d = await transcribeDraft(s.store, s.ai, rec());
  for (const text of ['', '   ', 'x'.repeat(MAX_TEXT + 1), null, 42]) {
    await assert.rejects(evaluateDraft(s.store, s.ai, { userId: A, draftId: d.draft_id as string, text }), (e: unknown) => e instanceof ReviewError);
  }
  assert.equal(s.calls.evaluate.length, 0);
  assert.equal(cleanText('hol\u0000a\u0007 ¿qué tal?'), 'hola ¿qué tal?');
  assert.equal(cleanText('Il a dit : « Bonjour ! » — d’accord…'), 'Il a dit : « Bonjour ! » — d’accord…');
});

test('R9 · aislamiento: el borrador de otra persona no se puede evaluar ni consultar', async () => {
  const s = setup();
  const d = await transcribeDraft(s.store, s.ai, rec());
  await assert.rejects(evaluateDraft(s.store, s.ai, { userId: 'user-b', draftId: d.draft_id as string, text: 'hola' }),
    (e: unknown) => e instanceof ReviewError && e.code === 'not_found');
  assert.equal(s.calls.evaluate.length, 0);
});

test('R10 · se limpian borradores antiguos al transcribir (sin tocar los datos del intento)', async () => {
  const s = setup();
  await transcribeDraft(s.store, s.ai, rec());
  assert.equal(s.calls.purge, 1);
});
