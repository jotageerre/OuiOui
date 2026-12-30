// Llamadas a las Edge Functions de IA. La app nunca habla con el proveedor de IA
// ni conoce su clave: solo envía parámetros controlados a Supabase.
import { t } from '@/i18n/core';
import { aiErrorFamily, aiMessage, AI_CODES, AI_OFF, type AiErrorCode, mapAiErrorDetail, mapHttpError, retryAfterFrom, RETRYABLE } from './ai-errors';
import { refreshAiCredits } from './ai-credits';
import { createLimiter } from './ai-rate-limit-core';
import { track } from './analytics';
import { Alert } from 'react-native';
import { supabase } from './supabase';

export type { AiErrorCode } from './ai-errors';

export class AiError extends Error {
  /** Espera indicada por el servidor (segundos), si la hay */
  retryAfterS: number | null;
  constructor(public code: AiErrorCode, retryAfterS: number | null = null) {
    super(aiMessage(code, retryAfterS));
    this.name = 'AiError';
    this.retryAfterS = retryAfterS;
  }
  /** Mensaje para mostrar al usuario. */
  get friendly() {
    return aiMessage(this.code, this.retryAfterS);
  }
  /** ¿Tiene sentido un botón "Reintentar"? */
  get retryable() {
    return RETRYABLE.has(this.code);
  }
  /** ¿Hay que volver a iniciar sesión? */
  get needsLogin() {
    return this.code === 'unauthorized';
  }
}

/** Mensaje en español para cualquier error (de IA o no). */
export function aiErrorMessage(e: unknown): string {
  return e instanceof AiError ? e.friendly : aiMessage('server_error');
}

// Si el backend dice que la IA no está disponible, no se vuelve a preguntar en esta sesión de la app
let aiOff = false;
export const aiKnownUnavailable = () => aiOff;

const TIMEOUT_MS = 90_000; // la IA puede tardar; más allá se considera TIMEOUT

async function toAiError(e: unknown, fn: string): Promise<AiError> {
  const { code, retryAfterS } = e instanceof AiError ? { code: e.code, retryAfterS: e.retryAfterS } : await mapAiErrorDetail(e);
  if (AI_OFF.has(code)) aiOff = true;
  // Analítica ANÓNIMA (respeta el opt-out): solo el tipo de aviso y la función, nunca contenido ni identidad
  const family = aiErrorFamily(code);
  if (family) track(family === 'limit' ? 'ai_limit_shown' : 'ai_unavailable_shown', { reason: code, fn: fn.replace(/[^a-z-]/g, '') });
  return new AiError(code, retryAfterS);
}

/** 401: intenta refrescar la sesión una vez. Devuelve true si hay un token nuevo. */
async function refreshSession(): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.refreshSession();
    return !error && !!data.session;
  } catch {
    return false;
  }
}

/**
 * Invoca una Edge Function con JSON y devuelve su respuesta tipada o lanza AiError.
 * Sin reintentos automáticos salvo un único reintento tras refrescar una sesión caducada.
 */
const limiter = createLimiter(() => Date.now());
/** Solo para tests. */
export const resetAiLimiter = () => limiter.reset();

export async function invokeAi<T>(name: string, body: Record<string, unknown>): Promise<T> {
  // Límite local (defensa en profundidad): no llega a la red si se está llamando demasiado deprisa
  const gate = limiter.take(name);
  if (!gate.ok) throw new AiError('user_rate_limit', gate.retryAfterS);
  try {
    return await invokeAiOnce<T>(name, body);
  } finally {
    refreshCreditsAfter(name);
  }
}

// Funciones que no gastan usos de IA: no hace falta releer el saldo después
const NO_CREDIT_FUNCTIONS = new Set(['delete-account', 'suggest-topics']);

/** Tras cualquier llamada de IA (bien o mal: un fallo también devuelve el uso) se relee el saldo REAL del servidor. */
function refreshCreditsAfter(name: string) {
  if (!NO_CREDIT_FUNCTIONS.has(name)) void refreshAiCredits();
}

async function invokeAiOnce<T>(name: string, body: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await supabase.functions.invoke<T>(name, { body, timeout: TIMEOUT_MS });
    if (!error) {
      if (data === null || data === undefined) throw new AiError('server_error');
      return data;
    }
    const err = await toAiError(error, name);
    if (err.code === 'unauthorized' && attempt === 0 && (await refreshSession())) continue;
    throw err;
  }
  throw new AiError('unauthorized');
}

/** Envía un formulario multipart (p. ej. una grabación) a una Edge Function. */
export async function invokeAiForm<T>(name: string, buildForm: () => FormData): Promise<T> {
  try {
    return await invokeAiFormOnce<T>(name, buildForm);
  } finally {
    refreshCreditsAfter(name);
  }
}

async function invokeAiFormOnce<T>(name: string, buildForm: () => FormData): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new AiError('unauthorized');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Awaited<ReturnType<typeof fetch>>;
    try {
      res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/${name}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '' },
        body: buildForm(), // un FormData nuevo por intento: el cuerpo no se puede reutilizar
        signal: controller.signal,
      });
    } catch (e) {
      throw await toAiError(controller.signal.aborted ? { name: 'TimeoutError' } : e, name);
    } finally {
      clearTimeout(timer);
    }
    if (res.ok) return (await res.json()) as T;

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      payload = undefined;
    }
    const err = await toAiError(new AiError(mapHttpError(res.status, payload), retryAfterFrom(payload)), name);
    if (err.code === 'unauthorized' && attempt === 0 && (await refreshSession())) continue;
    throw err;
  }
  throw new AiError('unauthorized');
}

/** Código recibido por parámetro de ruta (texto libre) → código conocido. */
export function parseAiCode(raw: unknown): AiErrorCode | null {
  return typeof raw === 'string' && (AI_CODES as readonly string[]).includes(raw) ? (raw as AiErrorCode) : raw ? 'server_error' : null;
}

/** Sesión caducada sin posibilidad de refresco: ofrecer volver a iniciar sesión. */
export function promptLoginIfNeeded(e: unknown): boolean {
  if (!(e instanceof AiError) || !e.needsLogin) return false;
  Alert.alert(t('errors.sessionExpiredTitle'), e.friendly, [
    { text: t('common.notNow'), style: 'cancel' },
    { text: t('errors.login'), onPress: () => { supabase.auth.signOut().catch(() => {}); } },
  ]);
  return true;
}
