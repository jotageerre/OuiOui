// Cartes express: validación lingüística, motor de sesión y flujo de voz.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonical, canonicalFolded } from '../normalize.ts';
import { validateAnswer, bestOfHypotheses, type CardAnswerSpec } from '../validate.ts';
import { currentCardId, reduce, remaining, startSession, summarize, reinsertIndex, type SessionState } from '../engine.ts';
import { initialVoiceFlow, latencyMs, voiceStep, type VoiceFlowState } from '../voice-flow.ts';

const job: CardAnswerSpec = { fr: 'Je cherche du travail.', alternatives: ["Je cherche un emploi.", "Je suis à la recherche d'un emploi."] };
const journal: CardAnswerSpec = { fr: 'Le journal', kind: 'noun' };
const text = { source: 'text' as const };
const voice = { source: 'voice' as const };

test('normalización: mayúsculas, espacios, puntuación y apóstrofos tipográficos', () => {
  assert.equal(canonical("  Je   cherche DU travail !  "), 'je cherche du travail');
  assert.equal(canonical('J’aimerais voyager'), "j'aimerais voyager");
  assert.equal(canonical("j' aimerais"), "j'aimerais");
  assert.equal(canonical('Peut-être… oui ?'), 'peut-être oui');
  assert.equal(canonicalFolded('Élève à Noël'), 'eleve a noel');
});

test('respuesta correcta, con otra puntuación y con apóstrofo tipográfico', () => {
  assert.equal(validateAnswer('je cherche du travail', job, text).verdict, 'correct');
  assert.equal(validateAnswer('Je cherche du travail', job, text).accepted, true);
  const apos: CardAnswerSpec = { fr: "J'aimerais voyager en France." };
  assert.equal(validateAnswer('J’aimerais voyager en France', apos, text).verdict, 'correct');
});

test('traducción alternativa válida se acepta como variante', () => {
  const r = validateAnswer('Je cherche un emploi', job, text);
  assert.equal(r.verdict, 'variant');
  assert.equal(r.accepted, true);
  assert.equal(r.matched, 'Je cherche un emploi.');
});

test('cambiar tiempo, negación o significado NO se acepta', () => {
  assert.equal(validateAnswer('Je cherchais du travail', job, text).accepted, false);
  assert.equal(validateAnswer('Je ne cherche pas du travail', job, text).accepted, false);
  assert.equal(validateAnswer('Je trouve du travail', job, text).accepted, false);
  const cond: CardAnswerSpec = { fr: "Si j'avais plus de temps, j'apprendrais le français." };
  assert.equal(validateAnswer("Si j'aurais plus de temps, j'apprendrais le français", cond, text).accepted, false);
});

test('escrito: solo falta un acento → se acepta con aviso; en voz es un acierto limpio', () => {
  const spec: CardAnswerSpec = { fr: 'Une entrevue très intéressante' };
  const t = validateAnswer('Une entrevue tres interessante', spec, text);
  assert.equal(t.verdict, 'accent');
  assert.equal(t.accepted, true);
  assert.equal(t.note, 'accent');
  const v = validateAnswer('une entrevue tres interessante', spec, voice);
  assert.equal(v.verdict, 'correct');
  assert.equal(v.note, null);
});

test('sustantivo sin artículo: aviso pero válido; una frase sin artículo no', () => {
  assert.equal(validateAnswer('journal', journal, text).verdict, 'article');
  assert.equal(validateAnswer('Le journal', journal, text).verdict, 'correct');
  const phrase: CardAnswerSpec = { fr: 'Je lis le journal', kind: 'phrase' };
  assert.equal(validateAnswer('Je lis journal', phrase, text).accepted, false);
});

test('escrito: error de concordancia = near (no válido, no gasta intento)', () => {
  const spec: CardAnswerSpec = { fr: 'Les enfants jouent dans le parc' };
  const r = validateAnswer('Les enfants joue dans le parc', spec, text);
  assert.equal(r.verdict, 'near');
  assert.equal(r.accepted, false);
});

