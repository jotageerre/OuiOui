// Lógica pura del micrófono (se prueba con node --test).

/** El aviso de voz se enseña una sola vez (hasta que se acepta). */
export const voiceNoticeNeeded = (stored: string | null) => stored !== '1';

/** Qué enseñar tras pedir el micrófono: nada, el aviso de permiso denegado, o nada si el alumno canceló el aviso. */
export const micDeniedView = (result: 'granted' | 'denied' | 'cancelled') => result === 'denied';
