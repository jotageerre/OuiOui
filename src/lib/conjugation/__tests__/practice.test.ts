import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAnswer } from '../../cartes/validate.ts';
import { findVerb } from '../engine.ts';
import { acceptedForms, practiceSet, verbCard, verbCardById, verbCards } from '../practice.ts';
import { VERBS } from '../verbs.ts';

test('formas aceptadas: masculino y femenino con «être»; ambos auxiliares en verbos con dos', () => {
  const aller = findVerb('aller')!;
  assert.deepEqual(acceptedForms(aller, 'passe_compose', 0), ['je suis allé', 'je suis allée']);
  const sortir = findVerb('sortir')!;
  assert.ok(acceptedForms(sortir, 'passe_compose', 0).includes("j'ai sorti"));
  assert.ok(acceptedForms(sortir, 'passe_compose', 0).includes('je suis sortie'));
  assert.deepEqual(acceptedForms(findVerb('parler')!, 'present', 3), ['nous parlons']);
});

test('tarjetas de verbo: id estable, reconstruible y que se valida a sí misma', () => {
  const v = findVerb('prendre')!;
  const c = verbCard(v, 'imparfait', 3)!;
  assert.equal(c.id, 'vb:prendre:imparfait:3');
  assert.equal(c.fr, 'nous prenions');
  assert.equal(verbCardById(c.id)?.fr, 'nous prenions');
  assert.equal(verbCardById('vb:blabla:present:0'), null);
  assert.equal(validateAnswer('Nous prenions.', { fr: c.fr, alternatives: c.alternatives, kind: c.kind }, { source: 'text' }).accepted, true);
  assert.equal(validateAnswer('nous prenons', { fr: c.fr, kind: c.kind }, { source: 'text' }).accepted, false);
});

test('todos los verbos generan tarjetas válidas que se aceptan a sí mismas (texto y voz)', () => {
  for (const v of VERBS) {
    const cards = verbCards(v);
    assert.ok(cards.length >= 6, v.inf);
    assert.equal(new Set(cards.map((c) => c.id)).size, cards.length, v.inf);
    for (const c of cards) {
      for (const a of [c.fr, ...(c.alternatives ?? [])]) {
        assert.ok(validateAnswer(a, { fr: c.fr, alternatives: c.alternatives }, { source: 'text' }).accepted, `${c.id}: ${a}`);
      }
    }
  }
});

test('verbos impersonales: solo «il»', () => {
  const cards = verbCards(findVerb('falloir')!);
  assert.ok(cards.every((c) => c.id.endsWith(':2')));
});

test('práctica: determinista con semilla, con respuesta correcta siempre presente', () => {
  for (const v of VERBS) {
    const a = practiceSet(v, 7);
    const b = practiceSet(v, 7);
    assert.deepEqual(a.map((e) => e.id), b.map((e) => e.id));
    assert.ok(a.length >= 5, `${v.inf}: ${a.length}`);
    for (const e of a) {
      assert.ok(e.explain.length > 3);
      if (e.kind === 'choice') {
        assert.ok(e.correct >= 0 && e.correct < e.options.length, `${v.inf} ${e.id}`);
        assert.equal(new Set(e.options).size, e.options.length, `${v.inf} ${e.id}: opciones repetidas`);
      } else {
        assert.ok(e.answers.length >= 1);
      }
    }
  }
});

test('práctica: la opción marcada como correcta es la forma del conjugador', () => {
  const v = findVerb('finir')!;
  for (const e of practiceSet(v, 3, 12)) {
    if (e.kind === 'choice' && e.options.length === 3) {
      const chosen = e.options[e.correct];
      assert.ok(/finis|finiss|finir|fini/.test(chosen), chosen);
    }
  }
});
