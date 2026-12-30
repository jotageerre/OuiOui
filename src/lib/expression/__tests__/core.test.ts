import assert from 'node:assert/strict';
import { test } from 'node:test';
import { render } from '../../../../scripts/sync-expression-content.mjs';
import { ALL_ACTIVITIES, IMAGE_ACTIVITIES, LEVEL_TARGETS, OPINION_ACTIVITIES } from '../../../content/expression.ts';
import { appendDictation, availableActivities, canSubmit, effectiveWordCount, imageCountByLevel, isAvailable, parseResult, progressOf } from '../core.ts';
import { readFileSync } from 'node:fs';

const a2 = { min_words: 30, rec_words: 50, max_words: 140 };

test('contador: contracciones y apóstrofos (j\'ai = 1 palabra) y guiones', () => {
  assert.equal(effectiveWordCount("J'ai vu l'école c'est-à-dire aujourd'hui."), 5);
  assert.equal(effectiveWordCount('   '), 0);
  assert.equal(effectiveWordCount('Il y a   un parc !'), 5);
});

test('la repetición artificial no suma: palabra seguida, palabra de contenido repetida y frase idéntica', () => {
  assert.equal(effectiveWordCount('très très très très très beau'), 2, 'très repetido seguido solo cuenta una vez');
  const spam = 'maison '.repeat(30).trim();
  assert.equal(effectiveWordCount(spam), 1, 'la misma palabra seguida cuenta una vez');
  const alternating = Array.from({ length: 20 }, () => 'maison jardin').join(' ');
  assert.equal(effectiveWordCount(alternating), 8, 'una palabra de contenido solo cuenta hasta 4 veces');
  const sentence = 'Il y a un parc. ';
  assert.equal(effectiveWordCount(sentence.repeat(10)), 5, 'la frase repetida cuenta una sola vez');
  // las palabras funcionales (le, la, de…) no se limitan en un texto natural
  assert.ok(effectiveWordCount('Le chat de la voisine mange le poisson de la cuisine et la souris de la maison.') >= 16);
});

test('un texto natural y variado cuenta igual que el recuento normal', () => {
  const t = "Sur l'image, il y a une famille dans un parc. Les enfants jouent au ballon, les parents préparent le déjeuner et le chien court partout.";
  assert.equal(effectiveWordCount(t), 25);
});

test('barra de progreso e indicadores respecto al mínimo y al objetivo', () => {
  const p = progressOf('Il y a un parc avec des arbres et des fleurs belles.', a2);
  assert.ok(p.minRatio > 0 && p.minRatio < 1);
  assert.equal(p.reachedMin, false);
  const long = Array.from({ length: 60 }, (_, i) => `mot${i}`).join(' ');
  const full = progressOf(long, a2);
  assert.equal(full.reachedMin, true);
  assert.equal(full.reachedRec, true);
  assert.equal(full.minRatio, 1);
});

test('el envío está bloqueado por debajo del mínimo y por encima del máximo', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(' ');
  assert.equal(canSubmit(words(29), a2), false);
  assert.equal(canSubmit(words(30), a2), true);
  assert.equal(canSubmit(words(140), a2), true);
  assert.equal(canSubmit(words(141), a2), false);
  assert.equal(canSubmit('maison '.repeat(100), a2), false, 'repetir una palabra no desbloquea el envío');
  assert.equal(canSubmit('x'.repeat(2500), { min_words: 1, rec_words: 2, max_words: 9999 }), false, 'límite de caracteres');
});

test('requisitos por nivel configurables (valores orientativos del documento)', () => {
  assert.deepEqual([LEVEL_TARGETS.A2.min, LEVEL_TARGETS.A2.rec], [30, 50]);
  assert.deepEqual([LEVEL_TARGETS.B1.min, LEVEL_TARGETS.B1.rec], [60, 100]);
  assert.deepEqual([LEVEL_TARGETS.B2.min, LEVEL_TARGETS.B2.rec], [100, 150]);
  assert.deepEqual([LEVEL_TARGETS.C1.min, LEVEL_TARGETS.C1.rec], [150, 220]);
  for (const a of ALL_ACTIVITIES) assert.ok(a.min_words > 0 && a.min_words < a.rec_words && a.rec_words < a.max_words, a.id);
});

