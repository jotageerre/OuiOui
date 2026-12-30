// Estadísticas de uso anónimas: analytics.track(evento, propiedades). Proveedor propio (RPC track_events en Supabase),
// desacoplado: cambiar de proveedor solo toca flush(). Sin identidad: el servidor no guarda usuario ni dispositivo.
// Se pueden desactivar (Perfil → Privacidad y datos). Nunca bloquea la app: si falla el envío, el lote se descarta.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { type EventName, type EventProps, sanitizeEvent, type CleanEvent } from './analytics-core';
import { supabase } from './supabase';

const OFF_KEY = 'ouioui:analytics:off';
const MAX_QUEUE = 100;
let enabled = true;
let loaded = false;
let queue: CleanEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** Lee la preferencia guardada (se llama al arrancar). */
export async function loadAnalyticsPreference(): Promise<boolean> {
  try {
    enabled = (await AsyncStorage.getItem(OFF_KEY)) !== '1';
  } catch {
    enabled = true;
  }
  loaded = true;
  return enabled;
}

export const isAnalyticsEnabled = () => enabled;

export async function setAnalyticsEnabled(on: boolean): Promise<void> {
  enabled = on;
  if (!on) queue = [];
  await AsyncStorage.setItem(OFF_KEY, on ? '0' : '1').catch(() => {});
}

/** Registra un evento (se envía por lotes). Lo que no cumple el esquema se descarta sin enviar nada. */
export function track<E extends EventName>(event: E, props?: EventProps<E>): void {
  if (loaded && !enabled) return;
  const clean = sanitizeEvent(event, (props ?? {}) as Record<string, unknown>);
  if (!clean) {
    if (__DEV__) console.warn('[analytics] evento descartado', event);
    return;
  }
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push(clean);
  if (queue.length >= 20) void flush();
  else if (!timer) timer = setTimeout(() => { timer = null; void flush(); }, 15_000);
}

/** Envía la cola si hay sesión (sin sesión se guarda en memoria hasta el login). */
export async function flush(): Promise<void> {
  if (!queue.length || !enabled) return;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const batch = queue.splice(0, 50);
    await supabase.rpc('track_events', {
      p_events: batch, p_platform: Platform.OS === 'web' ? 'web' : Platform.OS, p_version: Constants.expoConfig?.version ?? null,
    });
  } catch {
    // sin conexión o servidor caído: las estadísticas no son importantes; no se reintenta en bucle
  }
}
