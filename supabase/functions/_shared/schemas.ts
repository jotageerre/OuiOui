// JSON Schemas para los structured outputs de Grok. Solo usan construcciones
// que la documentación de xAI garantiza (tipos, enum, anyOf con null,
// minItems/maxItems ≤ 256, minLength/maxLength ≤ 2048, minimum/maximum).
// additionalProperties es false por defecto en xAI.
import { ERROR_TYPES, PARTS_OF_SPEECH, PRACTICE_TYPES } from './validation.ts';

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] });
const score = { type: 'integer', minimum: 0, maximum: 100 };

export function deckSchema(count: number) {
  return {
    type: 'object',
    properties: {
      title_fr: { type: 'string', minLength: 2, maxLength: 60, description: 'Título corto del mazo en francés' },
      canonical_topic_fr: { type: 'string', minLength: 2, maxLength: 60, description: 'Tema genérico en francés con artículo' },
      emoji: { type: 'string', minLength: 1, maxLength: 8 },
      words: {
        type: 'array',
        minItems: count,
        maxItems: Math.min(count + 6, 64),
        items: {
          type: 'object',
          properties: {
            french: { type: 'string', minLength: 1, maxLength: 80, description: 'Lema; sustantivos con artículo definido (le, la, l\', les)' },
            spanish: { type: 'string', minLength: 1, maxLength: 120, description: 'Significado en español' },
            meaning_en: { type: 'string', minLength: 1, maxLength: 120, description: 'Significado en inglés' },
            part_of_speech: { type: 'string', enum: [...PARTS_OF_SPEECH] },
            gender: nullable({ type: 'string', enum: ['m', 'f', 'mf'] }),
            ipa: { type: 'string', minLength: 3, maxLength: 80, description: 'IPA real entre barras de la forma completa, p. ej. /la valiz/' },
            example_fr: { type: 'string', minLength: 3, maxLength: 220 },
            example_es: { type: 'string', minLength: 3, maxLength: 220, description: 'Traducción del ejemplo al español' },
            example_en: { type: 'string', minLength: 3, maxLength: 220, description: 'Traducción del ejemplo al inglés' },
            notes: nullable({ type: 'string', maxLength: 300 }),
            notes_en: nullable({ type: 'string', maxLength: 300 }),
            difficulty: { type: 'integer', minimum: 1, maximum: 5 },
            tags: { type: 'array', maxItems: 5, items: { type: 'string', maxLength: 30 } },
          },
          required: ['french', 'spanish', 'meaning_en', 'part_of_speech', 'gender', 'ipa', 'example_fr', 'example_es', 'example_en',
            'notes', 'notes_en', 'difficulty', 'tags'],
        },
      },
    },
    required: ['title_fr', 'canonical_topic_fr', 'emoji', 'words'],
  };
}

const errorItem = (concepts: string[]) => ({
  type: 'object',
  properties: {
    original: { type: 'string', minLength: 1, maxLength: 300, description: 'Fragmento exacto con el error' },
    correction: { type: 'string', minLength: 1, maxLength: 300 },
    explanation_es: { type: 'string', minLength: 3, maxLength: 400 },
    // Sin enum: con listas largas algunos proveedores se salen y rechazan toda la respuesta.
    // La lista va en la descripción y validation.ts descarta los conceptos desconocidos.
    concept: { type: 'string', maxLength: 60, description: `Clave del concepto, una de: ${concepts.join(', ')}` },
    error_type: { type: 'string', enum: [...ERROR_TYPES] },
  },
  required: ['original', 'correction', 'explanation_es', 'concept', 'error_type'],
});

export function writingSchema(concepts: string[]) {
  return {
    type: 'object',
    properties: {
      overall_score: score,
      task_completion: score,
      grammar: score,
      vocabulary: score,
      coherence: score,
      orthography: score,
      level_feedback: { type: 'string', maxLength: 400 },
      strengths: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'string', maxLength: 300 } },
      errors: { type: 'array', maxItems: 15, items: errorItem(concepts) },
      corrected_text: { type: 'string', minLength: 1, maxLength: 2048 },
      natural_version: { type: 'string', minLength: 1, maxLength: 2048 },
      priority_tips: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', maxLength: 300 } },
      next_exercise: nullable({
        type: 'object',
        properties: { concept: { type: 'string', enum: concepts }, suggestion_es: { type: 'string', maxLength: 300 } },
        required: ['concept', 'suggestion_es'],
      }),
    },
    required: ['overall_score', 'task_completion', 'grammar', 'vocabulary', 'coherence', 'orthography', 'level_feedback',
      'strengths', 'errors', 'corrected_text', 'natural_version', 'priority_tips', 'next_exercise'],
  };
}

export function speakingSchema(concepts: string[]) {
  return {
    type: 'object',
    properties: {
      task_achieved: { type: 'boolean' },
      task_feedback_es: { type: 'string', minLength: 3, maxLength: 500 },
      task_completion: score,
      grammar: score,
      vocabulary: score,
      strengths: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 300 } },
      errors: { type: 'array', maxItems: 8, items: errorItem(concepts) },
      improved_version: { type: 'string', minLength: 2, maxLength: 1500 },
      tip_es: { type: 'string', minLength: 3, maxLength: 400 },
    },
    required: ['task_achieved', 'task_feedback_es', 'task_completion', 'grammar', 'vocabulary', 'strengths', 'errors',
      'improved_version', 'tip_es'],
  };
}

