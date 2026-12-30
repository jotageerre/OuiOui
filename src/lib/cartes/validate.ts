// Validación lingüística de una tarjeta de Cartes express. Determinista y local: la IA no interviene.
//
// Veredictos:
//  · correct    — igual que la respuesta principal (tras normalizar mayúsculas, puntuación y apóstrofos)
//  · variant    — coincide con una alternativa verificada (otra traducción válida)
//  · accent     — escrito: solo falla un acento; se acepta con aviso (en voz esto es «correct»)
//  · article    — falta el artículo en una tarjeta de sustantivo; se acepta con aviso
//  · near       — escrito: parecido pero NO válido (concordancia, tiempo…); se avisa y no gasta intento
//  · uncertain  — voz: solo difiere en letras mudas (parle/parles) o la confianza es baja; hay que repetir/confirmar
//  · incorrect  — cualquier otra cosa (cambia significado, tiempo, negación…)
import { canonical, canonicalFolded, dropArticle, editDistance, foldAccents, silentEndingFold } from './normalize.ts';

export type Verdict = 'correct' | 'variant' | 'accent' | 'article' | 'near' | 'uncertain' | 'incorrect';
export type AnswerSource = 'voice' | 'text';

export interface CardAnswerSpec {
  /** Respuesta principal en francés. */
  fr: string;
  /** Otras traducciones verificadas como válidas. */
  alternatives?: readonly string[];
  /** 'noun' admite la respuesta sin artículo (con aviso). */
  kind?: 'noun' | 'phrase';
}

export interface ValidateOptions {
  source: AnswerSource;
  /** Confianza del reconocedor (0–1) si el proveedor la da. Por debajo del mínimo → uncertain. */
  confidence?: number | null;
}

export const MIN_VOICE_CONFIDENCE = 0.4;

export interface ValidationResult {
  verdict: Verdict;
  /** ¿Se elimina la tarjeta? */
  accepted: boolean;
  /** La respuesta (principal o alternativa) con la que coincidió. */
  matched: string | null;
  /** Aviso para la interfaz. */
  note: 'accent' | 'article' | 'variant' | 'silent_ending' | 'low_confidence' | 'near' | null;
}

const ACCEPTED: ReadonlySet<Verdict> = new Set<Verdict>(['correct', 'variant', 'accent', 'article']);
export const isAccepted = (v: Verdict) => ACCEPTED.has(v);

const result = (verdict: Verdict, matched: string | null, note: ValidationResult['note'] = null): ValidationResult => ({
  verdict, accepted: isAccepted(verdict), matched, note,
});

export function validateAnswer(given: string, spec: CardAnswerSpec, opts: ValidateOptions): ValidationResult {
  const g = canonical(given);
  if (!g) return result('incorrect', null);
  const all = [spec.fr, ...(spec.alternatives ?? [])];
  const canons = all.map(canonical);
  const voice = opts.source === 'voice';
  const lowConfidence = voice && opts.confidence != null && opts.confidence < MIN_VOICE_CONFIDENCE;
  const hit = (idx: number): ValidationResult =>
    lowConfidence
      ? result('uncertain', all[idx], 'low_confidence')
      : idx === 0 ? result('correct', all[idx]) : result('variant', all[idx], 'variant');

  // 1) igualdad exacta
  const exact = canons.indexOf(g);
  if (exact >= 0) return hit(exact);

  // 2) solo acentos (en voz la transcripción no decide los acentos: es un acierto)
  const gf = canonicalFolded(given);
  const foldedIdx = all.findIndex((a) => canonicalFolded(a) === gf);
  if (foldedIdx >= 0) return voice ? hit(foldedIdx) : result('accent', all[foldedIdx], 'accent');

  // 3) sin artículo en un sustantivo
  if (spec.kind === 'noun') {
    const idx = all.findIndex((a) => {
      const full = canonical(a);
      const bare = dropArticle(full);
      return bare !== full && foldAccents(bare) === foldAccents(g);
    });
    if (idx >= 0) return result('article', all[idx], 'article');
  }

  // 4) voz: solo letras finales mudas → hablando no se puede distinguir
  if (voice) {
    const sg = silentEndingFold(given);
    const idx = all.findIndex((a) => silentEndingFold(a) === sg);
    return idx >= 0 ? result('uncertain', all[idx], 'silent_ending') : result('incorrect', null);
  }

  // 5) escrito: parecido pero no válido (un carácter de diferencia)
  return canons.some((c) => isNear(c, g)) ? result('near', null, 'near') : result('incorrect', null);
}

/**
 * «Casi»: mismas palabras salvo UNA que comparte raíz (≥ 3 letras) o difiere en un carácter — una terminación, una
 * concordancia, una errata. No se acepta: solo cambia el mensaje («revisa la terminación»).
 */
export function isNear(expectedCanon: string, givenCanon: string): boolean {
  const e = foldAccents(expectedCanon).split(' ');
  const g = foldAccents(givenCanon).split(' ');
  if (e.length !== g.length || e.length === 0) return false;
  const diff = e.map((w, i) => [w, g[i]] as const).filter(([a, b]) => a !== b);
  if (diff.length !== 1) return false;
  const [a, b] = diff[0];
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return common >= 3 || editDistance(a, b) <= 1;
}

/** Mejor candidato de una lista de hipótesis del reconocedor: la primera aceptada; si no, la primera. */
export function bestOfHypotheses(
  hypotheses: readonly { transcript: string; confidence?: number | null }[],
  spec: CardAnswerSpec,
): { transcript: string; result: ValidationResult } | null {
  let first: { transcript: string; result: ValidationResult } | null = null;
  for (const h of hypotheses) {
    const r = validateAnswer(h.transcript, spec, { source: 'voice', confidence: h.confidence ?? null });
    if (!first) first = { transcript: h.transcript, result: r };
    if (r.accepted) return { transcript: h.transcript, result: r };
  }
  return first;
}
