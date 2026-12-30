// Calidad de las 40 lecturas y las 40 escuchas: recuentos, ids, respuestas válidas y, sobre todo, que cada cita «…» de las
// explicaciones aparezca de verdad en el texto/guion (así las respuestas son comprobables contra el propio contenido).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { READING } from '../../content/alaune.ts';
import { LISTENING } from '../../content/listening.ts';

const LEVELS = ['A2', 'B1', 'B2', 'C1'] as const;
const norm = (s: string) => s.toLowerCase().replace(/[’‘´`]/g, "'").replace(/[«»"“”]/g, '').replace(/\s+/g, ' ').replace(/[.?!…,;:]+/g, ' ').replace(/\s+/g, ' ').trim();

const items = [
  ...READING.map((r) => ({ id: r.id, level: r.level, text: r.text_fr, questions: r.questions, vocab: r.vocab })),
  ...LISTENING.map((l) => ({ id: l.id, level: l.level, text: l.script_fr, questions: l.questions, vocab: l.vocab })),
];

test('hay 10 lecturas y 10 escuchas por nivel (40 + 40), con ids únicos', () => {
  for (const lv of LEVELS) {
    assert.equal(READING.filter((r) => r.level === lv).length, 10, `lecturas ${lv}`);
    assert.equal(LISTENING.filter((l) => l.level === lv).length, 10, `escuchas ${lv}`);
  }
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  assert.equal(new Set(items.map((i) => norm(i.text))).size, items.length, 'textos duplicados');
});

test('todas las preguntas son válidas: índice correcto en rango, opciones únicas, verdadero/falso y explicación', () => {
  for (const it of items) {
    assert.ok(it.questions.length >= 3, it.id);
    assert.ok(it.questions.some((q) => q.kind === 'tf'), `${it.id}: sin verdadero/falso`);
    assert.ok(it.questions.some((q) => q.kind === 'main'), `${it.id}: sin idea principal`);
    assert.ok(it.vocab.length >= 3, it.id);
    for (const q of it.questions) {
      assert.ok(q.explain.length > 8, `${it.id}/${q.id}`);
      if (q.kind !== 'tf') {
        assert.ok(q.options.length >= 3, `${it.id}/${q.id}`);
        assert.ok(q.correct >= 0 && q.correct < q.options.length, `${it.id}/${q.id}`);
        assert.equal(new Set(q.options).size, q.options.length, `${it.id}/${q.id}: opciones repetidas`);
      }
    }
  }
});

test('la respuesta correcta no está siempre en la misma posición y hay verdaderos y falsos', () => {
  const pos = new Set<number>();
  let t = 0, f = 0;
  for (const it of items) for (const q of it.questions) { if (q.kind !== 'tf') pos.add(q.correct); else if (q.correct) t++; else f++; }
  assert.ok(pos.size >= 3, `posiciones usadas: ${[...pos]}`);
  assert.ok(t >= 20 && f >= 20, `verdaderos ${t}, falsos ${f}`);
});

test('cada cita «…» de una explicación aparece literalmente en el texto o guion', () => {
  const bad: string[] = [];
  for (const it of items) {
    const text = norm(it.text);
    for (const q of it.questions) {
      for (const m of q.explain.matchAll(/«([^»]+)»/g)) {
        for (const part of m[1].split('…')) {
          const quote = norm(part).replace(/^(il|elle) /, '');
          if (quote.length >= 6 && !text.includes(norm(part)) && !text.includes(quote)) bad.push(`${it.id}/${q.id}: «${part}»`);
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('honestidad: sin enlaces, sin medios reales citados y sin fuente periodística en el contenido', () => {
  const all = JSON.stringify(items);
  assert.ok(!/https?:\/\//.test(all));
  assert.ok(!/\b(selon|d'après)\s+(le monde|le figaro|libération|l'express|le parisien|afp|reuters|rfi|france inter)\b/i.test(all.replace(/’/g, "'")));
  for (const l of LISTENING) assert.ok(l.script_fr.split(/\s+/).length >= 25, `${l.id}: guion demasiado corto`);
});
