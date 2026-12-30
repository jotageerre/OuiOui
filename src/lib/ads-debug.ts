// Registro de eventos de anuncios SOLO PARA DESARROLLO (__DEV__): ayuda a ver, en el móvil y en la terminal de Metro, lo que hace el SDK de
// AdMob (consentimiento, carga, reproducción, recompensa local, cierre, errores). En builds de producción no registra ni muestra nada.
// Nunca guarda secretos ni datos personales: ni user_ref ni el nonce completo (solo sus 8 primeros caracteres).
import { useSyncExternalStore } from 'react';

export interface AdsLogEntry { t: number; name: string; detail?: string }
const MAX = 40;
let entries: AdsLogEntry[] = [];
const listeners = new Set<() => void>();

const isDev = (): boolean => typeof __DEV__ !== 'undefined' && __DEV__ === true;

export function adsLog(name: string, detail?: string): void {
  if (!isDev()) return;
  entries = [...entries.slice(-(MAX - 1)), { t: Date.now(), name, detail }];
  console.log(`[ads] ${name}${detail ? ` · ${detail}` : ''}`);
  listeners.forEach((l) => l());
}

export const getAdsLog = (): readonly AdsLogEntry[] => entries;
export function clearAdsLog(): void { entries = []; listeners.forEach((l) => l()); }

export function useAdsLog(): readonly AdsLogEntry[] {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => entries, () => entries);
}

/** Código y mensaje de un error del SDK (sin volcar el objeto entero). */
export function describeAdError(e: unknown): string {
  if (!e || typeof e !== 'object') return String(e ?? 'desconocido').slice(0, 120);
  const x = e as { code?: unknown; message?: unknown };
  return `${String(x.code ?? '?')} ${String(x.message ?? '').slice(0, 140)}`.trim();
}
