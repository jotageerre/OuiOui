// Validaciones de formulario puras (se prueban con node --test). Los textos los pone cada pantalla.

export const STUDY_MINUTES_MIN = 30;
export const STUDY_MINUTES_MAX = 2100;

/** Minutos por semana escritos a mano: entero entre 30 y 2100, o null si no vale. */
export function parseStudyMinutes(text: string): number | null {
  const s = text.trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  return n >= STUDY_MINUTES_MIN && n <= STUDY_MINUTES_MAX ? n : null;
}

/** Frase del carnet: obligatoria (sin contar espacios) y como mucho 500 caracteres (igual que el servidor). */
export function notebookTextError(text: string): 'required' | 'tooLong' | null {
  const s = text.trim();
  if (!s) return 'required';
  if (s.length > 500) return 'tooLong';
  return null;
}