export const practiceSchema = {
  type: 'object',
  properties: {
    exercises: {
      type: 'array',
      minItems: 6,
      maxItems: 10,
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: [...PRACTICE_TYPES] },
          prompt_es: { type: 'string', minLength: 3, maxLength: 200 },
          prompt_en: { type: 'string', minLength: 3, maxLength: 200 },
          sentence: nullable({ type: 'string', maxLength: 300 }),
          source: nullable({ type: 'string', maxLength: 300, description: 'Frase en francés (TRANSFORM_SENTENCE)' }),
          source_es: nullable({ type: 'string', maxLength: 300, description: 'Frase en español (TRANSLATION_ES_FR)' }),
          source_en: nullable({ type: 'string', maxLength: 300, description: 'La misma frase en inglés (TRANSLATION_ES_FR)' }),
          instruction_es: nullable({ type: 'string', maxLength: 200 }),
          instruction_en: nullable({ type: 'string', maxLength: 200 }),
          options: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 200 } },
          correct_index: nullable({ type: 'integer', minimum: 0, maximum: 3 }),
          answer_text: nullable({ type: 'string', maxLength: 300 }),
          accepted_answers: { type: 'array', maxItems: 6, items: { type: 'string', maxLength: 300 } },
          explanation_es: { type: 'string', minLength: 5, maxLength: 500 },
          explanation_en: { type: 'string', minLength: 5, maxLength: 500 },
          difficulty: { type: 'integer', minimum: 1, maximum: 5 },
        },
        required: ['type', 'prompt_es', 'prompt_en', 'sentence', 'source', 'source_es', 'source_en', 'instruction_es',
          'instruction_en', 'options', 'correct_index', 'answer_text', 'accepted_answers', 'explanation_es', 'explanation_en',
          'difficulty'],
      },
    },
  },
  required: ['exercises'],
};

export const suggestionsSchema = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      minItems: 4,
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          label_fr: { type: 'string', minLength: 2, maxLength: 40 },
          label_es: { type: 'string', minLength: 2, maxLength: 40 },
          label_en: { type: 'string', minLength: 2, maxLength: 40 },
          emoji: { type: 'string', minLength: 1, maxLength: 8 },
        },
        required: ['label_fr', 'label_es', 'label_en', 'emoji'],
      },
    },
  },
  required: ['suggestions'],
};

// Respuesta del personaje en Conversation (y, si se pide, un «Petit conseil»)
export const conversationTurnSchema = {
  type: 'object',
  properties: {
    reply_fr: { type: 'string', minLength: 1, maxLength: 500, description: 'Respuesta del personaje, en francés, 1–3 frases' },
    help: { type: 'string', minLength: 3, maxLength: 200, description: 'Qué acaba de decir el personaje, en la lengua de apoyo' },
    tip: nullable({
      type: 'object',
      properties: {
        text_es: { type: 'string', minLength: 5, maxLength: 300, description: 'Consejo breve en la lengua de apoyo' },
        example_fr: { type: 'string', minLength: 2, maxLength: 200, description: 'Ejemplo en francés' },
      },
      required: ['text_es', 'example_fr'],
    }),
  },
  required: ['reply_fr', 'help', 'tip'],
};

export function conversationSummarySchema(concepts: string[]) {
  return {
    type: 'object',
    properties: {
      did_well: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'string', maxLength: 300 } },
      to_improve: { type: 'array', maxItems: 6, items: errorItem(concepts) },
      new_vocabulary: {
        type: 'array',
        maxItems: 6,
        items: {
          type: 'object',
          properties: {
            french: { type: 'string', maxLength: 80, description: 'Lema; sustantivos con artículo definido' },
            spanish: { type: 'string', maxLength: 120, description: 'Significado en español' },
            meaning_en: { type: 'string', maxLength: 120, description: 'Significado en inglés' },
            part_of_speech: { type: 'string', enum: [...PARTS_OF_SPEECH] },
            gender: nullable({ type: 'string', enum: ['m', 'f', 'mf'] }),
            ipa: { type: 'string', maxLength: 80, description: 'IPA real entre barras' },
            example_fr: { type: 'string', maxLength: 220 },
            example_es: { type: 'string', maxLength: 220 },
            example_en: { type: 'string', maxLength: 220 },
            notes: nullable({ type: 'string', maxLength: 300 }),
            notes_en: nullable({ type: 'string', maxLength: 300 }),
            difficulty: { type: 'integer', minimum: 1, maximum: 5 },
            tags: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 30 } },
          },
          required: ['french', 'spanish', 'meaning_en', 'part_of_speech', 'gender', 'ipa', 'example_fr', 'example_es', 'example_en',
            'notes', 'notes_en', 'difficulty', 'tags'],
        },
      },
      useful_expressions: {
        type: 'array',
        maxItems: 5,
        items: {
          type: 'object',
          properties: { fr: { type: 'string', maxLength: 200 }, es: { type: 'string', maxLength: 200 } },
          required: ['fr', 'es'],
        },
      },
      overall_es: { type: 'string', maxLength: 400 },
    },
    required: ['did_well', 'to_improve', 'new_vocabulary', 'useful_expressions', 'overall_es'],
  };
}
