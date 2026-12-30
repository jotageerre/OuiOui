// Tests de validación de respuestas de Grok (node --test)
/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clearlyFrench, looksEnglish, looksFrench, looksSpanish, validateDeck, validatePracticeBatch, validateSpeakingEvaluation, validateSuggestions,
  validateWritingEvaluation,
} from '../validation.ts';

const word = (french: string, extra: Record<string, unknown> = {}) => ({
  french, spanish: 'traducción', part_of_speech: 'noun', gender: 'f', ipa: '/la valiz/',
  example_fr: `J'ai oublié ${french} à l'hôtel.`, example_es: 'Me olvidé la maleta en el hotel.',
  meaning_en: 'translation', example_en: 'I left my suitcase at the hotel.', notes_en: null,
  notes: null, difficulty: 2, tags: ['viajes'], ...extra,
});

test('heurística de idioma', () => {
  assert.ok(looksFrench("Je voudrais voyager en France cet été."));
  assert.ok(looksSpanish('Me gustaría viajar a Francia este verano.'));
  assert.ok(!looksFrench('Me gustaría viajar a Francia.'));
  assert.ok(looksEnglish('I left my suitcase at the hotel.'));
  assert.ok(looksEnglish('Our stay lasted a week.'));
  assert.ok(!looksEnglish('Me olvidé la maleta en el hotel.'));
  assert.ok(!looksEnglish("J'ai oublié la valise à l'hôtel."));
});

test('validateDeck: tarjetas bilingües (una sola generación para ES y EN)', () => {
  const r = validateDeck({
    title_fr: 'Le voyage', canonical_topic_fr: 'le voyage', emoji: '✈️',
    words: [
      word('la valise'),
      word('la plage', { meaning_en: '' }),                                        // sin inglés → fuera
      word('la douane', { example_en: 'Pasamos la aduana rápidamente sin problemas.' }), // «inglés» en español → fuera
    ],
  }, { count: 0, level: 'B1' });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.value.cards.map((c) => c.french), ['la valise']);
    assert.equal(r.value.cards[0].meaning_en, 'translation');
    assert.equal(r.value.canonicalTopic, 'le voyage');
  }
});

test('validateDeck acepta un mazo correcto y recorta al tamaño pedido', () => {
  const r = validateDeck({ title_fr: 'Le voyage', emoji: '✈️', words: [word('la valise'), word('la plage'), word('la douane')] },
    { count: 2, level: 'B1' });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.cards.length, 2);
    assert.equal(r.value.title, 'Le voyage');
  }
});

test('validateDeck descarta duplicados (artículo, mayúsculas y acentos) y palabras ya conocidas', () => {
  const r = validateDeck({
    title_fr: 'Voyage', emoji: '✈️',
    words: [word('la valise'), word('La Valise'), word('l’hébergement'), word('la plage')],
  }, { count: 2, level: 'B1', knownLemmas: new Set(['hebergement']) });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.value.cards.map((c) => c.french), ['la valise', 'la plage']);
    assert.ok(r.warnings.some((w) => w.includes('duplicada')));
    assert.ok(r.warnings.some((w) => w.includes('ya la tiene')));
  }
});

test('validateDeck rechaza IPA inválida, sustantivos sin género, ejemplos no franceses y palabras básicas en B1', () => {
  const r = validateDeck({
    title_fr: 'Test', emoji: '🧪',
    words: [
      word('la valise', { ipa: 'valis' }),
      word('la plage', { gender: null }),
      word('la douane', { example_fr: 'Ayer pasamos la aduana muy rápido con los niños.' }),
      word('bonjour', { part_of_speech: 'interjection', gender: null }),
    ],
  }, { count: 1, level: 'B1' });
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors[0].startsWith('Solo 0 tarjetas'));
});

test('validateDeck falla si faltan tarjetas o la estructura no es válida', () => {
  assert.equal(validateDeck(null, { count: 1, level: 'A2' }).ok, false);
  assert.equal(validateDeck({ title_fr: 'X', words: 'nope' }, { count: 1, level: 'A2' }).ok, false);
  assert.equal(validateDeck({ title_fr: 'Voyage', emoji: '✈️', words: [word('la valise')] }, { count: 10, level: 'A2' }).ok, false);
});

