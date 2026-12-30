// Síntesis de voz con comprobación de voz francesa. Si falta, NO se lee con otra voz: se devuelve 'missing' para mostrar instrucciones.
import * as Speech from 'expo-speech';
import { Linking, Platform } from 'react-native';
import { voiceStatus, type VoiceStatus } from './tts-core';

let cached: { at: number; status: VoiceStatus } | null = null;
const TTL_AVAILABLE_MS = 10 * 60 * 1000;
const TTL_MISSING_MS = 15 * 1000; // si la persona instala la voz, se recomprueba enseguida

const nowMs = () => Date.now();

/** Solo para tests: olvida la comprobación anterior. */
export const resetVoiceCache = () => { cached = null; };

export async function frenchVoiceStatus(force = false): Promise<VoiceStatus> {
  const t = nowMs();
  if (!force && cached && t - cached.at < (cached.status === 'missing' ? TTL_MISSING_MS : TTL_AVAILABLE_MS)) return cached.status;
  let status: VoiceStatus;
  try { status = voiceStatus(await Speech.getAvailableVoicesAsync()); } catch { status = 'unknown'; }
  cached = { at: t, status };
  return status;
}

/** Lee `text` en francés. Devuelve 'missing' (sin hablar) si el dispositivo no tiene voz francesa. */
export async function speakFrenchChecked(text: string, opts: { rate?: number; onDone?: () => void; onStopped?: () => void; onError?: () => void } = {}): Promise<'spoken' | 'missing'> {
  if ((await frenchVoiceStatus()) === 'missing') return 'missing';
  Speech.stop();
  Speech.speak(text, { language: 'fr-FR', rate: opts.rate ?? 0.9, onDone: opts.onDone, onStopped: opts.onStopped, onError: opts.onError });
  return 'spoken';
}

/** Abre los ajustes de «salida de texto a voz» (Android) o los ajustes generales. */
export function openVoiceSettings(): void {
  if (Platform.OS === 'android') Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings().catch(() => {}));
  else Linking.openSettings().catch(() => {});
}
