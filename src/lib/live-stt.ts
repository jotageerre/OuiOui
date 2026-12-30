// Transcripción en vivo experimental: hook que escucha el reconocedor del dispositivo mientras se graba.
// NUNCA se importa expo-speech-recognition directamente (su entrada exige el módulo nativo y rompería Expo Go):
// se pide el módulo nativo con requireOptionalNativeModule, que en Expo Go devuelve null.
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import type { ExpoSpeechRecognitionModuleType } from 'expo-speech-recognition/build/ExpoSpeechRecognitionModule.types';
import { joinTranscript, liveSttFlag, liveSttState, provisionalWords } from './live-stt-core';

const FLAG = liveSttFlag(process.env.EXPO_PUBLIC_ENABLE_LIVE_STT);
const Native: ExpoSpeechRecognitionModuleType | null = FLAG
  ? (() => { try { return requireOptionalNativeModule<ExpoSpeechRecognitionModuleType>('ExpoSpeechRecognition'); } catch { return null; } })()
  : null;

/** Estado de la función en este dispositivo / build. */
export const LIVE_STT = liveSttState(FLAG, !!Native);

/**
 * Mientras `active`, texto provisional del reconocedor del dispositivo (francés). Si el dispositivo no puede
 * (permiso, micrófono ocupado por la grabación, servicio no disponible) se devuelve `error` y la app sigue igual.
 */
export function useLiveTranscript(active: boolean) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!Native || !active) return;
    const finals: string[] = [];
    let interim = '';
    const subs = [
      Native.addListener('result', (e) => {
        const t = e.results[0]?.transcript ?? '';
        if (e.isFinal) { finals.push(t); interim = ''; } else interim = t;
        setText(joinTranscript(finals, interim));
      }),
      Native.addListener('error', (e) => { if (e.error !== 'aborted') setError(e.error); }),
    ];
    let cancelled = false;
    (async () => {
      try {
        const perm = await Native.requestPermissionsAsync();
        if (cancelled) return;
        if (!perm.granted) return setError('not-allowed');
        if (!Native.isRecognitionAvailable()) return setError('service-not-allowed');
        // Grabación nueva: se empieza de cero
        setText('');
        setError(null);
        Native.start({ lang: 'fr-FR', interimResults: true, continuous: true });
      } catch {
        setError('start-failed');
      }
    })();
    return () => {
      cancelled = true;
      subs.forEach((s) => s.remove());
      try { Native.abort(); } catch { /* ya parado */ }
    };
  }, [active]);

  return { enabled: LIVE_STT === 'on', text, words: provisionalWords(text), error };
}
