import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GUIDED_LISTENING, READING } from '../../content/alaune.ts';
import { activityById } from '../../content/expression.ts';
import { isCorrect, score } from '../alaune.ts';

test('integridad: ids únicos, texto, vocabulario, preguntas válidas con explicación', () => {
  assert.equal(new Set(READING.map((r) => r.id)).size, READING.length);
  for (const l of ['A2', 'B1', 'B2', 'C1']) assert.ok(READING.some((r) => r.level === l), `falta ${l}`);
  for (const r of READING) {
    assert.ok(r.text_fr.split(/\s+/).length >= 40, r.id);
    assert.ok(r.vocab.length >= 3, r.id);
    assert.ok(r.questions.length >= 3, r.id);
    assert.ok(r.questions.some((q) => q.kind === 'tf'), `${r.id}: verdadero/falso`);
    assert.ok(r.questions.some((q) => q.kind === 'main'), `${r.id}: idea principal`);
    assert.equal(new Set(r.questions.map((q) => q.id)).size, r.questions.length);
    for (const q of r.questions) {
      assert.ok(q.explain.length > 10, `${r.id}/${q.id}: sin explicación`);
      if (q.kind !== 'tf') {
        assert.ok(q.correct >= 0 && q.correct < q.options.length, `${r.id}/${q.id}`);
        assert.equal(new Set(q.options).size, q.options.length, `${r.id}/${q.id}: opciones repetidas`);
      }
    }
    assert.ok(activityById(r.opinion_id), `${r.id}: la pregunta de opinión ${r.opinion_id} no existe`);
    assert.ok(r.summary_prompt_fr.length > 5);
  }
});

test('honestidad editorial: ningún texto se presenta como noticia real y no hay fuentes inventadas', () => {
  for (const r of READING) assert.equal(r.realSource, undefined, `${r.id}: no puede declarar fuente real sin verificarla`);
  const all = JSON.stringify(READING);
  assert.ok(!/\b(selon|d'après)\s+(le monde|le figaro|libération|l'express|le parisien|afp|reuters)\b/i.test(all));
  assert.ok(!/https?:\/\//.test(all), 'sin enlaces dentro del contenido');
});

test('la escucha guiada es genérica: no pregunta nada sobre un audio concreto', () => {
  assert.ok(GUIDED_LISTENING.length >= 4);
  const text = GUIDED_LISTENING.map((s) => s.es).join(' ');
  assert.ok(!/\?/.test(text));
});

test('corrección determinista: verdadero/falso y opción múltiple', () => {
  const r = READING[0];
  const q1 = r.questions[0];
  const q2 = r.questions[1];
  assert.equal(isCorrect(q1, q1.kind === 'tf' ? q1.correct : q1.correct), true);
  assert.equal(isCorrect(q2, q2.kind === 'tf' ? !q2.correct : 99), false);
  assert.equal(isCorrect(q1, undefined), false);
  const all: Record<string, number | boolean> = {};
  for (const q of r.questions) all[q.id] = q.kind === 'tf' ? q.correct : q.correct;
  assert.deepEqual(score(r.questions, all), { correct: r.questions.length, total: r.questions.length, percent: 100 });
  assert.equal(score(r.questions, {}).percent, 0);
});

test('la lección sobre «si + imparfait» del texto B1 es coherente con la gramática enseñada', () => {
  const b1 = READING.find((r) => r.id === 'rd-b1-quatrejours')!;
  assert.match(b1.text_fr, /Si l’entreprise avait moins de clients, le problème serait/);
});
