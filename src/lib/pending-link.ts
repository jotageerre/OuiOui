// Enlace privado abierto sin sesión → login → al entrar, continuar a ese destino SI es seguro.
// Seguro = una ruta conocida de la app, sin query ni fragmento (nunca tokens, códigos, recuperación ni auth).
// Lógica pura (se prueba con node --test); el destino pendiente solo vive en memoria.

const SAFE = /^\/(delf(\/history|\/[0-9a-f-]{36})?|missions(\/\d+)?|favorites|carnet|plan|progress|shadowing|errors|lessons|stories|real|league|shop|help|about|privacy|writing\/\d+|speaking\/\d+|grammar\/\d+|diagnostic|flashcards|review|practice|vocabulary|profile)\/?$/;

/**
 * Ruta de la app a la que se puede continuar tras el login, o null.
 * Acepta 'ouiouiapp://delf/…', 'exp://ip:8081/--/delf/…' o '/delf/…'.
 */
export function safeContinuePath(link: string | null | undefined): string | null {
  if (!link || /[?#]/.test(link)) return null;
  let path = link;
  const expo = /^exp:\/\/[^/]+\/--(\/.*)?$/.exec(path);
  if (expo) path = expo[1] ?? '/';
  else {
    const scheme = /^[a-z][a-z0-9+.-]*:\/\/(.*)$/i.exec(path);
    if (scheme) path = `/${scheme[1]}`;
  }
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  return SAFE.test(path) ? path.replace(/\/$/, '') : null;
}

let pending: string | null = null;
export const setPendingPath = (link: string) => { pending = safeContinuePath(link); };
/** Devuelve (y olvida) el destino pendiente. */
export function takePendingPath(): string | null {
  const p = pending;
  pending = null;
  return p;
}
export const clearPendingPath = () => { pending = null; };
