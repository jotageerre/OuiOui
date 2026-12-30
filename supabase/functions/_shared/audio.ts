// Validación de grabaciones subidas por la app (tamaño, tipo y extensión).
// La duración real no se puede medir sin decodificar: el tamaño máximo la acota
// (expo-audio HIGH_QUALITY ≈ 128 kbps → 4 MB ≈ 4 min) y la transcripción la confirma.
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const MIN_AUDIO_BYTES = 1024;
export const MAX_AUDIO_SECONDS = 180;

const MIME_OK = new Set([
  'audio/m4a', 'audio/x-m4a', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/mp3',
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/webm', 'audio/ogg', 'audio/3gpp',
]);
const EXT_OK = /\.(m4a|mp4|aac|mp3|wav|webm|ogg|3gp)$/i;

export type AudioCheck = { ok: true } | { ok: false; code: 'invalid_params' | 'payload_too_large'; message: string };

export function checkAudio(file: File): AudioCheck {
  if (file.size < MIN_AUDIO_BYTES) return { ok: false, code: 'invalid_params', message: 'Grabación vacía o demasiado corta' };
  if (file.size > MAX_AUDIO_BYTES) return { ok: false, code: 'payload_too_large', message: 'La grabación es demasiado larga' };
  const type = (file.type || '').toLowerCase().split(';')[0].trim();
  // Algunos móviles no envían el tipo: entonces manda la extensión
  const typeOk = MIME_OK.has(type) || ((type === '' || type === 'application/octet-stream') && EXT_OK.test(file.name || ''));
  if (!typeOk) return { ok: false, code: 'invalid_params', message: 'Formato de audio no admitido' };
  return { ok: true };
}