test('voz: homófonos (parle/parles) = incierto, no se acepta ni se falla', () => {
  const spec: CardAnswerSpec = { fr: 'Je parle français' };
  const r = validateAnswer('je parles français', spec, voice);
  assert.equal(r.verdict, 'uncertain');
  assert.equal(r.accepted, false);
  assert.equal(validateAnswer('je mange français', spec, voice).verdict, 'incorrect');
});

test('voz: confianza baja = incierto aunque coincida', () => {
  const r = validateAnswer('je cherche du travail', job, { source: 'voice', confidence: 0.1 });
  assert.equal(r.verdict, 'uncertain');
  assert.equal(validateAnswer('je cherche du travail', job, { source: 'voice', confidence: 0.9 }).verdict, 'correct');
  // sin confianza (iOS no siempre la da) no penaliza
  assert.equal(validateAnswer('je cherche du travail', job, { source: 'voice', confidence: null }).verdict, 'correct');
});

test('hipótesis alternativas del reconocedor: se elige la que valida', () => {
  const best = bestOfHypotheses([{ transcript: 'je cherche du travaille' }, { transcript: 'je cherche du travail' }], job);
  assert.equal(best?.result.accepted, true);
  assert.equal(best?.transcript, 'je cherche du travail');
  assert.equal(bestOfHypotheses([], job), null);
});

test('respuesta vacía es incorrecta', () => {
  assert.equal(validateAnswer('   ', job, text).verdict, 'incorrect');
});

// ---------------------------------------------------------------- motor de sesión
const ids = ['a', 'b', 'c'];
const ok = (s: SessionState, id = currentCardId(s)!) => reduce(s, { type: 'answer', cardId: id, turn: s.turn, verdict: 'correct' });
const ko = (s: SessionState, id = currentCardId(s)!) => reduce(s, { type: 'answer', cardId: id, turn: s.turn, verdict: 'incorrect' });

test('ejemplo del documento: 20 tarjetas, acierto → 19, fallo → sigue 19 y vuelve a la cola, último acierto → 0', () => {
  const all = Array.from({ length: 20 }, (_, i) => `c${i}`);
  let s = startSession(all, 0);
  s = ok(s);
  assert.equal(remaining(s), 19);
  const failed = currentCardId(s)!;
  s = ko(s);
  assert.equal(remaining(s), 19);
  assert.notEqual(currentCardId(s), failed, 'la fallada no repite inmediatamente');
  assert.ok(s.queue.includes(failed));
  while (s.status === 'active') s = ok(s);
  assert.equal(remaining(s), 0);
  assert.equal(s.status, 'completed');
});

test('una tarjeta fallada no repite de inmediato salvo que sea la única', () => {
  let s = startSession(['a', 'b'], 0);
  s = ko(s);
  assert.equal(currentCardId(s), 'b');
  s = ok(s); // b
  assert.equal(currentCardId(s), 'a', 'queda solo a: es la siguiente aunque haya fallado');
  s = ko(s);
  assert.equal(currentCardId(s), 'a');
  assert.equal(s.status, 'active');
});

test('no hay eliminaciones duplicadas: el mismo turno solo se resuelve una vez', () => {
  let s = startSession(ids, 0);
  const turn = s.turn;
  const first = reduce(s, { type: 'answer', cardId: 'a', turn, verdict: 'correct' });
  const dup = reduce(first, { type: 'answer', cardId: 'a', turn, verdict: 'correct' });
  assert.deepEqual(dup, first);
  assert.equal(remaining(dup), 2);
  // la respuesta de la tarjeta anterior no valida la siguiente
  const stale = reduce(first, { type: 'answer', cardId: 'b', turn, verdict: 'correct' });
  assert.equal(remaining(stale), 2);
  s = first;
  assert.equal(currentCardId(s), 'b');
});

