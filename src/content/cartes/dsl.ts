// Formato compacto para escribir el banco de Cartes express: un bloque por categoría y nivel, una línea por tarjeta.
//   `es|fr`                       tarjeta de frase o expresión
//   `n:es|fr`                     sustantivo (admite la respuesta sin artículo, con aviso)
//   `es|fr|alt1;alt2`             con traducciones alternativas verificadas
// Los ids se generan como «<prefijo>-NNN» por orden de aparición en el bloque: los bloques son de SOLO AÑADIR
// (no se reordenan ni se borran líneas, porque el progreso del alumno referencia los ids).
import type { Level } from '../../lib/types.ts';
import type { BankCard, CardCategory } from '../cartes-bank.ts';

export interface Block { level: Level; category: CardCategory; concept: string; prefix: string; lines: readonly string[] }

export const block = (level: Level, category: CardCategory, concept: string, prefix: string, lines: readonly string[]): Block => ({ level, category, concept, prefix, lines });

export function expand(blocks: readonly Block[]): BankCard[] {
  const out: BankCard[] = [];
  for (const b of blocks) {
    b.lines.forEach((line, i) => {
      const noun = line.startsWith('n:');
      const [es, fr, alts] = (noun ? line.slice(2) : line).split('|');
      out.push({
        id: `${b.prefix}-${String(i + 1).padStart(3, '0')}`, level: b.level, category: b.category, kind: noun ? 'noun' : 'phrase',
        es: es?.trim() ?? '', fr: fr?.trim() ?? '', concept: b.concept,
        ...(alts?.trim() ? { alternatives: alts.split(';').map((x) => x.trim()).filter(Boolean) } : {}),
      });
    });
  }
  return out;
}
