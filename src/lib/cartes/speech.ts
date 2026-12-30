// Reconocimiento de voz CONTINUO del dispositivo para Cartes express (iOS SFSpeechRecognizer / Android SpeechRecognizer).
// NO es «grabar y mandar a Whisper»: el reconocedor del sistema emite resultados provisionales mientras se habla.
// Nunca se importa expo-speech-recognition directamente (su entrada exige el módulo nativo y rompería Expo Go):
// se pide con requireOptionalNativeModule, que en Expo Go devuelve null → el modo oral no se ofrece.
// No se guarda audio. Si el dispositivo lo permite, se exige reconocimiento EN EL DISPOSITIVO (el audio no sale).
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef } from 'react';
import type { ExpoSpeechRecognitionModuleType } from 'expo-speech-recognition/build/ExpoSpeechRecognitionModule.types';
import type { VoiceError } from './voice-flow';
import { voiceMetrics } from './voice-metrics-dev';

const Native: ExpoSpeechRecognitionModuleType | null = (() => {
  try { return requireOptionalNativeModule<ExpoSpeechRecognitionModuleType>('ExpoSpeechRecognition'); } catch { return null; }
})();

/** ¿Hay reconocimiento nativo en esta build? (Expo Go: no). */
export const CONTINUOUS_STT_AVAILABLE = !!Native;

export interface SpeechResult {
  hypotheses: { transcript: string; confidence: number | null }[];
  isFinal: boolean;
}

const mapError = (code: string): VoiceError => {
  switch (code) {
    case 'not-allowed': return 'not-allowed';
    case 'service-not-allowed': return 'service-not-allowed';
    case 'no-speech': return 'no-speech';
    case 'network': return 'network';
    case 'audio-capture': return 'audio-capture';
    case 'language-not-supported': return 'unavailable';
    default: return 'unknown';
  }
};

/** Cuánto esperar antes de relanzar el reconocedor tras terminar/fallar (evita bucles rápidos). */
const RESTART_DELAY_MS = 250;
const MAX_FAST_FAILURES = 4;

/**
 * Mantiene el reconocedor escuchando mientras `active` sea true, y lo REINICIA limpio cada vez que cambia `resetKey`
 * (cambio de tarjeta o reanudación): los resultados del reconocimiento anterior se descartan, así que una
 * transcripción tardía de la tarjeta previa no puede validar la siguiente.
 * Al pasar `active` a false (salir de la pantalla, segundo plano, pausa, fin) el micrófono se detiene.
 */
export function useContinuousSpeech(opts: {
  active: boolean;
  resetKey: number;
  /** `key` = el `resetKey` con el que se lanzó ESTA escucha: el llamante lo contrasta con el turno vigente. */
  onResult: (r: SpeechResult, key: number) => void;
  onError: (e: VoiceError, key: number) => void;
}) {
  const cb = useRef(opts);
  useEffect(() => { cb.current = opts; });
  const { active, resetKey } = opts;

  useEffect(() => {
    if (!Native || !active) return;
    const native = Native;
    const myKey = resetKey;
    let disposed = false;
    let accepting = false;
    let running = false;
    let fastFailures = 0;
    let lastStart = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const start = async () => {
      if (disposed || running) return;
      try {
        const perm = await native.requestPermissionsAsync();
        if (disposed) return;
        if (!perm.granted) return cb.current.onError('not-allowed', myKey);
        if (!native.isRecognitionAvailable()) return cb.current.onError('service-not-allowed', myKey);
        running = true;
        lastStart = Date.now();
        let onDevice = false;
        try { onDevice = native.supportsOnDeviceRecognition(); } catch { /* sin soporte */ }
        voiceMetrics.mark('recognition_restart', myKey);
        native.start({
          lang: 'fr-FR',
          interimResults: true,
          continuous: true,
          maxAlternatives: 3,
          requiresOnDeviceRecognition: onDevice,
          addsPunctuation: false,
        });
      } catch {
        running = false;
        cb.current.onError('unknown', myKey);
      }
    };

    const scheduleRestart = () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(start, RESTART_DELAY_MS);
    };

    const subs = [
      native.addListener('start', () => { accepting = true; voiceMetrics.mark('listen_start', myKey); }),
      native.addListener('speechstart', () => { if (accepting) voiceMetrics.mark('speech_start', myKey); }),
      native.addListener('speechend', () => { if (accepting) voiceMetrics.mark('speech_end', myKey); }),
      native.addListener('result', (e) => {
        if (!accepting || disposed) return;
        const hyps = (e.results ?? [])
          .filter((r) => r.transcript.trim())
          // confianza: -1 = no disponible; 0 en parciales → desconocida
          .map((r) => ({ transcript: r.transcript, confidence: r.confidence > 0 ? r.confidence : null }));
        if (hyps.length) voiceMetrics.mark(e.isFinal ? 'final' : 'partial', myKey);
        if (hyps.length) cb.current.onResult({ hypotheses: hyps, isFinal: !!e.isFinal }, myKey);
      }),
      native.addListener('error', (e) => {
        if (disposed) return;
        running = false;
        accepting = false;
        if (e.error === 'aborted') return;
        // «no-speech» es normal con micrófono abierto: se relanza sin molestar
        if (e.error === 'no-speech') return scheduleRestart();
        fastFailures = Date.now() - lastStart < 1500 ? fastFailures + 1 : 0;
        if (fastFailures >= MAX_FAST_FAILURES) return cb.current.onError(mapError(e.error), myKey);
        cb.current.onError(mapError(e.error), myKey);
        scheduleRestart();
      }),
      // El reconocedor termina solo tras un silencio (sobre todo Android): se relanza mientras siga activo
      native.addListener('end', () => {
        running = false;
        accepting = false;
        scheduleRestart();
      }),
    ];

    start();

    return () => {
      disposed = true;
      accepting = false;
      if (timer) clearTimeout(timer);
      subs.forEach((s) => s.remove());
      try { native.abort(); } catch { /* ya parado */ }
    };
  }, [active, resetKey]);
}
