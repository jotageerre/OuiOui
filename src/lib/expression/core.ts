// Lógica pura de la expresión libre: recuento de palabras francés sin trampas, barra de progreso, disponibilidad de
// actividades y validación defensiva del resultado que llega del servidor. Sin React ni red.
import { IMAGE_INFO } from '../../content/expression-images-info.ts';
import { ALL_ACTIVITIES, type ExpressionActivity } from '../../content/expression.ts';
import { countWords } from '../words.ts';

// ------------------------------------------------------------------------------------------ recuento
const FUNCTION_WORDS = new Set([
  'le', 'la', 'les', 'l', 'un', 'une', 'des', 'de', 'du', 'd', 'et', 'ou', 'à', 'a', 'au', 'aux', 'en', 'est', 'sont', 'il', 'elle', 'ils', 'elles',
  'on', 'je', 'j', 'tu', 'nous', 'vous', 'que', 'qu', 'qui', 'ne', 'n', 'pas', 'se', 's', 'ce', 'c', 'dans', 'sur', 'pour', 'avec', 'sans', 'par', 'y',
  'ont', 'mais', 'donc', 'car', 'si', 'ça', 'cela', 'son', 'sa', 'ses', 'leur', 'leurs', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'plus', 'très',
]);

const tokens = (text: string) =>
  text.toLowerCase().replace(/[’‘´`]/g, "'").split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((w) => w.length > 0);

/**
 * Palabras que cuentan para el mínimo. La regla de «palabra» es la del DELF de OuiOui (j'ai = 1, c'est-à-dire = 1), pero
 * la repetición artificial no suma: una palabra de contenido repetida más de 4 veces, una palabra repetida seguida
 * y una frase idéntica repetida no cuentan de nuevo.
 */
export function effectiveWordCount(text: string): number {
  const sentences = text.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const seenSentences = new Set<string>();
  const counts = new Map<string, number>();
  let n = 0;
  for (const s of sentences) {
    const key = tokens(s).join(' ');
    if (!key || seenSentences.has(key)) continue; // frase repetida
    seenSentences.add(key);
    let prev = '';
    for (const w of tokens(s)) {
      if (w === prev) continue; // «très très très»
      prev = w;
      const c = (counts.get(w) ?? 0) + 1;
      counts.set(w, c);
      if (FUNCTION_WORDS.has(w) || c <= 4) n++;
    }
  }
  return n;
}

export { countWords };

export type Progress = {
  words: number;
  /** 0–1 respecto al mínimo. */
  minRatio: number;
  /** 0–1 respecto al objetivo recomendado. */
  recRatio: number;
  reachedMin: boolean;
  reachedRec: boolean;
  overMax: boolean;
};

export function progressOf(text: string, a: Pick<ExpressionActivity, 'min_words' | 'rec_words' | 'max_words'>): Progress {
  const words = effectiveWordCount(text);
  return {
    words,
    minRatio: Math.min(1, words / a.min_words),
    recRatio: Math.min(1, words / a.rec_words),
    reachedMin: words >= a.min_words,
    reachedRec: words >= a.rec_words,
    overMax: countWords(text) > a.max_words,
  };
}

/** El envío se habilita solo al alcanzar el mínimo y sin pasarse del máximo (coste de IA acotado). */
export const canSubmit = (text: string, a: Pick<ExpressionActivity, 'min_words' | 'rec_words' | 'max_words'>): boolean => {
  const p = progressOf(text, a);
  return p.reachedMin && !p.overMax && text.length <= 2400;
};

// ------------------------------------------------------------------------------------------ disponibilidad
/** Una actividad con imagen es «real» solo si su imagen existe en el registro y declara procedencia y licencia. */
export function isAvailable(a: ExpressionActivity): boolean {
  if (a.kind === 'opinion') return true;
  return !!a.image && !!a.image.provenance.trim() && !!a.image.license.trim() && !!a.image.alt_es.trim() && a.image.asset in IMAGE_INFO && !!a.scene_description;
}

export const availableActivities = (): ExpressionActivity[] => ALL_ACTIVITIES.filter(isAvailable);
export const imageCountByLevel = () => {
  const out: Record<string, number> = { A2: 0, B1: 0, B2: 0, C1: 0 };
  for (const a of ALL_ACTIVITIES) if (a.kind === 'image' && isAvailable(a)) out[a.level]++;
  return out;
};

// ------------------------------------------------------------------------------------------ resultado
export interface ExpressionResult {
  criteria: { adequacy: number; grammar: number; vocabulary: number; coherence: number; instructions: number };
  total: number;
  level_feedback: string;
  strengths: string[];
  errors: { original: string; correction: string; explanation: string; concept: string; error_type: string; severity: 'error' | 'style' }[];
  corrected_text: string;
  improved_version: string;
  alternative_vocabulary: { word: string; note: string }[];
  connectors: string[];
  missing_elements: string[];
  grammar_tips: string[];
  related_exercises: { concept: string; suggestion: string }[];
  unrelated: boolean;
}

export const CRITERIA_MAX = { adequacy: 25, grammar: 25, vocabulary: 20, coherence: 20, instructions: 10 } as const;

const isInt = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

/** Segunda barrera en el cliente: aunque el servidor ya valida, un resultado malformado nunca llega a la pantalla. */
export function parseResult(raw: unknown): ExpressionResult | null {
  const r = raw as Partial<ExpressionResult> | null;
  if (!r || typeof r !== 'object' || !r.criteria) return null;
  for (const [k, max] of Object.entries(CRITERIA_MAX)) if (!isInt((r.criteria as Record<string, unknown>)[k], max)) return null;
  const c = r.criteria;
  const total = c.adequacy + c.grammar + c.vocabulary + c.coherence + c.instructions;
  if (typeof r.corrected_text !== 'string' || typeof r.improved_version !== 'string') return null;
  const arr = <T,>(v: unknown, f: (x: unknown) => T | null, n: number): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null).slice(0, n) : []);
  const s = (v: unknown, max = 600) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null);
  return {
    criteria: { ...c }, total, // el total se recalcula siempre: nunca se confía en uno recibido
    level_feedback: s(r.level_feedback, 400) ?? '', strengths: arr(r.strengths, (x) => s(x), 5),
    errors: arr(r.errors, (x) => {
      const e = x as ExpressionResult['errors'][number];
      return e && s(e.original) && s(e.correction) && s(e.explanation) ? { original: e.original, correction: e.correction, explanation: e.explanation, concept: typeof e.concept === 'string' ? e.concept : '', error_type: typeof e.error_type === 'string' ? e.error_type : 'other', severity: e.severity === 'style' ? 'style' : 'error' } : null;
    }, 12),
    corrected_text: r.corrected_text.slice(0, 6000), improved_version: r.improved_version.slice(0, 6000),
    alternative_vocabulary: arr(r.alternative_vocabulary, (x) => { const v = x as { word?: unknown; note?: unknown }; return s(v?.word, 80) ? { word: v.word as string, note: s(v.note, 200) ?? '' } : null; }, 5),
    connectors: arr(r.connectors, (x) => s(x, 60), 5), missing_elements: arr(r.missing_elements, (x) => s(x, 120), 10), grammar_tips: arr(r.grammar_tips, (x) => s(x), 3),
    related_exercises: arr(r.related_exercises, (x) => { const v = x as { concept?: unknown; suggestion?: unknown }; return s(v?.concept, 60) && s(v?.suggestion) ? { concept: v.concept as string, suggestion: v.suggestion as string } : null; }, 3),
    unrelated: r.unrelated === true,
  };
}

// ------------------------------------------------------------------------------------------ dictado
/** Une un fragmento de dictado al texto ya escrito (sin duplicar espacios ni repetir lo que ya está). */
export function appendDictation(current: string, fragment: string): string {
  const f = fragment.replace(/\s+/g, ' ').trim();
  if (!f) return current;
  const base = current.replace(/\s+$/, '');
  if (base.toLowerCase().endsWith(f.toLowerCase())) return current; // el reconocedor repitió el mismo final
  return base ? `${base} ${f}` : f;
}
