// Saldo de usos de IA del alumno, compartido por todas las pantallas (un solo estado, una sola lectura).
// Se refresca al abrir una pantalla de IA y después de cada llamada a una función de IA (ver lib/ai.ts).
import { useEffect, useSyncExternalStore } from 'react';
import { type AiCredits, creditsStale, parseAiCredits } from './ai-credits-core';
import { supabase } from './supabase';

let credits: AiCredits | null = null;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
let authWatched = false;
const listeners = new Set<() => void>();

/** Último saldo conocido (para la lógica que no es un componente, p. ej. esperar la confirmación de un anuncio). */
export const getAiCredits = (): AiCredits | null => credits;

const emit = () => listeners.forEach((l) => l());

function watchAuth() {
  if (authWatched) return;
  authWatched = true;
  // El saldo es de una persona: al cerrar sesión no puede quedar a la vista de la siguiente
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { credits = null; fetchedAt = 0; emit(); }
  });
}

/** Lee el saldo del servidor. Nunca lanza: sin conexión o sin sesión el contador simplemente no se actualiza. */
export function refreshAiCredits(): Promise<void> {
  watchAuth();
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const { data, error } = await supabase.rpc('get_my_ai_credits');
      if (!error) {
        const parsed = parseAiCredits(data);
        if (parsed) { credits = parsed; fetchedAt = Date.now(); emit(); }
      }
    } catch {
      // sin red: se conserva el último saldo conocido
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function useAiCredits(): AiCredits | null {
  const value = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => credits,
    () => null,
  );
  useEffect(() => {
    if (creditsStale(credits, fetchedAt, Date.now())) void refreshAiCredits();
  }, []);
  return value;
}
