import { formatNumber, t } from '../i18n/core.ts';
// Lógica pura de la experiencia de repaso (sin React ni red), testeable con node --test.
// El planificador FSRS vive en el servidor; aquí solo se presentan sus resultados.

/** Etiqueta del próximo intervalo bajo cada botón: «1 min», «10 min», «2 días», «3 meses»… */
export function formatInterval(dueIso: string, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.round((new Date(dueIso).getTime() - now.getTime()) / 60000));
  if (minutes < 60) return t('vocab.interval.minutes', { n: String(minutes) });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('vocab.interval.hours', { n: String(hours) });
  const days = Math.round(minutes / 1440);
  if (days < 31) return t('vocab.interval.days', { count: days });
  const months = Math.round(days / 30.4);
  if (months < 12) return t('vocab.interval.months', { count: months });
  const years = Math.round((days / 365) * 10) / 10;
  return years === 1 ? t('vocab.interval.year') : t('vocab.interval.years', { n: formatNumber(years, undefined, years % 1 ? 1 : 0) });
}

// Mapa de acentos explícito (no depende de String.prototype.normalize en Hermes)
const ACCENTS: Record<string, string> = {
  à: 'a', â: 'a', ä: 'a', á: 'a', ç: 'c', é: 'e', è: 'e', ê: 'e', ë: 'e', î: 'i', ï: 'i', í: 'i',
  ô: 'o', ö: 'o', ó: 'o', ù: 'u', û: 'u', ü: 'u', ú: 'u', ÿ: 'y', ñ: 'n', œ: 'oe', æ: 'ae',
};

export const stripAccents = (s: string) => s.replace(/[àâäáçéèêëîïíôöóùûüúÿñœæ]/g, (c) => ACCENTS[c] ?? c);

/** Normaliza una respuesta escrita: minúsculas, apóstrofos, sin puntuación ni espacios extra. */
export function normalizeTyped(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘´`]/g, "'")
    .replace(/[.,;:!?¿¡"«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ARTICLE = /^((le|la|les|un|une|des)\s+|l')/;

/**
 * Comprueba una palabra escrita frente a la tarjeta.
 *  - 'correct': igual (el artículo es opcional)
 *  - 'accent':  igual salvo acentos → cuenta como acierto, con aviso
 *  - 'wrong'
 */
export function checkTyped(given: string, expected: string): 'correct' | 'accent' | 'wrong' {
  const g = normalizeTyped(given);
  const e = normalizeTyped(expected);
  if (!g) return 'wrong';
  const variants = new Set([e, e.replace(ARTICLE, '')]);
  if (variants.has(g) || variants.has(g.replace(ARTICLE, ''))) return 'correct';
  const ga = stripAccents(g);
  for (const v of variants) {
    if (stripAccents(v) === ga || stripAccents(v) === stripAccents(g.replace(ARTICLE, ''))) return 'accent';
  }
  return 'wrong';
}

/** La palabra de la tarjeta sin artículo (para el hueco de la frase de ejemplo). */
export const withoutArticle = (french: string) => normalizeTyped(french).replace(ARTICLE, '');

/** Color semántico de una puntuación 0–100. */
export function scoreBand(score: number): 'great' | 'good' | 'fair' | 'low' {
  if (score >= 85) return 'great';
  if (score >= 70) return 'good';
  if (score >= 50) return 'fair';
  return 'low';
}

/** Título de la pantalla de resultado de Écrire según la nota. */
export function scoreTitle(score: number): string {
  return { great: 'Excellent !', good: 'Très bien !', fair: 'Bien joué !', low: 'Courage !' }[scoreBand(score)];
}

/** Recuento de palabras como el del servidor (regla común en ./words). */
export { countWords } from './words.ts';
