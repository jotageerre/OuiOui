// Grabador de latencia de voz SOLO EN DESARROLLO. En compilaciones de producción `__DEV__` es false: el grabador queda
// desactivado (todas las marcas son no-ops) y no se escribe nada en los logs. Logs: solo números de turno y milisegundos.
import { createRecorder } from './voice-metrics';

const DEV = typeof __DEV__ !== 'undefined' && __DEV__;
export const voiceMetrics = createRecorder(DEV, () => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

/** Escribe el informe en el log (filtrar con `adb logcat -s ReactNativeJS | findstr VOICEMETRICS`). No hace nada en producción. */
export function flushVoiceMetrics(reason: string): void {
  if (!DEV) return;
  const r = voiceMetrics.report();
  if (!r.samples) return;
  // eslint-disable-next-line no-console
  console.log('[VOICEMETRICS]', JSON.stringify({ reason, samples: r.samples, summary: r.summary, turns: r.turns }));
}
