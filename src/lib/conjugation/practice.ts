// «Practicar este verbo»: ejercicios generados SIEMPRE a partir del conjugador (nunca de una IA), y tarjetas de verbo
// para Cartes express. Todo es determinista con semilla, así que se puede probar.
import { seededShuffle } from '../cartes/select.ts';
import { conjugate, findVerb, formOf, PERSON_LABELS, TENSE_NAMES } from './engine.ts';
import type { TenseId, VerbDef } from './types.ts';

export const PRACTICE_TENSES: readonly TenseId[] = [
  'present', 'imparfait', 'passe_compose', 'futur_simple', 'conditionnel_present', 'subjonctif_present',
];

export const TENSE_CONCEPT: Record<TenseId, string> = {
  present: 'present.formation', imparfait: 'imparfait.formation', passe_compose: 'passe_compose.avoir',
  plus_que_parfait: 'plus_que_parfait', futur_simple: 'futur_simple.formation', futur_proche: 'futur_proche',
  futur_anterieur: 'futur_anterieur', conditionnel_present: 'conditionnel.formation', conditionnel_passe: 'conditionnel.passe',
  subjonctif_present: 'subjonctif.formation', subjonctif_passe: 'subjonctif.passe', imperatif: 'imperatif', passe_recent: 'passe_recent', passe_simple: 'passe_simple',
};

/** Formas válidas de una persona (masculino y femenino en los tiempos con concordancia; ambos auxiliares si procede). */
export function acceptedForms(v: VerbDef, tense: TenseId, person: number): string[] {
  const out = new Set<string>();
  const auxes = v.aux === 'both' ? (['etre', 'avoir'] as const) : ([undefined] as const);
  for (const aux of auxes) {
    for (const gender of ['m', 'f'] as const) {
      const f = formOf(v, tense, person, { gender, aux });
      if (f) out.add(f);
    }
  }
  return [...out];
}

export interface VerbCard {
  id: string;
  level: 'A2' | 'B1' | 'B2' | 'C1';
  category: 'grammaire';
  kind: 'phrase';
  /** Lo que se muestra: persona + tiempo + verbo. */
  es: string;
  fr: string;
  alternatives?: string[];
  concept: string;
  hint: 'conjugate';
}

const LEVEL_BY_TENSE: Record<TenseId, VerbCard['level']> = {
  present: 'A2', imparfait: 'A2', passe_compose: 'A2', futur_simple: 'A2', futur_proche: 'A2', passe_recent: 'A2', imperatif: 'A2',
  plus_que_parfait: 'B1', conditionnel_present: 'B1', subjonctif_present: 'B1',
  conditionnel_passe: 'B2', subjonctif_passe: 'B2', futur_anterieur: 'B2', passe_simple: 'C1',
};

const personIndexes = (v: VerbDef, tense: TenseId) => (v.impersonal ? [2] : tense === 'imperatif' ? [0, 1, 2] : [0, 1, 2, 3, 4, 5]);

/** Tarjeta id estable: vb:<infinitivo>:<tiempo>:<persona>. */
export const verbCardId = (inf: string, tense: TenseId, person: number) => `vb:${inf}:${tense}:${person}`;

export function verbCard(v: VerbDef, tense: TenseId, person: number): VerbCard | null {
  const forms = acceptedForms(v, tense, person);
  if (!forms.length) return null;
  const label = tense === 'imperatif' ? ['tu', 'nous', 'vous'][person] : PERSON_LABELS[person];
  return {
    id: verbCardId(v.inf, tense, person), level: LEVEL_BY_TENSE[tense], category: 'grammaire', kind: 'phrase',
    es: `${label} · ${TENSE_NAMES[tense]} · ${v.inf}`, fr: forms[0], alternatives: forms.slice(1), concept: TENSE_CONCEPT[tense], hint: 'conjugate',
  };
}

/** Tarjetas de un verbo: todos los tiempos pedidos y todas las personas (se barajan al elegir la sesión). */
export function verbCards(v: VerbDef, tenses: readonly TenseId[] = PRACTICE_TENSES): VerbCard[] {
  const out: VerbCard[] = [];
  for (const t of tenses) for (const i of personIndexes(v, t)) { const c = verbCard(v, t, i); if (c) out.push(c); }
  return out;
}

