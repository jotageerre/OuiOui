// Presupuesto de contexto para Conversation y Escenarios: nunca se envía la historia infinita.
// Se conservan las partes fijas (rol, objetivo, resumen compacto del alumno y del escenario, mensaje nuevo) y, de
// la historia, los turnos MÁS RECIENTES que quepan. Lo antiguo se descarta (no se trunca a mitad de un turno).

export function fitHistory(lines: string[], fixedChars: number, budgetChars: number | null | undefined): { lines: string[]; dropped: number; chars: number } {
  if (!budgetChars) return { lines, dropped: 0, chars: fixedChars + lines.reduce((n, l) => n + l.length + 1, 0) };
  const kept: string[] = [];
  let used = fixedChars;
  for (let i = lines.length - 1; i >= 0; i--) {
    const cost = lines[i].length + 1;
    if (used + cost > budgetChars) break;
    kept.unshift(lines[i]);
    used += cost;
  }
  return { lines: kept, dropped: lines.length - kept.length, chars: used };
}
