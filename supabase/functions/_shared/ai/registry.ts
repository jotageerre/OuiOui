// Registro de funciones de IA que existen de verdad en OuiOui. Los límites, modelos y timeouts NO están aquí:
// viven en la tabla ai_features (server-side, cambiables sin build). Aquí solo el nombre y el tipo de llamada,
// para que una Edge Function no pueda pedir una función inexistente ni usar un adaptador equivocado.
export const AI_FEATURES = {
  evaluate_writing: 'llm',       // Écrire
  delf_writing: 'llm',           // DELF · Production écrite (misma corrección, cupo propio)
  carnet_correction: 'llm',      // Mon carnet
  speech_transcription: 'stt',   // Parler, Shadowing, DELF oral y Conversation por voz
  evaluate_speaking: 'llm',      // Parler (respuesta libre)
  delf_speaking: 'llm',          // DELF · Production orale
  conversation_turn: 'llm',      // Conversation
  scenario_conversation: 'llm',  // Conversation dentro de un escenario
  conversation_summary: 'llm',   // resumen final de una conversación
  practice_generation: 'llm',    // Pratiquer plus
  deck_generation: 'llm',        // mazo de vocabulario con IA
  topic_suggestion: 'llm',       // sugerencias de temas (caché compartida)
  tts_generation: 'tts',         // audio (xAI; sin clave = no configurado)
} as const;

export type AiFeature = keyof typeof AI_FEATURES;
export type AiKind = (typeof AI_FEATURES)[AiFeature];

export const isAiFeature = (f: unknown): f is AiFeature => typeof f === 'string' && Object.prototype.hasOwnProperty.call(AI_FEATURES, f);

/** request_id seguro para la idempotencia (mismo formato que acepta _ai_claim). */
export function requestId(...parts: (string | number)[]): string {
  return parts.map((p) => String(p).replace(/[^A-Za-z0-9_.-]/g, '')).join(':').slice(0, 100) || 'r';
}
