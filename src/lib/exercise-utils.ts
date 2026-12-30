// Utilidades puras del motor de ejercicios (sin React ni red), testeables con node --test.

export interface ShuffledOption {
  label: string;
  index: number; // índice original: es lo que se envía al servidor
}

/** Baraja una copia de un array (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Baraja las opciones para mostrarlas, conservando el índice original. */
export function shuffleOptions(options: readonly string[], rand: () => number = Math.random): ShuffledOption[] {
  return shuffle(
    options.map((label, index) => ({ label, index })),
    rand,
  );
}

/** Divide una frase con hueco "___" en [antes, después]; null si no tiene hueco. */
export function splitBlank(sentence: string): [string, string] | null {
  const i = sentence.indexOf('___');
  if (i < 0) return null;
  return [sentence.slice(0, i), sentence.slice(i + 3)];
}

/** Une las fichas de "ordena las palabras" en una frase legible. */
export function joinTokens(tokens: string[]): string {
  return tokens.reduce((acc, t) => (acc === '' ? t : acc.endsWith("'") ? acc + t : `${acc} ${t}`), '');
}

/** Formatea segundos como m:ss. */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
