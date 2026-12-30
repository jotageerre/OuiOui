// Transcripción EN VIVO experimental (iteración 11) — lógica pura.
// Solo se activa con EXPO_PUBLIC_ENABLE_LIVE_STT=1 Y en una development build que incluya el módulo nativo
// (expo-speech-recognition). En Expo Go el módulo no existe: todo sigue igual que antes.
// El texto en vivo es PROVISIONAL (solo para ver cuánto llevas): la corrección y las evidencias usan siempre la
// transcripción final de Whisper, que se etiqueta «Transcription finale».
import { countWords } from './words.ts';

export type LiveSttState = 'off' | 'unavailable' | 'on';

/** El flag de entorno (texto) → activado o no. Solo «1» o «true» lo activan. */
export function liveSttFlag(value: string | undefined | null): boolean {
  return value === '1' || value?.toLowerCase() === 'true';
}

/** off: flag apagado · unavailable: flag encendido pero sin módulo nativo (Expo Go) · on: se puede usar. */
export function liveSttState(flag: boolean, nativePresent: boolean): LiveSttState {
  if (!flag) return 'off';
  return nativePresent ? 'on' : 'unavailable';
}

/** Une los fragmentos ya cerrados por el reconocedor con el fragmento en curso. */
export function joinTranscript(finals: string[], interim: string): string {
  return [...finals, interim].map((x) => x.trim()).filter(Boolean).join(' ');
}

/** Palabras del texto provisional (misma regla que el recuento final). */
export const provisionalWords = (text: string) => countWords(text);