test('near e incierto no cambian la sesión ni gastan intento', () => {
  const s = startSession(ids, 0);
  for (const verdict of ['near', 'uncertain'] as const) {
    const n = reduce(s, { type: 'answer', cardId: 'a', turn: s.turn, verdict });
    assert.deepEqual(n, s);
  }
});

test('pausa y reanudación: no se responde en pausa, no cuenta el tiempo y se conserva la cola', () => {
  let s = startSession(ids, 1000);
  s = reduce(s, { type: 'pause', now: 2000 });
  assert.equal(s.status, 'paused');
  assert.equal(currentCardId(s), null);
  const during = reduce(s, { type: 'answer', cardId: 'a', turn: s.turn, verdict: 'correct' });
  assert.equal(remaining(during), 3);
  s = reduce(s, { type: 'resume', now: 7000 });
  assert.equal(s.status, 'active');
  assert.equal(s.pausedMs, 5000);
  s = ok(s);
  s = ok(s);
  s = ok(s);
  s = { ...s, endedAt: 11000 };
  assert.equal(summarize(s).activeSeconds, 5, '10 s totales − 5 s en pausa');
});

test('una respuesta emitida ANTES de la pausa no se aplica tras reanudar (turno nuevo)', () => {
  let s = startSession(ids, 0);
  const oldTurn = s.turn;
  s = reduce(s, { type: 'pause', now: 10 });
  s = reduce(s, { type: 'resume', now: 20 });
  const late = reduce(s, { type: 'answer', cardId: 'a', turn: oldTurn, verdict: 'correct' });
  assert.equal(remaining(late), 3);
});

test('terminar antes guarda progreso parcial sin marcar la sesión como completada', () => {
  let s = startSession(ids, 0);
  s = ok(s);
  s = reduce(s, { type: 'end_early', now: 5000 });
  assert.equal(s.status, 'ended_early');
  const sum = summarize(s);
  assert.equal(sum.completed, false);
  assert.equal(sum.passed, 1);
  assert.equal(sum.total, 3);
  // una sesión terminada no admite más respuestas
  assert.equal(remaining(ok(s, 'b')), 2);
});

test('estadísticas finales: intentos, primer intento, precisión y palabras a repasar', () => {
  let s = startSession(['a', 'b'], 0);
  s = ko(s); // a falla
  s = ok(s); // b acierta a la primera
  s = ok(s); // a acierta al 2.º
  assert.equal(s.status, 'completed');
  const sum = summarize(s);
  assert.equal(sum.completed, true);
  assert.equal(sum.passed, 2);
  assert.equal(sum.attempts, 3);
  assert.equal(sum.firstTryCorrect, 1);
  assert.equal(sum.accuracy, 67);
  assert.deepEqual(sum.needsReview, ['a']);
});

test('sesión vacía o con ids duplicados', () => {
  assert.equal(startSession([], 0).status, 'completed');
  assert.equal(startSession(['a', 'a', 'b'], 0).total, 2);
});

test('reintroducción adaptativa: cuantos más fallos, más lejos (con tope)', () => {
  assert.equal(reinsertIndex(0, 1), 0);
  assert.equal(reinsertIndex(10, 1), 4);
  assert.equal(reinsertIndex(10, 3), 8);
  assert.equal(reinsertIndex(3, 5), 3);
});

// ---------------------------------------------------------------- flujo de voz
const spec: CardAnswerSpec = { fr: 'Je cherche du travail', alternatives: ['Je cherche un emploi'] };
const listen = (turn: number): VoiceFlowState => voiceStep(initialVoiceFlow(turn), { type: 'start', turn }, spec).state;
const res = (turn: number, transcript: string, isFinal: boolean, now = 100) =>
  ({ type: 'result' as const, turn, hypotheses: [{ transcript, confidence: 0.9 }], isFinal, now });

