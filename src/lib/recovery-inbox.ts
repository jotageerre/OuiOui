// Último enlace de recuperación recibido por la app, solo en memoria (nunca en disco ni en logs).
//
// Lo rellena src/app/+native-intent.tsx en el mismo instante en que llega el enlace, antes de que
// Expo Router navegue. Así /reset-password lo tiene aunque se monte después del evento de Linking
// (app ya abierta) y aunque Supabase haya devuelto el enlace sin la ruta (ouiouiapp://#…&type=recovery).
import { useSyncExternalStore } from 'react';

let current: string | null = null;
const listeners = new Set<() => void>();

export function setRecoveryUrl(url: string | null): void {
  if (url === current) return;
  current = url;
  listeners.forEach((l) => l());
}

export function getRecoveryUrl(): string | null {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Enlace de recuperación pendiente (o null). */
export function useRecoveryUrl(): string | null {
  return useSyncExternalStore(subscribe, getRecoveryUrl, getRecoveryUrl);
}
