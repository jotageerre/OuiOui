// Escucha progresiva (v9): escuchar → responder → volver a escuchar → velocidad → pista con huecos → transcripción.
// Utilidades puras (sin React), testeables con node --test.

/**
 * Pista «frase con huecos»: oculta una de cada dos palabras de 4 letras o más (empezando por la primera),
 * dejando su inicial («p______»). Las palabras cortas y la puntuación se mantienen. Si no hay ninguna
 * palabra larga, se oculta la más larga para que la pista nunca sea la transcripción completa.
 */
export function gapTranscript(text: string): string {
  const tokens = text.split(/(\s+)/);
  const core = (tok: string) => tok.match(/[\p{L}\p{N}'’-]+/u)?.[0] ?? '';
  const mask = (tok: string) => {
    const w = core(tok);
    // La elisión se conserva: «l’école» → «l’é____»
    const m = w.match(/^([\p{L}]{1,2}['’])?(.*)$/u);
    const prefix = m?.[1] ?? '';
    const rest = m?.[2] ?? w;
    const hidden = prefix + rest.slice(0, 1) + '_'.repeat(Math.max(rest.length - 1, 2));
    return tok.replace(w, hidden);
  };
  const long = tokens.map((tok, i) => ({ i, len: core(tok).replace(/^[\p{L}]{1,2}['’]/u, '').length })).filter((x) => x.len >= 4);
  const targets = long.length ? long.filter((_, k) => k % 2 === 0).map((x) => x.i) : (() => {
    let best = -1;
    let len = 0;
    tokens.forEach((tok, i) => {
      if (core(tok).length > len) {
        len = core(tok).length;
        best = i;
      }
    });
    return best >= 0 ? [best] : [];
  })();
  const set = new Set(targets);
  return tokens.map((tok, i) => (set.has(i) ? mask(tok) : tok)).join('');
}

/** Pistas disponibles por tipo: el dictado nunca enseña la transcripción completa (sería la respuesta). */
export function availableHints(type: string): ('gap' | 'transcript')[] {
  if (type === 'LISTEN_MULTIPLE_CHOICE') return ['gap', 'transcript'];
  if (type === 'DICTATION' || type === 'LISTEN_TRANSCRIBE') return ['gap'];
  return [];
}