/** Reconstruye una tarjeta de verbo a partir de su id (para resultados y repaso). */
export function verbCardById(id: string): VerbCard | null {
  const m = /^vb:(.+):([a-z_]+):(\d)$/.exec(id);
  if (!m) return null;
  const v = findVerb(m[1]);
  return v ? verbCard(v, m[2] as TenseId, Number(m[3])) : null;
}

// ------------------------------------------------------------------------------------------ ejercicios de práctica
export type PracticeExercise =
  | { id: string; kind: 'type'; prompt: string; answers: string[]; explain: string; concept: string }
  | { id: string; kind: 'choice'; prompt: string; options: string[]; correct: number; explain: string; concept: string };

function distractors(v: VerbDef, tense: TenseId, person: number, correct: string, seed: number): string[] {
  const pool = new Set<string>();
  for (const i of personIndexes(v, tense)) { const f = formOf(v, tense, i); if (f && i !== person) pool.add(f); }
  for (const t of PRACTICE_TENSES) { if (t === tense) continue; const f = formOf(v, t, person); if (f) pool.add(f); }
  pool.delete(correct);
  return seededShuffle([...pool], seed).slice(0, 2);
}

export function practiceSet(v: VerbDef, seed: number, size = 8): PracticeExercise[] {
  const out: PracticeExercise[] = [];
  const tenses = PRACTICE_TENSES.filter((t) => personIndexes(v, t).length > 0);
  const slots: { tense: TenseId; person: number }[] = [];
  for (const t of tenses) for (const i of personIndexes(v, t)) slots.push({ tense: t, person: i });
  const picked = seededShuffle(slots, seed).slice(0, size);
  picked.forEach(({ tense, person }, k) => {
    const forms = acceptedForms(v, tense, person);
    if (!forms.length) return;
    const correct = forms[0];
    const id = `px:${v.inf}:${tense}:${person}:${k}`;
    const who = PERSON_LABELS[person];
    const concept = TENSE_CONCEPT[tense];
    const kind = k % 4;
    if (kind === 0 || kind === 3) {
      // completar la conjugación / transformar
      if (kind === 3 && tense !== 'present') {
        const pres = formOf(v, 'present', person);
        if (pres) {
          out.push({ id, kind: 'type', prompt: `Pasa al ${TENSE_NAMES[tense]}: «${pres}»`, answers: forms, concept,
            explain: `${v.inf} · ${TENSE_NAMES[tense]} · ${who}: ${correct}.` });
          return;
        }
      }
      out.push({ id, kind: 'type', prompt: `${who} · ${TENSE_NAMES[tense]} · ${v.inf}`, answers: forms, concept,
        explain: `${v.inf} · ${TENSE_NAMES[tense]} · ${who}: ${correct}.` });
    } else if (kind === 1) {
      // elegir la forma correcta entre distractores del mismo verbo
      const options = seededShuffle([correct, ...distractors(v, tense, person, correct, seed + k)], seed + 10 + k);
      out.push({ id, kind: 'choice', prompt: `${who} · ${TENSE_NAMES[tense]} · ${v.inf}`, options, correct: options.indexOf(correct), concept,
        explain: `La forma correcta es «${correct}».` });
    } else {
      // identificar el auxiliar (solo en tiempos compuestos y verbos con un único auxiliar)
      if (v.aux !== 'both' && !v.impersonal) {
        const aux = v.aux === 'etre' ? 'être' : 'avoir';
        const options = ['avoir', 'être'];
        out.push({ id: `${id}:aux`, kind: 'choice', prompt: `¿Qué auxiliar usa «${v.inf}» en el passé composé?`, options, correct: options.indexOf(aux),
          concept: aux === 'être' ? 'passe_compose.etre' : 'passe_compose.avoir',
          explain: v.pronominal ? 'Los verbos pronominales siempre usan «être».' : `«${v.inf}» se conjuga con «${aux}».` });
      } else {
        out.push({ id, kind: 'type', prompt: `${who} · ${TENSE_NAMES[tense]} · ${v.inf}`, answers: forms, concept, explain: `Forma correcta: ${correct}.` });
      }
    }
  });
  return out;
}

/** Mini-resumen de la tabla para una tarjeta de información. */
export const summaryRow = (v: VerbDef, tense: TenseId) => conjugate(v, tense).map((c) => c.text);