test('voz: un resultado final correcto se envía una sola vez y la fase pasa a correct', () => {
  const s0 = listen(1);
  assert.equal(s0.phase, 'listening');
  const o = voiceStep(s0, res(1, 'je cherche du travail', true), spec);
  assert.equal(o.state.phase, 'correct');
  assert.equal(o.submit?.result.verdict, 'correct');
  // un segundo evento final duplicado no vuelve a enviar
  const dup = voiceStep(o.state, res(1, 'je cherche du travail', true), spec);
  assert.equal(dup.submit, null);
});

test('voz: hipótesis provisional correcta solo se acepta cuando es estable', () => {
  let s = listen(1);
  let o = voiceStep(s, res(1, 'je cherche du travail', false), spec);
  assert.equal(o.submit, null);
  assert.equal(o.state.stableCount, 1);
  o = voiceStep(o.state, res(1, 'je cherche du travail', false), spec);
  assert.equal(o.submit?.result.accepted, true);
  assert.equal(o.state.phase, 'correct');
});

test('voz: una hipótesis provisional incorrecta nunca falla la tarjeta (se espera al final)', () => {
  const s = listen(1);
  const o = voiceStep(s, res(1, 'je cherche', false), spec);
  assert.equal(o.submit, null);
  assert.equal(o.state.phase, 'processing');
  const fin = voiceStep(o.state, res(1, 'je cherche', true), spec);
  assert.equal(fin.state.phase, 'incorrect');
  assert.equal(fin.submit?.result.verdict, 'incorrect');
});

test('voz: una transcripción de la tarjeta ANTERIOR no valida la siguiente', () => {
  const next = voiceStep(listen(1), { type: 'new_card', turn: 2 }, spec).state;
  assert.equal(next.turn, 2);
  assert.equal(next.transcript, '');
  const stale = voiceStep(next, res(1, 'je cherche du travail', true), spec);
  assert.equal(stale.submit, null);
  assert.equal(stale.state.phase, 'listening');
});

test('voz: homófono incierto no envía respuesta y permite repetir', () => {
  const o = voiceStep(listen(1), { ...res(1, 'je cherches du travail', true) }, { fr: 'Je cherche du travail' });
  assert.equal(o.state.phase, 'uncertain');
  assert.equal(o.submit, null);
  assert.equal(voiceStep(o.state, { type: 'start', turn: 1 }, spec).state.phase, 'listening');
});

test('voz: en pausa se descartan resultados; al reanudar se empieza limpio con turno nuevo', () => {
  let s = voiceStep(listen(1), { type: 'pause' }, spec).state;
  assert.equal(s.phase, 'paused');
  assert.equal(voiceStep(s, res(1, 'je cherche du travail', true), spec).submit, null);
  s = voiceStep(s, { type: 'resume', turn: 2 }, spec).state;
  assert.equal(s.phase, 'listening');
  assert.equal(s.turn, 2);
});

test('voz: error recuperable y error de otro turno ignorado', () => {
  const s = listen(3);
  assert.equal(voiceStep(s, { type: 'error', turn: 2, error: 'network' }, spec).state.phase, 'listening');
  const e = voiceStep(s, { type: 'error', turn: 3, error: 'no-speech' }, spec).state;
  assert.equal(e.phase, 'error');
  assert.equal(voiceStep(e, { type: 'start', turn: 3 }, spec).state.phase, 'listening');
});

test('voz: completar la sesión detiene todo y no admite más resultados', () => {
  const s = voiceStep(listen(1), { type: 'complete' }, spec).state;
  assert.equal(s.phase, 'completed');
  assert.equal(voiceStep(s, res(1, 'je cherche du travail', true), spec).submit, null);
  assert.equal(voiceStep(s, { type: 'start', turn: 1 }, spec).state.phase, 'completed');
});

test('latencia: diferencia entre primer resultado y validación', () => {
  assert.equal(latencyMs(1000, 1450), 450);
  assert.equal(latencyMs(null, 1450), null);
});
