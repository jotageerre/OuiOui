// Recuperación de contraseña: interpretar el enlace y validar la contraseña nueva.
// Lógica pura (sin React Native) para probarla con node --test.
//
// Supabase verifica el enlace del email en su servidor y redirige a la app con:
//   · flujo implícito (el que usa este cliente):  ouiouiapp://reset-password#access_token=…&refresh_token=…&type=recovery
//   · flujo PKCE:                                 ouiouiapp://reset-password?code=…
//   · plantilla con token_hash:                   ouiouiapp://reset-password?token_hash=…&type=recovery
//   · enlace caducado / ya usado / no válido:     ouiouiapp://reset-password#error=access_denied&error_code=otp_expired&…
// Si la URL pedida no está en «Redirect URLs», Supabase vuelve a la Site URL SIN la ruta
// (ouiouiapp://#access_token=…&type=recovery): por eso el enlace se reconoce por sus parámetros, no solo por la ruta.
// Los tokens nunca se guardan ni se registran: solo se pasan a supabase-js.
import { t } from '../i18n/core.ts';
import { validateNewPassword } from './auth-errors.ts';

export type RecoveryLink =
  | { kind: 'tokens'; accessToken: string; refreshToken: string }
  | { kind: 'code'; code: string }
  | { kind: 'token_hash'; tokenHash: string }
  | { kind: 'expired' }
  | { kind: 'invalid' }
  | { kind: 'none' };

