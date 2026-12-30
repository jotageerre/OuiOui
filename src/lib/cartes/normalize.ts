// Normalización de francés para comparar respuestas (lógica pura, sin React ni red).
// No depende de String.prototype.normalize (Hermes): usa un mapa explícito de acentos.

const ACCENTS: Record<string, string> = {
  à: 'a', â: 'a', ä: 'a', á: 'a', ã: 'a', ç: 'c', é: 'e', è: 'e', ê: 'e', ë: 'e', î: 'i', ï: 'i', í: 'i',
  ô: 'o', ö: 'o', ó: 'o', ù: 'u', û: 'u', ü: 'u', ú: 'u', ÿ: 'y', ñ: 'n',
};
const ACCENT_RE = /[àâäáãçéèêëîïíôöóùûüúÿñ]/g;

/** Quita los acentos (œ y æ se comparan como «oe»/«ae»). */
export function foldAccents(s: string): string {
  return s.replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(ACCENT_RE, (c) => ACCENTS[c] ?? c);
}

/**
 * Forma canónica de una respuesta: minúsculas, apóstrofos tipográficos → «'», sin puntuación,
 * espacios únicos. Conserva los acentos y los guiones internos (peut-être, c'est-à-dire).
 */
export function canonical(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘´`ʼ]/g, "'")
    .replace(/[  ]/g, ' ')
    .replace(/'\s+/g, "'") // «j' ai» → «j'ai»
    .replace(/[.,;:!?¿¡"«»“”()[\]…]/g, ' ')
    .replace(/\s+-\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Canónica + sin acentos: base para detectar «solo cambian los acentos». */
export const canonicalFolded = (s: string) => foldAccents(canonical(s));

const ARTICLE = /^(?:(?:le|la|les|un|une|des|du|de la)\s+|l'|d')/;

/** Quita el artículo inicial («le journal» → «journal»). */
export const dropArticle = (canon: string) => canon.replace(ARTICLE, '');

/** Distancia de Levenshtein (suficiente para cadenas cortas de una tarjeta). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Forma «fonética» aproximada: sin acentos y sin las letras finales mudas más comunes (-s, -x, -t, -e, -ent verbal).
 * Dos formas que solo se distinguen aquí suenan igual (parle/parles/parlent): el reconocedor no puede elegir.
 */
export function silentEndingFold(s: string): string {
  return canonicalFolded(s)
    .split(' ')
    .map((w) => (w.length <= 2 ? w : w.replace(/(?:ent|es|e|s|x|t)$/, '')))
    .join(' ');
}
