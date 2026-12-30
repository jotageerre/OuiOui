// Comprobación de edad neutral · lógica pura (se prueba con node --test).
/** Año de nacimiento escrito por la persona → válido (4 cifras, 1900..año actual) o null. */
export function parseBirthYear(raw: string, now: Date = new Date()): number | null {
  if (!/^\d{4}$/.test(raw.trim())) return null;
  const y = Number(raw.trim());
  return y >= 1900 && y <= now.getFullYear() ? y : null;
}
