// Voz francesa del dispositivo (lógica pura). Nunca se lee un texto francés con una voz de otro idioma.
export interface VoiceLike { language?: string | null }

/** ¿Hay al menos una voz francesa (fr, fr-FR, fr_CA…)? */
export const hasFrenchVoice = (voices: readonly VoiceLike[]): boolean => voices.some((v) => /^fr([-_]|$)/i.test(String(v.language ?? '')));

/** Resultado de comprobar la voz: 'unknown' = el sistema no permite listarlas (se deja que el sistema decida con language fr-FR). */
export type VoiceStatus = 'available' | 'missing' | 'unknown';

export function voiceStatus(voices: readonly VoiceLike[] | null): VoiceStatus {
  if (voices === null) return 'unknown';
  if (voices.length === 0) return 'unknown'; // algunos motores devuelven lista vacía hasta inicializarse: no concluir que falta
  return hasFrenchVoice(voices) ? 'available' : 'missing';
}