const concepts = new Set(['pc_auxiliaire', 'pc_accord', 'orthographe', 'vocabulaire']);
const evaluation = (extra: Record<string, unknown> = {}) => ({
  overall_score: 78, task_completion: 85, grammar: 70, vocabulary: 80, coherence: 78, orthography: 76,
  level_feedback: 'Adecuado para A2.',
  strengths: ['Usas bien el passé composé con avoir.'],
  errors: [
    { original: 'je suis allé', correction: 'je suis allée', explanation_es: 'Concordancia con el sujeto femenino.', concept: 'pc_accord', error_type: 'agreement' },
    { original: "j'ai allé", correction: 'je suis allée', explanation_es: 'Aller usa être.', concept: 'inventado', error_type: 'auxiliary' },
    { original: 'igual', correction: 'igual', explanation_es: 'No es un error real.', concept: 'pc_accord', error_type: 'other' },
  ],
  corrected_text: 'Je suis allée au marché et j\'ai acheté des fleurs.',
  natural_version: 'Samedi, je suis allée au marché où j\'ai acheté des fleurs.',
  priority_tips: ['Revisa la concordancia con être.'],
  next_exercise: { concept: 'pc_accord', suggestion_es: 'Practica la concordancia con être.' },
  ...extra,
});

test('validateWritingEvaluation normaliza conceptos desconocidos y descarta falsos errores', () => {
  const r = validateWritingEvaluation(evaluation(), concepts);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.errors.length, 2);
    assert.equal(r.value.errors[1].concept, ''); // concepto inventado → sin concepto (no alimenta el dominio)
    assert.equal(r.value.next_exercise?.concept, 'pc_accord');
  }
});

test('validateWritingEvaluation rechaza puntuaciones fuera de rango o textos vacíos', () => {
  assert.equal(validateWritingEvaluation(evaluation({ grammar: 140 }), concepts).ok, false);
  assert.equal(validateWritingEvaluation(evaluation({ corrected_text: '' }), concepts).ok, false);
  assert.equal(validateWritingEvaluation(evaluation({ priority_tips: [] }), concepts).ok, false);
  assert.equal(validateWritingEvaluation(evaluation({ corrected_text: 'Esto está en español.' }), concepts).ok, false);
});

test('validateSpeakingEvaluation no tiene campos de pronunciación', () => {
  const r = validateSpeakingEvaluation({
    task_achieved: true, task_feedback_es: 'Respondes a la pregunta.', task_completion: 90, grammar: 80, vocabulary: 75,
    strengths: ['Buen uso del pasado.'], errors: [], improved_version: 'Hier, je suis allé au cinéma avec mes amis et nous avons vu une comédie.',
    tip_es: 'Añade detalles.', pronunciation_score: 92,
  }, concepts);
  assert.ok(r.ok);
  if (r.ok) assert.equal('pronunciation_score' in r.value, false);
  assert.equal(validateSpeakingEvaluation({ task_achieved: 'sí' }, concepts).ok, false);
});

