// Máquina de estados del modo oral de Cartes express (pura, sin módulo nativo).
//
// ready → listening → processing → (correct | incorrect | uncertain) → transitioning → listening …
//   · paused: micrófono detenido, sin perder la tarjeta actual
//   · completed: no queda ninguna tarjeta
//   · error: fallo recuperable del reconocedor (permiso, servicio, red); se puede reintentar o pasar a escribir
//
// La protección contra transcripciones obsoletas es doble: cada escucha pertenece a un `turn` (el del motor de la
// sesión) y los resultados llevan ese `turn`; si no coincide con el vigente, se descartan.
import { bestOfHypotheses, type CardAnswerSpec, type ValidationResult } from './validate.ts';

export type VoicePhase =
  | 'ready' | 'listening' | 'processing' | 'correct' | 'incorrect' | 'uncertain'
  | 'transitioning' | 'paused' | 'completed' | 'error';

export interface VoiceFlowState {
  phase: VoicePhase;
  /** Turno de tarjeta al que pertenece lo que se está escuchando. */
  turn: number;
  /** Transcripción visible (provisional o final) de la tarjeta actual. */
  transcript: string;
  /** Última hipótesis provisional y cuántas veces seguidas se ha repetido (para fiarse de una hipótesis estable). */
  lastInterim: string;
  stableCount: number;
  error: VoiceError | null;
  /** Instante (ms) del primer texto de esta tarjeta y de la validación: base de la medición de latencia. */
  firstResultAt: number | null;
}

export type VoiceError = 'not-allowed' | 'service-not-allowed' | 'no-speech' | 'network' | 'audio-capture' | 'unavailable' | 'unknown';

export const RECOVERABLE: ReadonlySet<VoiceError> = new Set<VoiceError>(['no-speech', 'network', 'audio-capture', 'unknown']);

export const initialVoiceFlow = (turn: number): VoiceFlowState => ({
  phase: 'ready', turn, transcript: '', lastInterim: '', stableCount: 0, error: null, firstResultAt: null,
});

/** Cuántas veces seguidas debe repetirse una hipótesis provisional ACEPTABLE para dar la tarjeta por buena sin esperar al final. */
export const STABLE_INTERIM_HITS = 2;

export type VoiceEvent =
  | { type: 'start'; turn: number }
  | { type: 'result'; turn: number; hypotheses: { transcript: string; confidence?: number | null }[]; isFinal: boolean; now: number }
  | { type: 'error'; turn: number; error: VoiceError }
  | { type: 'new_card'; turn: number }
  | { type: 'pause' }
  | { type: 'resume'; turn: number }
  | { type: 'complete' }
  | { type: 'stop' };

export interface VoiceOutcome {
  state: VoiceFlowState;
  /** Si no es null, el motor de sesión debe recibir esta respuesta (una sola vez por turno). */
  submit: { turn: number; result: ValidationResult; transcript: string } | null;
}

export function voiceStep(s: VoiceFlowState, e: VoiceEvent, spec: CardAnswerSpec | null): VoiceOutcome {
  const keep = (state: VoiceFlowState): VoiceOutcome => ({ state, submit: null });
  switch (e.type) {
    case 'start':
      return s.phase === 'ready' || s.phase === 'error' || s.phase === 'uncertain' || s.phase === 'paused'
        ? keep({ ...s, phase: 'listening', turn: e.turn, error: null })
        : keep(s);
    case 'new_card':
      return s.phase === 'completed' || s.phase === 'paused' ? keep(s) : keep({ ...initialVoiceFlow(e.turn), phase: 'listening' });
    case 'pause':
      return s.phase === 'completed' ? keep(s) : keep({ ...s, phase: 'paused' });
    case 'resume':
      return s.phase === 'paused' ? keep({ ...initialVoiceFlow(e.turn), phase: 'listening' }) : keep(s);
    case 'complete':
      return keep({ ...s, phase: 'completed' });
    case 'stop':
      return s.phase === 'completed' ? keep(s) : keep({ ...s, phase: 'ready' });
    case 'error': {
      if (e.turn !== s.turn) return keep(s);
      return keep({ ...s, phase: 'error', error: e.error });
    }
    case 'result': {
      if (e.turn !== s.turn) return keep(s); // transcripción de otra tarjeta: descartada
      if (s.phase !== 'listening' && s.phase !== 'processing' && s.phase !== 'uncertain') return keep(s);
      if (!spec || !e.hypotheses.length) return keep(s);
      const best = bestOfHypotheses(e.hypotheses, spec);
      if (!best) return keep(s);
      const text = e.hypotheses[0].transcript;
      const base: VoiceFlowState = { ...s, transcript: text, firstResultAt: s.firstResultAt ?? e.now };

      if (!e.isFinal) {
        // Provisional: solo se acepta una hipótesis aceptable y ESTABLE. Nunca se falla en provisional.
        const same = text === s.lastInterim;
        const stable = best.result.accepted ? (same ? s.stableCount + 1 : 1) : 0;
        const next = { ...base, phase: 'processing' as const, lastInterim: text, stableCount: stable };
        if (best.result.accepted && stable >= STABLE_INTERIM_HITS) {
          return { state: { ...next, phase: 'correct', transcript: best.transcript }, submit: { turn: s.turn, result: best.result, transcript: best.transcript } };
        }
        return keep(next);
      }

      // Final
      if (best.result.accepted) {
        return { state: { ...base, phase: 'correct', transcript: best.transcript }, submit: { turn: s.turn, result: best.result, transcript: best.transcript } };
      }
      if (best.result.verdict === 'uncertain') return keep({ ...base, phase: 'uncertain' });
      return { state: { ...base, phase: 'incorrect' }, submit: { turn: s.turn, result: best.result, transcript: text } };
    }
  }
}

/** Latencia (ms) entre el primer resultado de la tarjeta y la validación. null si falta alguno de los dos. */
export const latencyMs = (firstResultAt: number | null, validatedAt: number): number | null =>
  firstResultAt == null ? null : Math.max(0, validatedAt - firstResultAt);
