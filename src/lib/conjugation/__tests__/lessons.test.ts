// Coherencia entre las explicaciones gramaticales, el conjugador y los ejercicios.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lessonById, lessonForConcept, TENSE_LESSONS } from '../../../content/tenses.ts';
import { conjugate, findVerb, formOf, TENSES } from '../engine.ts';

test('hay una lección por cada tiempo prioritario del documento', () => {
  for (const id of ['present', 'imparfait', 'passe_compose', 'plus_que_parfait', 'futur_simple', 'futur_proche', 'conditionnel_present', 'conditionnel_passe', 'subjonctif_present', 'subjonctif_passe', 'imperatif', 'passe_recent', 'futur_anterieur']) {
    assert.ok(lessonById(id), `falta la lección ${id}`);
  }
  assert.equal(new Set(TENSE_LESSONS.map((l) => l.id)).size, TENSE_LESSONS.length);
  for (const l of TENSE_LESSONS) assert.ok((TENSES as readonly string[]).includes(l.id));
});

test('estructura obligatoria: todas las secciones están rellenas', () => {
  for (const l of TENSE_LESSONS) {
    const where = l.id;
    assert.ok(l.definition.length > 20, `${where} definición`);
    assert.ok(l.spanish.length > 5, `${where} equivalencia`);
    assert.ok(l.uses.length >= 1 && l.uses.every((u) => u.text && u.example.fr && u.example.es), `${where} usos`);
    assert.ok(l.formula.length > 5, `${where} fórmula`);
    assert.ok(l.root.length >= 1, `${where} raíz`);
    assert.ok(l.endings.length >= 1, `${where} terminaciones`);
    assert.ok(l.regular.length >= 1 && l.irregular.length >= 1, `${where} regulares/irregulares`);
    assert.ok(l.orthography.length >= 1, `${where} excepciones ortográficas`);
    assert.ok(l.examples.length >= 2, `${where} ejemplos`);
    assert.ok(l.negative.fr && l.negative.note, `${where} negativa`);
    assert.ok(l.interrogative.note, `${where} interrogativa`);
    assert.ok(l.mistakes.length >= 1 && l.mistakes.every((m) => m.wrong && m.right && m.why), `${where} errores frecuentes`);
    assert.ok(l.compare.length >= 1, `${where} comparación`);
    assert.ok(l.exercises.length >= 1, `${where} ejercicios`);
    assert.ok(l.verbs.length >= 1, `${where} acceso al conjugador`);
  }
});

test('todos los verbos citados existen en el conjugador (no se enlazan verbos no soportados)', () => {
  for (const l of TENSE_LESSONS) {
    for (const inf of [...l.verbs, ...l.regular, ...l.irregular]) assert.ok(findVerb(inf), `${l.id}: «${inf}» no está soportado`);
  }
});

test('los ejercicios son resolubles y tienen explicación y concepto', () => {
  const ids = new Set<string>();
  for (const l of TENSE_LESSONS) {
    for (const e of l.exercises) {
      assert.ok(!ids.has(e.id), `id repetido ${e.id}`);
      ids.add(e.id);
      assert.ok(e.explain.length > 10, e.id);
      assert.ok(e.concept.length > 3, e.id);
      if (e.kind === 'conj') {
        const verb = findVerb(e.verb);
        assert.ok(verb, e.id);
        const form = formOf(verb, e.tense, e.person, { gender: e.gender });
        assert.ok(form, `${e.id}: sin forma`);
      } else if (e.kind === 'choice') {
        assert.ok(e.options.length >= 2, e.id);
        assert.equal(new Set(e.options).size, e.options.length, `${e.id}: opciones repetidas`);
        assert.ok(e.correct >= 0 && e.correct < e.options.length, e.id);
      } else {
        assert.ok(e.answers.length >= 1 && e.answers.every((a) => a.trim()), e.id);
      }
    }
  }
});

test('coherencia explicación ↔ conjugador: los ejemplos de formación de la explicación coinciden con las tablas', () => {
  // Imparfait: FINIR → nous finissons → finiss- → je finissais
  assert.equal(formOf(findVerb('finir')!, 'imparfait', 0), 'je finissais');
  assert.ok(lessonById('imparfait')!.root.join(' ').includes('je finissais'));
  // Conditionnel: PARLER → je parlerais
  assert.equal(formOf(findVerb('parler')!, 'conditionnel_present', 0), 'je parlerais');
  assert.ok(lessonById('conditionnel_present')!.root.join(' ').includes('je parlerais'));
  // Raíces irregulares citadas en el texto del condicional
  const stems: Record<string, string> = { être: 'ser', avoir: 'aur', aller: 'ir', faire: 'fer', pouvoir: 'pourr', vouloir: 'voudr', devoir: 'devr', savoir: 'saur', venir: 'viendr', voir: 'verr', recevoir: 'recevr' };
  const text = lessonById('conditionnel_present')!.root.join(' ');
  for (const [inf, stem] of Object.entries(stems)) {
    assert.ok(text.includes(`${stem}-`), `el texto no cita ${stem}-`);
    assert.equal(findVerb(inf)!.fut, stem, `${inf}: el conjugador usa «${findVerb(inf)!.fut}»`);
  }
  // Subjuntivo: las formas citadas existen en la tabla
  assert.equal(formOf(findVerb('prendre')!, 'subjonctif_present', 0), 'que je prenne');
  assert.equal(formOf(findVerb('aller')!, 'subjonctif_present', 3), 'que nous allions');
  // Ejemplos de passé composé del documento
  assert.equal(formOf(findVerb('manger')!, 'passe_compose', 0), "j'ai mangé");
  // Los 6 ejemplos del plus-que-parfait del documento
  const pqp = conjugate(findVerb('arriver')!, 'plus_que_parfait', { gender: 'm' }).map((c) => c.text);
  assert.equal(pqp[5], 'ils étaient arrivés');
  assert.equal(formOf(findVerb('comprendre')!, 'plus_que_parfait', 3), 'nous avions compris');
});

test('«si» + conditionnel: la lección avisa de que NO va después de «si»', () => {
  const l = lessonById('conditionnel_present')!;
  assert.ok(l.mistakes.some((m) => /Si j'aurais/.test(m.wrong)));
  const hyp = l.diagrams.find((d) => d.type === 'hypothesis');
  assert.ok(hyp && hyp.type === 'hypothesis' && hyp.rows.length >= 3);
});

test('los conceptos de los ejercicios llevan a una explicación (acceso directo desde el feedback)', () => {
  assert.equal(lessonForConcept('conditionnel.si')?.id, 'conditionnel_present');
  assert.equal(lessonForConcept('conditionnel.passe')?.id, 'conditionnel_passe');
  assert.equal(lessonForConcept('imparfait.formation')?.id, 'imparfait');
  assert.equal(lessonForConcept('passe_compose.etre')?.id, 'passe_compose');
  assert.equal(lessonForConcept('subjonctif.present')?.id, 'subjonctif_present');
  assert.equal(lessonForConcept('vocab.travail'), undefined);
});

test('no se presenta que todos los verbos de movimiento usan «être»', () => {
  const l = lessonById('passe_compose')!;
  const all = JSON.stringify(l).toLowerCase();
  assert.ok(all.includes('no todos los verbos de movimiento'));
  assert.ok(!/(?<!no )todos los verbos de movimiento (usan|van|se conjugan) (con )?«?être/.test(all));
});