test('validatePracticeBatch exige una única respuesta válida y huecos en las frases', () => {
  const good = {
    type: 'FILL_BLANK', prompt_es: 'Completa', prompt_en: 'Complete', sentence: 'Elle ___ partie.', source: null, instruction_es: null,
    options: ['est', 'a'], correct_index: 0, answer_text: null, accepted_answers: [], explanation_es: 'Partir usa être.',
    explanation_en: 'Partir takes être.', difficulty: 2,
  };
  const transform = {
    type: 'TRANSFORM_SENTENCE', prompt_es: 'Transforma', prompt_en: 'Transform', sentence: null, source: 'Je mange.',
    instruction_es: 'Pasa al passé composé', instruction_en: 'Put it into the passé composé',
    options: [], correct_index: null, answer_text: "J'ai mangé.", accepted_answers: ["J'ai mangé."], explanation_es: 'Avoir + participio.',
    explanation_en: 'Avoir + participle.', difficulty: 2,
  };
  const r = validatePracticeBatch({
    exercises: [
      good,
      { ...good, sentence: 'Ils ___ arrivés.', options: ['sont', 'ont'] },
      { ...good, sentence: 'Sin hueco.' },                     // sin ___
      { ...good, sentence: 'Tu ___ venu.', correct_index: 5 },  // índice inválido
      { ...good, sentence: 'Je ___ tombé.', options: ['suis', 'Suis'] }, // opciones repetidas
      transform,
      { ...transform, source: 'Tu finis.', answer_text: 'Tu as fini.' },
      { ...transform, source: 'Il boit.', answer_text: 'Il a bu.' },
    ],
  }, 4);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.length, 5);
    assert.deepEqual(r.value[0].answer, { index: 0 });
    assert.deepEqual(r.value[2].accepted, []); // la variante igual a la respuesta se elimina
    assert.deepEqual(r.value[0].i18n.en, { prompt: 'Complete', explanation: 'Partir takes être.' });
    assert.equal(r.value[2].i18n.en.instructions, 'Put it into the passé composé');
  }
  assert.equal(validatePracticeBatch({ exercises: [good] }, 4).ok, false);
  // Sin versión inglesa no se guarda (ES y EN nunca se mezclan)
  assert.equal(validatePracticeBatch({ exercises: [1, 2, 3, 4].map(() => ({ ...good, prompt_en: null })) }, 1).ok, false);
});

test('validatePracticeBatch: traducción con la frase en español y en inglés', () => {
  const tr = {
    type: 'TRANSLATION_ES_FR', prompt_es: 'Traduce al francés', prompt_en: 'Translate into French', sentence: null, source: null,
    source_es: 'Ayer fuimos al cine.', source_en: 'Yesterday we went to the cinema.', instruction_es: null, instruction_en: null,
    options: [], correct_index: null, answer_text: 'Hier, nous sommes allés au cinéma.', accepted_answers: [],
    explanation_es: 'Aller usa être.', explanation_en: 'Aller takes être.', difficulty: 2,
  };
  const r = validatePracticeBatch({ exercises: [tr, { ...tr, source_en: 'Ayer fuimos al cine con mis amigos.' }] }, 1);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.length, 1);
    assert.deepEqual(r.value[0].content, { source: 'Ayer fuimos al cine.' });
    assert.deepEqual(r.value[0].i18n.en.content, { source: 'Yesterday we went to the cinema.' });
  }
});

test('validateSuggestions elimina duplicados', () => {
  const r = validateSuggestions({
    suggestions: [
      { label_fr: "L'aéroport", label_es: 'El aeropuerto', label_en: 'The airport', emoji: '✈️' },
      { label_fr: "l'Aeroport", label_es: 'Aeropuerto', label_en: 'Airport', emoji: '✈️' },
      { label_fr: "L'hôtel", label_es: 'El hotel', label_en: 'The hotel', emoji: '🏨' },
      { label_fr: 'Le restaurant', label_es: 'El restaurante', label_en: 'The restaurant', emoji: '🍽️' },
      { label_fr: 'La gare', label_es: 'La estación', emoji: '🚉' }, // sin inglés → fuera
    ],
  });
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.value.length, 3);
});

test('traducción española con préstamos franceses: no se confunde con francés', () => {
  // Casos reales rechazados por error (baguette, croissant, «le» pronombre español)
  for (const es of ['La baguette que compré estaba bien crujiente.', 'A ella le gusta saborear su croissant lentamente.',
    'Compré dos baguettes y un pan integral.', 'Prefiero pagar con tarjeta bancaria en vez de efectivo.']) {
    assert.ok(!clearlyFrench(es), es);
  }
  assert.ok(clearlyFrench("Il a acheté deux baguettes ce matin."));
  assert.ok(clearlyFrench("Je n'aime pas les croissants au beurre."));
  // Las frases francesas siguen pareciendo francesas
  assert.ok(looksFrench('Elle savoure son croissant avec un café.'));
  assert.ok(looksFrench("Nous avons acheté une baguette bien croustillante."));
});
