import { t } from '../i18n/core.ts';

// Mensajes de autenticación y validación de formularios. Sin dependencias de
// React Native (se prueba con node --test).
// Regla: nunca revelar si un email tiene cuenta (no enumeración de usuarios).

export type AuthAction = 'login' | 'signup' | 'reset' | 'update';

interface AuthErrorLike {
  message?: string;
  status?: number;
  code?: string;
  name?: string;
}

/** ¿Es un límite de intentos (429)? */
export function isRateLimited(err: unknown): boolean {
  const e = (err ?? {}) as AuthErrorLike;
  const msg = (e.message ?? '').toLowerCase();
  const code = (e.code ?? '').toLowerCase();
  return e.status === 429 || code.includes('rate_limit') || code.includes('over_') || msg.includes('rate limit') || msg.includes('security purposes');
}

/** Segundos de espera que indica el servidor («…only request this after 37 seconds»), si los indica. */
export function retryAfterSeconds(err: unknown): number | null {
  const msg = ((err ?? {}) as AuthErrorLike).message ?? '';
  const m = /after (\d+) seconds?/i.exec(msg);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 3600 ? n : null;
}

export function authErrorMessage(err: unknown, action: AuthAction): string {
  const e = (err ?? {}) as AuthErrorLike;
  const msg = (e.message ?? '').toLowerCase();
  const code = (e.code ?? '').toLowerCase();

  if (isRateLimited(err)) {
    const s = retryAfterSeconds(err);
    return s ? t('errors.auth.rateLimitedIn', { s: String(s) }) : t('errors.auth.rateLimited');
  }
  if (msg.includes('network request failed') || msg.includes('failed to fetch') || e.name === 'AuthRetryableFetchError') {
    return t('errors.auth.network');
  }
  switch (action) {
    case 'login':
      if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
        return t('errors.auth.emailNotConfirmed');
      }
      return t('errors.auth.badCredentials');
    case 'signup':
      if (code === 'weak_password' || msg.includes('password should')) {
        return t('errors.auth.weakPassword');
      }
      if (code === 'email_address_invalid' || msg.includes('invalid email') || msg.includes('is invalid')) {
        return t('errors.auth.invalidEmail');
      }
      // Incluye «ya registrado»: mismo mensaje genérico para no revelar qué emails existen
      return t('errors.auth.signupFailed');
    case 'reset':
      // La respuesta a «he olvidado la contraseña» es siempre la misma (ver resetSentMessage)
      return t('errors.auth.resetFailed');
    case 'update':
      if (code === 'same_password' || msg.includes('different from the old')) return t('errors.auth.samePassword');
      if (code === 'weak_password' || msg.includes('password should')) return t('errors.auth.weakNewPassword');
      return t('errors.auth.updateFailed');
  }
}

/** Mismo texto exista o no la cuenta. */
export const resetSentMessage = () => t('errors.auth.resetSent');

// ------------------------------------------------------------- validación
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const v = email.trim();
  if (!v) return t('errors.auth.emailRequired');
  if (v.length > 254 || !EMAIL.test(v)) return t('errors.auth.emailInvalid');
  return null;
}

export function validateNewPassword(password: string): string | null {
  if (password.length < 8) return t('errors.auth.passwordShort');
  if (password.length > 72) return t('errors.auth.passwordLong');
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) return t('errors.auth.passwordMix');
  return null;
}

/** Igual que la regla del servidor (profiles_username_check): 2–24 caracteres, sin < > " ` ni control. */
export function validateUsername(name: string): string | null {
  const v = name.trim().replace(/\s+/g, ' ');
  if (v.length < 2) return t('errors.auth.usernameShort');
  if (v.length > 24) return t('errors.auth.usernameLong');
  if (/[<>"`\u0000-\u001F\u007F]/.test(v)) return t('errors.auth.usernameChars');
  return null;
}
