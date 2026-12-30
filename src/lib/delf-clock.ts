// Reloj del DELF: el servidor es la fuente de verdad. El cliente solo corrige la diferencia entre su reloj y el del
// servidor (offset) para mostrar el tiempo restante; salir de la app no detiene nada.

/** Diferencia (ms) entre el reloj del servidor y el del móvil en el momento de recibir la respuesta. */
export function clockOffset(serverNow: string | null | undefined, receivedAt = Date.now()): number {
  const t = serverNow ? new Date(serverNow).getTime() : NaN;
  return Number.isFinite(t) ? t - receivedAt : 0;
}

/** Segundos que quedan hasta el límite del servidor (0 como mínimo); null si no hay límite (entrenamiento). */
export function secondsLeft(deadline: string | null | undefined, offset: number, now = Date.now()): number | null {
  if (!deadline) return null;
  const end = new Date(deadline).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - (now + offset)) / 1000));
}

/** 75 → «1:15» */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type SpeakingPhase = 'prep' | 'production' | 'over' | 'open' | 'done';

/**
 * Fase de la Production orale según los relojes del servidor: preparación hasta su límite (o hasta «Empezar a
 * hablar»), después producción hasta el límite final; entrenamiento = abierta.
 */
export function speakingPhase(
  s: { prep_deadline: string | null; deadline: string | null; production_started_at: string | null; done: boolean },
  offset: number,
  now = Date.now(),
): SpeakingPhase {
  if (s.done) return 'done';
  if (!s.deadline) return 'open';
  const prep = secondsLeft(s.prep_deadline, offset, now);
  if (!s.production_started_at && prep !== null && prep > 0) return 'prep';
  return (secondsLeft(s.deadline, offset, now) ?? 0) > 0 ? 'production' : 'over';
}
