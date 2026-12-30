// Notación compacta de las escuchas. Mismas preguntas que las lecturas (ver ../reading/dsl.ts).
import type { Level } from '../../lib/types.ts';
import { buildQuestions, type Q } from '../reading/dsl.ts';
import type { ListeningActivity } from '../listening.ts';

export function ls(
  id: string, level: Level, topic: string, format: ListeningActivity['format'], title_fr: string, title_es: string,
  script_fr: string, vocab: string, qs: readonly Q[],
): ListeningActivity {
  return {
    id, level, topic, format, title_fr, title_es, script_fr,
    vocab: vocab.split(';').map((v) => { const [fr, es] = v.split('='); return { fr: fr.trim(), es: es.trim() }; }),
    questions: buildQuestions(id, qs),
  };
}
