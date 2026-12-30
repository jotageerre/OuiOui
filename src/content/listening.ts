// Escuchas de OuiOui: guiones ORIGINALES que la app lee con la voz francesa del dispositivo (sin red, sin coste, sin
// audios de terceros). Como el guion es nuestro, todas las preguntas pueden comprobarse contra el texto: no se pregunta
// nunca por un audio que no se haya podido verificar.
import type { Level } from '../lib/types.ts';
import type { ReadingQuestion } from './alaune.ts';
import { LISTENING_A2 } from './listening/a2.ts';
import { LISTENING_B1 } from './listening/b1.ts';
import { LISTENING_B2 } from './listening/b2.ts';
import { LISTENING_C1 } from './listening/c1.ts';

export interface ListeningActivity {
  id: string;
  level: Level;
  topic: string;
  /** Formato del guion: aviso, mensaje, monólogo… (no hay locutores reales). */
  format: 'annonce' | 'message' | 'monologue' | 'chronique';
  title_fr: string;
  title_es: string;
  /** Texto que se lee en voz alta. Se muestra solo después de responder (o al pedir la transcripción). */
  script_fr: string;
  vocab: { fr: string; es: string }[];
  questions: ReadingQuestion[];
}

export const LISTENING: readonly ListeningActivity[] = [...LISTENING_A2, ...LISTENING_B1, ...LISTENING_B2, ...LISTENING_C1];

export const listeningById = (id: string) => LISTENING.find((l) => l.id === id);
