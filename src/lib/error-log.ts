// Registro de fallos de la app (sin proveedor externo todavía): nombre del error, mensaje SANEADO (sin emails, tokens,
// URLs ni números largos), ruta y si fue fatal → evento anónimo «app_error». Para enchufar un proveedor de crashes
// (Sentry, Bugsnag…) en el futuro basta con añadirlo en captureError, tras revisar su privacidad.
import { errorEventProps } from './analytics-core';
import { flush, track } from './analytics';

let currentRoute: string | null = null;
export const setErrorRoute = (route: string | null) => { currentRoute = route; };

export function captureError(error: unknown, opts: { fatal?: boolean; route?: string | null } = {}): void {
  const props = errorEventProps(error, opts.route ?? currentRoute, !!opts.fatal);
  if (__DEV__) console.warn('[error]', props.name, props.message, props.route);
  track('app_error', props);
  if (opts.fatal) void flush();
}

/** Errores de JavaScript fuera de React (promesas, eventos): se registran y se deja actuar al manejador de siempre. */
export function installGlobalErrorHandler(): void {
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
  const utils = g.ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => {
    try { captureError(e, { fatal: !!fatal }); } catch { /* el registro nunca debe romper nada */ }
    previous(e, fatal);
  });
}
