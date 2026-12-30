// Utilidades lingüísticas puras (sin dependencias): funcionan en Deno (Edge
// Functions) y en Node (tests). La normalización de lemas es la misma que
// public._normalize_lemma en Postgres (se comprueba en los tests).

const ARTICLE_RE = /^((le|la|les|un|une|des|du|de la)\s+|l')/;

/** Quita acentos (NFD + eliminación de diacríticos), como unaccent en Postgres. */
export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');
}

/** Lema normalizado para detectar duplicados: «La Valise» → «valise», «l’avion» → «avion». */
export function normalizeLemma(s: string): string {
  const base = stripAccents(s.trim().toLowerCase().replace(/[’‘´`]/g, "'")).replace(ARTICLE_RE, '');
  return base.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Tema normalizado (para la caché de mazos). */
export function normalizeTopic(s: string): string {
  return stripAccents(s.toLowerCase()).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Limpia el tema que escribe el usuario: sin saltos de línea ni caracteres de
 * control, espacios simples y longitud acotada. Devuelve null si no es válido.
 */
export function sanitizeTopic(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // Sin caracteres de control ni < > { } (el tema va dentro de las instrucciones de la IA)
  const t = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/[<>{}]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > 60) return null;
  if (!/[\p{L}]/u.test(t)) return null;
  return t;
}

/** Cuenta palabras (secuencias con al menos una letra), igual que public._count_words. */
export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
}

/** Palabras normalizadas para comparar frases habladas (sin acentos ni puntuación). */
export function tokenize(text: string): string[] {
  return stripAccents(text.toLowerCase().replace(/[’‘´`]/g, "'"))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * Coincidencia entre la frase objetivo y la transcripción (0–100), con la
 * subsecuencia común más larga. Mide si se DIJO la frase, no la pronunciación.
 */
export function wordMatch(target: string, transcript: string): { score: number; missing: string[]; extra: string[] } {
  const a = tokenize(target);
  const b = tokenize(transcript);
  if (a.length === 0) return { score: 0, missing: [], extra: b };
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  // Reconstruye qué palabras coinciden
  const matchedA = new Set<number>();
  const matchedB = new Set<number>();
  let i = a.length;
  let j = b.length;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      matchedA.add(i - 1);
      matchedB.add(j - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
    else j--;
  }
  return {
    score: Math.round((100 * dp[a.length][b.length]) / a.length),
    missing: a.filter((_, k) => !matchedA.has(k)),
    extra: b.filter((_, k) => !matchedB.has(k)),
  };
}

// Palabras demasiado básicas para un mazo B1/B2 (se descartan si la IA las propone)
export const BASIC_WORDS = new Set(
  ['bonjour', 'merci', 'oui', 'non', 'au revoir', 'salut', 'pardon', 'bonsoir', 's il vous plait', 'excusez moi',
    'etre', 'avoir', 'aller', 'faire', 'manger', 'boire'].map(normalizeLemma),
);
