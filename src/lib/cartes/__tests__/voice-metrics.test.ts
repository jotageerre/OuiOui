import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRecorder, stats, summarize, turnLatencies, type Mark } from '../voice-metrics.ts';

test('estadísticas: n, mínimo, máximo, media, mediana y P95', () => {
  const s = stats([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  assert.deepEqual(s, { n: 10, min: 100, max: 1000, mean: 550, median: 550, p95: 1000 });
  assert.deepEqual(stats([5]), { n: 1, min: 5, max: 5, mean: 5, median: 5, p95: 5 });
  assert.deepEqual(stats([]), { n: 0, min: null, max: null, mean: null, median: null, p95: null });
  assert.equal(stats([1, 2, 3, 4, 5, 6, 7, 8, 9, 100]).p95, 100);
  assert.equal(stats([3, NaN, 1, 2]).n, 3);
});

const M = (type: Mark['type'], turn: number, t: number): Mark => ({ type, turn, t });

test('separa latencia del proveedor y de OuiOui, y la reactivación', () => {
  const marks: Mark[] = [
    M('recognition_restart', 1, 0), M('listen_start', 1, 120),
    M('speech_start', 1, 1000), M('partial', 1, 1300), M('speech_end', 1, 1800), M('final', 1, 2100),
    M('validated', 1, 2112), M('card_removed', 1, 2113), M('next_card_shown', 2, 2140),
    M('recognition_restart', 2, 2141), M('listen_start', 2, 2400),
  ];
  const [t] = turnLatencies(marks);
  assert.equal(t.providerFirstPartialMs, 300);   // speech_start → parcial
  assert.equal(t.providerFinalMs, 300);          // speech_end → final
  assert.equal(t.ouiouiValidateMs, 12);          // final → validada
  assert.equal(t.ouiouiRemoveMs, 1);
  assert.equal(t.ouiouiRenderMs, 27);
  assert.equal(t.ouiouiTotalMs, 40);             // final → siguiente visible
  assert.equal(t.reactivationMs, 260);           // siguiente visible → nueva escucha activa
  assert.equal(t.endToEndMs, 340);               // fin de habla → siguiente visible
});

test('sin speechend del proveedor: no se inventa la latencia del proveedor; si se acepta por parcial estable, el disparador es el último parcial', () => {
  const marks: Mark[] = [M('listen_start', 1, 0), M('partial', 1, 500), M('partial', 1, 700), M('validated', 1, 705), M('card_removed', 1, 706), M('next_card_shown', 2, 730)];
  const [t] = turnLatencies(marks);
  assert.equal(t.providerFinalMs, null);
  assert.equal(t.endToEndMs, null);
  assert.equal(t.ouiouiValidateMs, 5);
  assert.equal(t.ouiouiTotalMs, 30);
  assert.equal(t.reactivationMs, null);
});

test('resumen sobre varias tarjetas y un turno ya no mezcla con el siguiente', () => {
  const marks: Mark[] = [];
  for (let i = 1; i <= 5; i++) {
    const b = i * 10000;
    marks.push(M('listen_start', i, b), M('speech_start', i, b + 500), M('speech_end', i, b + 1000 + i * 10), M('final', i, b + 1300 + i * 10), M('validated', i, b + 1310 + i * 10), M('card_removed', i, b + 1311 + i * 10), M('next_card_shown', i + 1, b + 1330 + i * 10));
  }
  const turns = turnLatencies(marks);
  assert.equal(turns.length, 5);
  const sm = summarize(turns);
  assert.equal(sm.providerFinalMs.n, 5);
  assert.equal(sm.providerFinalMs.median, 300);
  assert.equal(sm.ouiouiTotalMs.median, 30);
  assert.equal(sm.endToEndMs.median, 330);
});

test('desactivado (producción): no registra nada y el informe está vacío', () => {
  const r = createRecorder(false, () => 123);
  r.mark('final', 1); r.mark('validated', 1);
  assert.equal(r.marks().length, 0);
  assert.equal(r.report().samples, 0);
  const on = createRecorder(true, () => 5);
  on.mark('final', 1);
  assert.equal(on.marks().length, 1);
  on.reset();
  assert.equal(on.marks().length, 0);
});

test('privacidad: las marcas solo contienen tipo, turno y tiempo', () => {
  const r = createRecorder(true, () => 1);
  r.mark('final', 3);
  assert.deepEqual(Object.keys(r.marks()[0]).sort(), ['t', 'turn', 'type']);
});
