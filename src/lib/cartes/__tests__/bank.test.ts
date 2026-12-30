// Integridad del banco de Cartes express: ids únicos, respuestas que se validan a sí mismas y sin duplicados.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARTES_BANK } from '../../../content/cartes-bank.ts';
import { canonical } from '../normalize.ts';
import { validateAnswer } from '../validate.ts';

test('ids únicos y estables', () => {
  const ids = CARTES_BANK.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z][a-z0-9]{1,3}-\d{3}$/);
});

test('cada tarjeta tiene español, francés y concepto, y no es un duplicado artificial', () => {
  const seen = new Set<string>();
  for (const c of CARTES_BANK) {
    assert.ok(c.es.trim().length >= 1, c.id);
    assert.ok(c.fr.trim().length > 1, c.id);
    assert.ok(c.concept.includes('.') || c.concept.length > 3, c.id);
    const key = canonical(c.es);
    assert.ok(!seen.has(key), `español duplicado: ${c.es}`);
    seen.add(key);
  }
});

test('la respuesta principal y todas las alternativas se aceptan, en escrito y en voz', () => {
  for (const c of CARTES_BANK) {
    const spec = { fr: c.fr, alternatives: c.alternatives, kind: c.kind };
    for (const a of [c.fr, ...(c.alternatives ?? [])]) {
      assert.equal(validateAnswer(a, spec, { source: 'text' }).accepted, true, `${c.id} texto: ${a}`);
      assert.equal(validateAnswer(a, spec, { source: 'voice', confidence: 0.9 }).accepted, true, `${c.id} voz: ${a}`);
    }
  }
});

test('las alternativas no repiten la principal ni se repiten entre sí', () => {
  for (const c of CARTES_BANK) {
    const all = [c.fr, ...(c.alternatives ?? [])].map(canonical);
    assert.equal(new Set(all).size, all.length, c.id);
  }
});

test('la respuesta de una tarjeta nunca valida otra tarjeta distinta', () => {
  for (const a of CARTES_BANK) {
    for (const b of CARTES_BANK) {
      if (a.id === b.id) continue;
      const bSpec = { fr: b.fr, alternatives: b.alternatives, kind: b.kind };
      assert.equal(validateAnswer(a.fr, bSpec, { source: 'text' }).accepted, false, `${a.id} → ${b.id}`);
    }
  }
});

test('cobertura mínima: los cuatro niveles y las categorías pedidas', () => {
  const levels = new Set(CARTES_BANK.map((c) => c.level));
  for (const l of ['A2', 'B1', 'B2', 'C1']) assert.ok(levels.has(l as 'A2'), l);
  const cats = new Set(CARTES_BANK.map((c) => c.category));
  for (const c of ['travail', 'medias', 'connecteurs']) assert.ok(cats.has(c as 'travail'), c);
});