/** Resumen seguro de un enlace para diagnóstico: nunca incluye el valor de tokens ni códigos. */
export function describeLink(url: string | null | undefined): Record<string, string | boolean> {
  if (!url) return { url: false };
  const p = linkParams(url);
  return {
    path: url.split(/[?#]/)[0],
    hasCode: Boolean(p.code),
    hasTokenHash: Boolean(p.token_hash),
    hasAccessToken: Boolean(p.access_token),
    hasRefreshToken: Boolean(p.refresh_token),
    type: p.type ?? '',
    errorCode: p.error_code ?? '',
  };
}

/** Parámetros de la query (?…) y del fragmento (#…) de una URL. */
export function linkParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const hashIdx = url.indexOf('#');
  const qIdx = url.indexOf('?');
  const query = qIdx >= 0 ? url.slice(qIdx + 1, hashIdx > qIdx ? hashIdx : undefined) : '';
  const hash = hashIdx >= 0 ? url.slice(hashIdx + 1) : '';
  for (const part of [query, hash]) {
    for (const pair of part.split('&')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      try {
        out[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      } catch {
        // parámetro mal codificado: se ignora
      }
    }
  }
  return out;
}

/** ¿La ruta del enlace es /reset-password? (ouiouiapp://reset-password, exp://…/--/reset-password, /reset-password) */
export function isResetPasswordPath(url: string): boolean {
  return /(^|[/:])reset-password\/?$/.test(url.split(/[?#]/)[0]);
}

// ------------------------------------------------------------------ URL de vuelta (redirectTo)
/** Esquema de la app instalada (app.json → expo.scheme). */
export const APP_SCHEME = 'ouiouiapp';

/**
 * redirectTo que se envía a Supabase al pedir el email. Recibe lo que produce Linking.createURL('/reset-password'):
 *   · Expo Go:         exp://<IP actual>:8081/--/reset-password
 *   · app instalada:   ouiouiapp://reset-password
 * Nunca devuelve una URL sin la ruta (p. ej. «ouiouiapp://»): en ese caso usa la de la app instalada.
 * Ojo: si Supabase no tiene esta URL EXACTA en Redirect URLs, la sustituye por la Site URL al escribir el email
 * (el enlace llevaría redirect_to=ouiouiapp://). Eso solo se arregla en el Dashboard.
 */
export function recoveryRedirectFrom(created: string | null | undefined, scheme: string = APP_SCHEME): string {
  const url = (created ?? '').trim();
  if (isValidRecoveryRedirect(url, scheme)) return url;
  return `${scheme}://reset-password`;
}

/** URL de vuelta válida: esquema de Expo Go o de la app, con la ruta /reset-password y sin parámetros. */
export function isValidRecoveryRedirect(url: string, scheme: string = APP_SCHEME): boolean {
  if (!/^(exps?:\/\/[^\s?#]+?\/--\/|[a-z][a-z0-9+.-]*:\/\/\/?)reset-password$/.test(url)) return false;
  return url.startsWith('exp://') || url.startsWith('exps://') || url.startsWith(`${scheme}://`);
}

/** Argumentos de supabase.auth.resetPasswordForEmail (puro, para poder probarlo). */
export function passwordResetRequest(email: string, created: string | null | undefined, scheme: string = APP_SCHEME) {
  return { email: email.trim(), options: { redirectTo: recoveryRedirectFrom(created, scheme) } };
}

/** ¿Qué trae el enlace que abrió la app? */
export function parseRecoveryLink(url: string | null | undefined): RecoveryLink {
  if (!url) return { kind: 'none' };
  const p = linkParams(url);
  // Fuera de /reset-password solo cuenta un enlace marcado como recuperación o el error de un enlace del email
  // (la app no tiene otros enlaces de email que vuelvan a ella: el registro no usa redirección).
  const isError = !!(p.error || p.error_code || p.error_description);
  if (!isResetPasswordPath(url) && p.type !== 'recovery' && !isError) return { kind: 'none' };
  if (p.error || p.error_code || p.error_description) {
    // otp_expired: caducado o ya utilizado (Supabase no los distingue)
    const code = (p.error_code ?? '').toLowerCase();
    const desc = (p.error_description ?? '').toLowerCase();
    return code === 'otp_expired' || desc.includes('expired') ? { kind: 'expired' } : { kind: 'invalid' };
  }
  if (p.access_token && p.refresh_token) {
    // Solo se acepta una sesión de recuperación (no un enlace de otro tipo reutilizado aquí)
    if (p.type && p.type !== 'recovery') return { kind: 'invalid' };
    return { kind: 'tokens', accessToken: p.access_token, refreshToken: p.refresh_token };
  }
  if (p.code) return { kind: 'code', code: p.code };
  if (p.token_hash && (!p.type || p.type === 'recovery')) return { kind: 'token_hash', tokenHash: p.token_hash };
  return { kind: 'invalid' };
}

/**
 * Decisión de +native-intent: ¿a qué ruta debe ir un enlace del sistema? Un enlace de recuperación
 * (con o sin la ruta) va siempre a /reset-password; cualquier otro enlace sigue su camino (null).
 */
export function recoveryRedirect(url: string): '/reset-password' | null {
  return parseRecoveryLink(url).kind === 'none' ? null : '/reset-password';
}

export interface PasswordPairErrors {
  password: string | null;
  confirm: string | null;
}

/** Contraseña nueva + confirmación (mismas reglas que el registro). */
export function validatePasswordPair(password: string, confirm: string): PasswordPairErrors {
  const pw = password.length === 0 ? t('errors.auth.passwordRequired') : validateNewPassword(password);
  let cf: string | null = null;
  if (confirm.length === 0) cf = t('errors.auth.confirmRequired');
  else if (!pw && confirm !== password) cf = t('errors.auth.passwordMismatch');
  return { password: pw, confirm: cf };
}

/** Errores de supabase-js al abrir la sesión de recuperación → caducado o no válido (sin detalles técnicos). */
export function recoveryErrorKind(err: unknown): 'expired' | 'invalid' | 'network' {
  const e = (err ?? {}) as { message?: string; code?: string; name?: string };
  const msg = (e.message ?? '').toLowerCase();
  if (msg.includes('network request failed') || msg.includes('failed to fetch') || e.name === 'AuthRetryableFetchError') return 'network';
  if ((e.code ?? '').includes('expired') || msg.includes('expired') || msg.includes('already used') || msg.includes('not found')) return 'expired';
  return 'invalid';
}
