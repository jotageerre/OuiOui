// Anuncios recompensados: lógica pura (se prueba con node --test). La app NUNCA concede créditos: solo decide qué mostrar y espera
// a que el SERVIDOR confirme la recompensa (callback SSV firmado por Google → _ai_ad_redeem).
import type { AiCredits } from './ai-credits-core';

export type AdOffer =
  | { kind: 'hidden' }                                              // anuncios apagados en el servidor: no se menciona nada
  | { kind: 'unsupported' }                                         // esta versión/plataforma no puede mostrar anuncios (Expo Go, web)
  | { kind: 'age_needed' }                                          // adulto sin comprobar: antes de nada, la comprobación de edad neutral
  | { kind: 'unavailable' }                                         // la IA no puede atender ahora: un crédito no serviría, no se ofrece
  | { kind: 'blocked'; reason: 'daily_cap' | 'extra_cap'; dailyCap: number; extraMax: number }
  | { kind: 'ready'; adsLeft: number; ttlDays: number; extraMax: number };

/** Qué se ofrece al agotarse los usos. Nunca se obliga: es siempre una opción. */
export function adOffer(c: AiCredits | null, supported: boolean): AdOffer {
  if (!c || !c.enabled || !c.adsEnabled) return { kind: 'hidden' };
  // Menores: NADA (ni mensaje ni botón). Los anuncios son solo para personas adultas y la decisión la toma el servidor.
  if (c.adsAge === 'not_adult' || c.adBlockReason === 'age_not_adult') return { kind: 'hidden' };
  if (!supported) return { kind: 'unsupported' };
  if (c.adsAge === 'unknown' || c.adBlockReason === 'age_unknown') return { kind: 'age_needed' };
  if (c.adBlockReason === 'ai_unavailable') return { kind: 'unavailable' };
  if (!c.canWatchAd) {
    if (c.adBlockReason === 'daily_cap' || c.adBlockReason === 'extra_cap') {
      return { kind: 'blocked', reason: c.adBlockReason, dailyCap: c.adsDailyCap, extraMax: c.extraMax };
    }
    return { kind: 'hidden' };
  }
  return { kind: 'ready', adsLeft: c.adsLeft, ttlDays: c.extraTtlDays, extraMax: c.extraMax };
}

/** Esperas (ms) entre lecturas del saldo mientras se verifica la recompensa: ≈ 51 s en total. */
export const VERIFY_DELAYS_MS = [1000, 2000, 3000, 5000, 8000, 12000, 20000] as const;

export interface Baseline { extra: number; watched: number }
export const baselineOf = (c: AiCredits): Baseline => ({ extra: c.extraRemaining, watched: c.adsWatchedToday });

/**
 * ¿Ha confirmado el servidor la recompensa? Solo si el saldo extra sube o el contador de anuncios vistos hoy sube.
 * El aviso local del anuncio («recompensa ganada») no cuenta: puede ser un callback sin verificar.
 */
export const rewardConfirmed = (base: Baseline, now: AiCredits): boolean => now.extraRemaining > base.extra || now.adsWatchedToday > base.watched;

export type AdPhase = 'idle' | 'preparing' | 'loading' | 'showing' | 'verifying' | 'delayed' | 'confirmed' | 'no_fill' | 'consent' | 'blocked' | 'error';

/** Razones que devuelve ads-prepare → fase de la interfaz. */
export function phaseForPrepare(reason: string | undefined): AdPhase {
  if (reason === 'daily_cap' || reason === 'extra_cap') return 'blocked';
  if (reason === 'ads_disabled' || reason === 'not_configured' || reason === 'ai_unavailable') return 'no_fill';
  if (reason === 'age_unknown' || reason === 'age_not_adult') return 'blocked';
  return 'error';
}
