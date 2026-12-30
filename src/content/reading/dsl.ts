// Notación compacta para las lecturas de «À la une». Cada lectura es un TEXTO ORIGINAL de OuiOui (no una noticia real).
// Las respuestas de todas las preguntas deben poder comprobarse leyendo solo el texto de la propia actividad.
import type { Level } from '../../lib/types.ts';
import type { ReadingActivity, ReadingQuestion } from '../alaune.ts';

/** ['m', pregunta fr, pregunta es, 'op0|op1|op2', índiceCorrecto, explicación] · ['t', frase fr, frase es, verdadero, explicación] · ['i', …como 'm' pero «idea principal»] */
export type Q =
  | readonly ['m' | 'i', string, string, string, number, string]
  | readonly ['t', string, string, boolean, string];

/** Convierte la notación compacta en preguntas; la opción correcta se escribe primero y aquí se reparte. */
export function buildQuestions(id: string, qs: readonly Q[]): ReadingQuestion[] {
  return qs.map((q, i) => {
    const qid = `q${i + 1}`;
    if (q[0] === 't') return { id: qid, kind: 'tf', statement_fr: q[1], statement_es: q[2], correct: q[3], explain: q[4] };
    // La opción correcta se escribe siempre primero y aquí se rota de forma determinista (por id y posición) para que
    // la respuesta no quede siempre en el mismo sitio.
    const opts = q[3].split('|');
    const n = opts.length;
    const shift = (Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) + i) % n;
    const options = opts.map((_, j) => opts[(j - shift + n) % n]);
    return { id: qid, kind: q[0] === 'i' ? 'main' : 'mcq', q_fr: q[1], q_es: q[2], options, correct: (q[4] + shift) % n, explain: q[5] };
  });
}

export function rd(
  id: string, level: Level, topic: string, title_fr: string, title_es: string, text_fr: string, vocab: string, qs: readonly Q[],
  summary_prompt_fr: string, opinion_id: string,
): ReadingActivity {
  const questions = buildQuestions(id, qs);
  return {
    id, level, topic, title_fr, title_es, text_fr,
    vocab: vocab.split(';').map((v) => { const [fr, es] = v.split('='); return { fr: fr.trim(), es: es.trim() }; }),
    questions, summary_prompt_fr, opinion_id,
  };
}
