import { t, type MessageKey } from '../i18n/core.ts';
import type { Messages } from '../i18n/locales/es-ES/index.ts';

// Mensajes de error para la persona usuaria (RPC de Supabase y red). Sin dependencias de
// React Native: se prueba con node --test. Nunca se muestra un error técnico en inglés.

// Sin conexión (la petición no llegó a salir) ≠ tardó demasiado ≠ el servidor no responde bien.
const OFFLINE = /network request failed|failed to fetch|fetch failed|networkerror|load failed|internet|offline|unable to resolve host|enotfound|econnrefused|econnreset/i;
const TIMEOUT = /timeout|timed out|abort/i;
const RATE = /rate_limited|rate.?limit|too many requests|\b429\b/i;
const SERVER = /\b5\d\d\b|service unavailable|bad gateway|gateway time-?out|internal server error|upstream|connection terminated|could not connect to server/i;

export type ErrorKind = 'offline' | 'timeout' | 'rate_limited' | 'server' | 'unknown';

// Quién se entera de los errores clasificados (las estadísticas anónimas). Por defecto nadie: el módulo sigue siendo puro.
let reporter: ((kind: Exclude<ErrorKind, 'unknown'>, action: string) => void) | null = null;
export const setErrorReporter = (fn: typeof reporter) => { reporter = fn; };
const report = (kind: ErrorKind, action: string) => { if (kind !== 'unknown') try { reporter?.(kind, action); } catch { /* nunca rompe */ } };

/** Qué ha pasado, cuando se puede saber (por el código HTTP si lo hay, si no por el texto del error). */
export function classifyError(e: unknown): ErrorKind {
  const status = typeof e === 'object' && e !== null && typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : null;
  if (status === 429) return 'rate_limited';
  if (status !== null && status >= 500) return 'server';
  const raw = e instanceof Error ? `${e.name} ${e.message}` : typeof e === 'string' ? e : '';
  if (RATE.test(raw)) return 'rate_limited';
  if (OFFLINE.test(raw)) return 'offline';
  if (TIMEOUT.test(raw)) return 'timeout';
  if (SERVER.test(raw)) return 'server';
  return 'unknown';
}

// Errores de negocio que lanzan las RPC (en español) → clave de traducción
const SERVER_MESSAGES: [RegExp, MessageKey][] = [
  [/^No autenticado/, 'errors.server.notAuthenticated'],
  [/^Sesión no encontrada/, 'errors.server.sessionNotFound'],
  [/^La sesión ya terminó/, 'errors.server.sessionFinished'],
  [/^Este nodo todavía está bloqueado/, 'errors.server.nodeLocked'],
  [/^Este contenido todavía no tiene ejercicios/, 'errors.server.noExercises'],
  [/^Nodo no encontrado/, 'errors.server.nodeNotFound'],
  [/^Tema no encontrado/, 'errors.server.topicNotFound'],
  [/^Mazo no encontrado/, 'errors.server.deckNotFound'],
  [/^Consigna no encontrada/, 'errors.server.promptNotFound'],
  [/^El texto está vacío/, 'errors.server.emptyText'],
  [/^El texto es demasiado largo/, 'errors.server.textTooLong'],
  [/^Este ejercicio ya se respondió/, 'errors.server.alreadyAnswered'],
  [/^Faltan ejercicios por responder/, 'errors.server.missingAnswers'],
  [/^Respuesta no válida/, 'errors.server.invalidAnswer'],
  [/^Este nodo se completa en/, 'errors.server.activityNode'],
  [/^Versión anterior no encontrada/, 'errors.server.previousNotFound'],
];

const CODES: [string, MessageKey][] = [
  ['RATE_LIMITED', 'errors.rateLimited'],
  ['NO_HEARTS', 'errors.noHearts'],
  ['NOT_ENOUGH_GEMS', 'errors.notEnoughGems'],
  ['INVALID_USERNAME', 'errors.invalidUsername'],
];

export type ErrorAction = keyof Messages['errors']['action'];

/**
 * Convierte un error en un mensaje claro en el idioma de interfaz.
 * @param action qué necesitaba conexión (clave de errors.action)
 */
export function userMessage(e: unknown, action: ErrorAction): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  const what = t(`errors.action.${action}`);
  const kind = classifyError(e);
  report(kind, action);
  if (kind === 'offline') return t('errors.needConnection', { action: what });
  if (kind === 'timeout') return t('errors.load.timeout');
  if (kind === 'server') return t('errors.load.server');
  if (kind === 'rate_limited') return t('errors.rateLimited');
  for (const [code, key] of CODES) if (raw.includes(code)) return t(key);
  for (const [re, key] of SERVER_MESSAGES) if (re.test(raw)) return t(key);
  return t('errors.couldNot', { action: what });
}

export const isNetworkError = (e: unknown) => classifyError(e) === 'offline';

/** Mensaje para una pantalla que no ha podido cargar (con «Reintentar» al lado): dice qué ha pasado de verdad. */
export function loadErrorMessage(e: unknown): string {
  const kind = classifyError(e);
  report(kind, 'load');
  if (kind === 'unknown') {
    const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
    for (const [re, key] of SERVER_MESSAGES) if (re.test(raw)) return t(key);
  }
  return t(`errors.load.${kind}`);
}
