// Recuento de palabras común (Écrire, Parler, servidor). Regla DELF: una palabra es lo que va entre dos espacios.
//   · «j'ai», «l'école», «aujourd'hui» = 1 palabra (elisión unida por apóstrofo)
//   · «c'est-à-dire», «peut-être» = 1 palabra (guion)
//   · espacios repetidos, tabuladores y saltos de línea no cuentan; la puntuación suelta («!», «—», «…») tampoco
//   · las cifras sí («2026» = 1 palabra)
// La misma regla está en SQL: public._count_words.

/** Número de palabras de un texto. */
export function countWords(text: string | null | undefined): number {
  return (text ?? '')
    .trim()
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export interface WordTarget {
  min: number;
  max: number;
}

/** Dónde queda un recuento respecto al objetivo orientativo (no penaliza: solo orienta). */
export function targetStatus(words: number, target: WordTarget | null | undefined): 'none' | 'below' | 'in' | 'above' {
  if (!target) return 'none';
  if (words < target.min) return 'below';
  if (words > target.max) return 'above';
  return 'in';
}

export type TargetBand = 'none' | 'below' | 'in' | 'slightly_above' | 'well_above';

/**
 * Banda del contador de Écrire. «Ligeramente por encima» = hasta un 10 % sobre el máximo
 * (la tolerancia habitual del DELF); más allá, «bastante por encima».
 */
export function targetBand(words: number, target: WordTarget | null | undefined): TargetBand {
  const s = targetStatus(words, target);
  if (s !== 'above') return s;
  if (!target) return 'none';
  return words <= Math.ceil(target.max * 1.1) ? 'slightly_above' : 'well_above';
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’]/g, "'");

/**
 * Palabras útiles de la consigna que aparecen en lo transcrito (sin mayúsculas ni acentos; como palabra entera
 * o expresión). Solo informa de lo que se ha dicho: no mide la pronunciación.
 */
export function usedHintWords(transcript: string | null | undefined, hints: readonly string[]): string[] {
  const text = ` ${fold(transcript ?? '').replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ')} `;
  return hints.filter((h) => {
    const w = fold(h).trim();
    return w.length > 0 && (text.includes(` ${w} `) || text.includes(`'${w} `));
  });
}
