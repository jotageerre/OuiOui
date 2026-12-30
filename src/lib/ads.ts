// Orquestación del anuncio recompensado en la app. Flujo: ads-prepare (servidor emite sesión) → consentimiento/SDK → cargar → mostrar →
// «verificando» hasta que el SERVIDOR confirme (saldo extra ↑). Un anuncio visto sin confirmación del servidor NO da nada.
import { useSyncExternalStore } from 'react';
import { type AdPhase, baselineOf, phaseForPrepare, rewardConfirmed, VERIFY_DELAYS_MS } from './ads-core';
import { adsLog } from './ads-debug';
import { adsPlatform, adsSupported, type ConsentState, initAds, loadRewarded, showPrivacyOptions } from './ads-native';
import { refreshAiCredits, getAiCredits } from './ai-credits';
import { supabase } from './supabase';

export { adsSupported } from './ads-native';

let phase: AdPhase = 'idle';
let running = false;
const listeners = new Set<() => void>();
const set = (p: AdPhase) => { phase = p; adsLog('phase', p); listeners.forEach((l) => l()); };

export const useAdPhase = (): AdPhase => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => phase, () => 'idle' as AdPhase);
export const resetAdPhase = () => { if (!running) set('idle'); };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Lee el saldo hasta que el servidor confirme la recompensa o se agote la espera (el crédito puede llegar después: se refleja al releer el saldo). */
async function waitForServer(base: ReturnType<typeof baselineOf>): Promise<boolean> {
  for (const d of VERIFY_DELAYS_MS) {
    await sleep(d);
    await refreshAiCredits();
    const c = getAiCredits();
    if (c && rewardConfirmed(base, c)) return true;
  }
  return false;
}

/**
 * «Opciones de privacidad de anuncios»: abre el formulario de UMP y, al cerrarlo, aplica el estado nuevo AL INSTANTE (sin reiniciar la app).
 * Si ahora se puede pedir anuncios, el aviso «hace falta consentimiento» deja de proceder; si se rechazó o retiró, la próxima solicitud
 * vuelve a consultar UMP y se detiene (initAds). No pide ni carga ningún anuncio.
 */
export async function changePrivacyOptions(): Promise<ConsentState> {
  const state = await showPrivacyOptions();
  adsLog('privacy_options_closed', `canRequestAds=${String(state.canRequestAds)} required=${String(state.privacyOptionsRequired)}`);
  if (phase === 'consent' && state.canRequestAds) resetAdPhase();
  return state;
}

/** Pulsar «Ver anuncio». Nunca lanza: el resultado se refleja en la fase. */
export async function watchRewardedAd(): Promise<void> {
  if (running) return;                                  // doble toque: una sola sesión
  const platform = adsPlatform();
  if (!platform || !adsSupported()) return set('error');
  running = true;
  try {
    set('preparing');
    await refreshAiCredits();
    const before = getAiCredits();
    if (!before) return set('error');
    const base = baselineOf(before);

    // 1 · El servidor decide si se puede (interruptor, tope diario, saldo máximo) y emite la sesión
    const { data, error } = await supabase.functions.invoke<{ ok: boolean; reason?: string; nonce?: string; user_ref?: string; ad_unit?: string }>('ads-prepare', { body: { platform } });
    adsLog('ads-prepare', error ? `error=${error.message?.slice(0, 80)}` : `ok=${String(data?.ok)} reason=${data?.reason ?? '-'} unit=${data?.ad_unit ?? '-'}`);
    if (error || !data) return set('error');
    if (!data.ok || !data.nonce || !data.user_ref || !data.ad_unit) {
      void refreshAiCredits();
      return set(phaseForPrepare(data.reason));
    }

    // 2 · Consentimiento (UMP) antes de inicializar nada
    const consent = await initAds();
    if (!consent.canRequestAds) return set('consent');

    // 3 · Cargar y mostrar
    set('loading');
    let ad: Awaited<ReturnType<typeof loadRewarded>>;
    try {
      ad = await loadRewarded(data.ad_unit, data.nonce, data.user_ref);
    } catch {
      return set('no_fill');
    }
    set('showing');
    let result: 'earned' | 'dismissed';
    try {
      result = await ad.show();
    } catch {
      return set('error');
    }
    if (result === 'dismissed') { void refreshAiCredits(); return set('idle'); }   // cerró antes de tiempo: sin recompensa, sin penalización

    // 4 · «Ganado» en el dispositivo ≠ concedido: se espera al servidor
    set('verifying');
    set((await waitForServer(base)) ? 'confirmed' : 'delayed');
  } finally {
    running = false;
  }
}
