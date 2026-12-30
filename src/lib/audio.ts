// Disponibilidad de audios, generación bajo demanda (Edge Function generate-audio)
// y reproducción rápida de palabras y frases francesas.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { supabase } from './supabase';
import { blockSfxFor, unblockSfx } from './sound';
import { speechDurationMs } from './sound-core';

export interface AudioRef {
  // exercises · audio_exercises · palabra o ejemplo de una tarjeta de vocabulario
  kind: 'exercise' | 'legacy' | 'card_word' | 'card_example';
  id: number;
}

// Si el backend responde que no hay TTS configurado, no se vuelve a preguntar en esta sesión de la app
let ttsUnavailable = false;
const pending = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string>(); // audios ya generados en esta sesión

/** Comprueba que una URL de audio existe (las URLs de Storage de archivos inexistentes devuelven 400). */
export async function isUrlReachable(url: string, timeoutMs = 8000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pide al backend el MP3 de un audio. Lo genera con la voz de xAI la primera
 * vez y después lo reutiliza. Devuelve null si no es posible (sin conexión,
 * sin clave de TTS configurada…), y entonces se usa la voz del dispositivo.
 */
export function requestGeneratedAudio(ref: AudioRef): Promise<string | null> {
  const key = `${ref.kind}:${ref.id}`;
  const done = resolved.get(key);
  if (done) return Promise.resolve(done);
  if (ttsUnavailable) return Promise.resolve(null);
  const existing = pending.get(key);
  if (existing) return existing;

  const request = (async () => {
    const { data, error } = await supabase.functions.invoke<{ url?: string }>('generate-audio', { body: { ...ref } });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status === 503) ttsUnavailable = true;
      return null;
    }
    if (data?.url) resolved.set(key, data.url);
    return data?.url ?? null;
  })()
    .catch(() => null)
    .finally(() => pending.delete(key));

  pending.set(key, request);
  return request;
}

/** Divide un texto en frases para poder repetirlas una a una. */
export function splitSentences(text: string): string[] {
  return (text.match(/[^.!?…]+[.!?…]*/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
}

// ---------------------------------------------------------------------
// Reproducción rápida (botones 🔊 de tarjetas, ejemplos, consignas)
// Un único reproductor compartido: tocar otro audio para el anterior.
// Orden: archivo ya guardado → generarlo (si hay TTS) → voz del dispositivo.
// Nunca se llama al TTS cada vez que se pulsa: los MP3 quedan en Storage.
// ---------------------------------------------------------------------
let player: AudioPlayer | null = null;
let modeSet = false;

export type PlaybackSource = 'file' | 'device';

export async function playFrench(text: string, opts: { url?: string | null; ref?: AudioRef; slow?: boolean } = {}): Promise<PlaybackSource> {
  stopFrench();
  blockSfxFor(speechDurationMs(text, opts.slow)); // los efectos no tapan el audio de aprendizaje
  if (!modeSet) {
    modeSet = true;
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }
  let url = opts.url ?? null;
  if (!url && opts.ref) url = await requestGeneratedAudio(opts.ref);
  if (url) {
    try {
      if (!player) player = createAudioPlayer(url);
      else player.replace(url);
      if (opts.slow) player.setPlaybackRate(0.75);
      else player.setPlaybackRate(1);
      player.play();
      return 'file';
    } catch {
      // si el archivo falla, se usa la voz del dispositivo
    }
  }
  Speech.speak(text, { language: 'fr-FR', rate: opts.slow ? 0.7 : 0.92 });
  return 'device';
}

export function stopFrench(): void {
  unblockSfx();
  Speech.stop();
  try {
    player?.pause();
  } catch {
    // reproductor ya liberado
  }
}
