// Tipos y valores por nivel de las actividades de expresión libre (sin dependencias: lo importan expression.ts y expression-scenes.ts).
import type { Level } from '../lib/types.ts';

export type ExpressionKind = 'image' | 'opinion';
export type QuestionType = 'visible' | 'hypothesis' | 'opinion';

export interface ImageInfo {
  /** Clave en expression-images.ts (fichero de imagen empaquetado). */
  asset: string;
  alt_es: string;
  /** De dónde sale la imagen y con qué licencia se distribuye con OuiOui. */
  provenance: string;
  license: string;
}

export interface ExpressionActivity {
  /** Identificador estable (el historial y las estadísticas lo referencian: no se renombra). */
  id: string;
  kind: ExpressionKind;
  level: Level;
  category: string;
  title_fr: string;
  title_es: string;
  image: ImageInfo | null;
  /** Descripción visual verificada contra la imagen REAL (la IA no ve la imagen). null hasta que haya imagen. */
  scene_description: string | null;
  topic_fr: string | null;
  /** Elementos observables verificados. */
  observable: { id: string; label_fr: string; label_es: string }[];
  questions: { fr: string; es: string; type: QuestionType }[];
  vocab: { fr: string; es: string }[];
  grammar_goals: string[];
  instructions_fr: string;
  instructions_es: string;
  min_words: number;
  rec_words: number;
  max_words: number;
  example_response: string;
}

/** Valores orientativos por nivel (configurables en cada actividad). */
export const LEVEL_TARGETS: Record<Level, { min: number; rec: number; max: number }> = {
  A2: { min: 30, rec: 50, max: 140 },
  B1: { min: 60, rec: 100, max: 240 },
  B2: { min: 100, rec: 150, max: 340 },
  C1: { min: 150, rec: 220, max: 460 },
};

