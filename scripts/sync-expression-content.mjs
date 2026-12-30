// Genera la copia que usa la Edge Function `evaluate-expression` a partir de src/content/expression.ts:
// la función necesita los hechos VERIFICADOS de cada actividad (descripción de la escena, elementos observables,
// preguntas, objetivos) y no debe fiarse de lo que envíe la app.
//   node scripts/sync-expression-content.mjs           escribe el fichero
//   node scripts/sync-expression-content.mjs --check   falla si está desactualizado (lo ejecuta `npm test`)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALL_ACTIVITIES } from '../src/content/expression.ts';

const OUT = fileURLToPath(new URL('../supabase/functions/_shared/expression-content.generated.ts', import.meta.url));

export function render() {
  const facts = Object.fromEntries(ALL_ACTIVITIES.map((a) => [a.id, {
    id: a.id, kind: a.kind, level: a.level, title_fr: a.title_fr, scene_description: a.scene_description, topic_fr: a.topic_fr,
    observable: a.observable.map((o) => ({ id: o.id, label_fr: o.label_fr })), questions_fr: a.questions.map((x) => x.fr),
    grammar_goals: a.grammar_goals, instructions_fr: a.instructions_fr, min_words: a.min_words, rec_words: a.rec_words, max_words: a.max_words,
  }]));
  return `// GENERADO por scripts/sync-expression-content.mjs desde src/content/expression.ts. NO editar a mano.\nimport type { ActivityFacts } from './expression.ts';\n\nexport const ACTIVITY_FACTS: Record<string, ActivityFacts> = ${JSON.stringify(facts, null, 2)};\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const next = render();
  if (process.argv.includes('--check')) {
    let current = '';
    try { current = readFileSync(OUT, 'utf8'); } catch { /* no existe */ }
    if (current.replace(/\r\n/g, '\n') !== next) { console.error('expression-content.generated.ts está desactualizado: ejecuta node scripts/sync-expression-content.mjs'); process.exit(1); }
    console.log('expression-content.generated.ts al día');
  } else {
    writeFileSync(OUT, next);
    console.log('escrito', OUT);
  }
}