test('integridad del contenido: ids únicos, preguntas, vocabulario, objetivos y ejemplo', () => {
  const ids = ALL_ACTIVITIES.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of ALL_ACTIVITIES) {
    assert.match(a.id, /^[a-z0-9-]{3,60}$/);
    assert.ok(a.questions.length >= 2, a.id);
    assert.ok(a.vocab.length >= 3, a.id);
    assert.ok(a.grammar_goals.length >= 1, a.id);
    assert.ok(a.example_response.length > 30, a.id);
    assert.ok(a.instructions_fr && a.instructions_es, a.id);
  }
  for (const a of IMAGE_ACTIVITIES) {
    assert.ok(a.observable.length >= 3, a.id);
    assert.ok(a.questions.some((x) => x.type === 'visible'), `${a.id}: falta una pregunta sobre lo visible`);
  }
  assert.ok(IMAGE_ACTIVITIES.some((a) => a.level === 'B2' && a.questions.some((x) => x.type === 'hypothesis')), 'hay preguntas de hipótesis (distinguir visible de supuesto)');
});

test('honestidad del banco: solo cuentan imágenes reales, con fichero, licencia y procedencia', () => {
  const by = imageCountByLevel();
  assert.deepEqual(by, { A2: 20, B1: 18, B2: 18, C1: 16 });
  assert.equal(IMAGE_ACTIVITIES.filter(isAvailable).length, 72);
  assert.equal(availableActivities().length, OPINION_ACTIVITIES.length + 72);
  assert.ok(OPINION_ACTIVITIES.every(isAvailable));
  // una ficha con imagen declarada pero sin fichero en el registro tampoco cuenta
  const fake = { ...IMAGE_ACTIVITIES[0], image: { asset: 'no-existe', alt_es: 'alt', provenance: 'propia', license: 'CC0' }, scene_description: 'desc' };
  assert.equal(isAvailable(fake), false);
});

test('la copia generada para la Edge Function está al día con src/content/expression.ts', () => {
  const file = new URL('../../../../supabase/functions/_shared/expression-content.generated.ts', import.meta.url);
  assert.equal(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), render());
});

// ------------------------------------------------------------------------------------------ resultado del servidor
const serverResult = () => ({
  criteria: { adequacy: 20, grammar: 15, vocabulary: 12, coherence: 14, instructions: 8 }, total: 999,
  level_feedback: 'Bien.', strengths: ['Vocabulario claro'], errors: [{ original: 'joue', correction: 'jouent', explanation: 'Concordancia.', concept: 'accord', error_type: 'agreement', severity: 'error' }],
  corrected_text: 'Les enfants jouent.', improved_version: 'Les enfants jouent dans le parc.', alternative_vocabulary: [{ word: 'jouer', note: 'jugar' }], connectors: ['et'],
  missing_elements: ['un parc'], grammar_tips: ['Concordancia'], related_exercises: [{ concept: 'accord', suggestion: 'Practica' }], unrelated: false,
});

test('parseResult: recalcula el total y rechaza puntuaciones fuera de rango o resultados incompletos', () => {
  const r = parseResult(serverResult());
  assert.equal(r?.total, 69, 'el total 999 recibido se ignora');
  assert.equal(parseResult({ ...serverResult(), criteria: { ...serverResult().criteria, grammar: 40 } }), null);
  assert.equal(parseResult({ ...serverResult(), criteria: undefined }), null);
  assert.equal(parseResult({ ...serverResult(), corrected_text: undefined }), null);
  assert.equal(parseResult(null), null);
  assert.equal(parseResult('texto'), null);
  const messy = parseResult({ ...serverResult(), errors: [{ original: '', correction: 'x', explanation: 'y' }, 5, null], strengths: [1, 2, 'ok'] });
  assert.deepEqual(messy?.errors, []);
  assert.deepEqual(messy?.strengths, ['ok']);
});

test('dictado: se añade al texto sin duplicar espacios ni repetir el mismo final', () => {
  assert.equal(appendDictation('', ' bonjour  tout le monde '), 'bonjour tout le monde');
  assert.equal(appendDictation('Il y a un parc.', 'les enfants jouent'), 'Il y a un parc. les enfants jouent');
  assert.equal(appendDictation('Il y a un parc', 'un parc'), 'Il y a un parc', 'no repite lo ya dictado');
  assert.equal(appendDictation('Bonjour', '   '), 'Bonjour');
});
