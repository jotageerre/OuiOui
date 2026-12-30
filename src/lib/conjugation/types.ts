// Tipos del conjugador. Todo es determinista: las formas salen de reglas y datos verificados, nunca de una IA.
export type Aux = 'avoir' | 'etre' | 'both';

export interface VerbDef {
  /** Infinitivo tal y como se muestra: «parler», «se lever». */
  inf: string;
  /** Infinitivo sin «se»/«s'»: se usa para buscar y para el futur proche / passé récent. */
  base: string;
  es: string;
  group: 1 | 2 | 3;
  aux: Aux;
  pronominal: boolean;
  /** Solo existe la 3.ª persona del singular («il faut», «il pleut»). */
  impersonal: boolean;
  regular: boolean;
  /** Etiqueta del patrón: «-er», «-er (-ger)», «-ir (finissons)», «-re», «irrégulier»… */
  pattern: string;
  /** Presente: 6 formas sin pronombre. Un impersonal solo rellena la 3.ª. */
  pres: readonly string[];
  /** Raíz del imparfait para je/tu/il/ils y para nous/vous (difieren en -ger y -cer). */
  impf: { strong: string; weak: string };
  /** Raíz del futur y del conditionnel (termina en «r»): «parler», «ir», «serr»… */
  fut: string;
  /** Subjonctif presente: 6 formas sin «que». */
  subj: readonly string[];
  pp: string;
  pr: string;
  /** Imperativo (tu, nous, vous) si no sigue la regla general. */
  imp?: readonly [string, string, string];
  /** Passé simple: raíz + tipo de terminaciones (a: -ai/-as/-a/-âmes/-âtes/-èrent · i · u · in). */
  ps?: { stem: string; kind: 'a' | 'i' | 'u' | 'in' };
  /** Marca los tiempos en los que la raíz es irregular (para resaltarla). */
  irregularStem: boolean;
  example?: { fr: string; es: string };
  /** Errores típicos de hispanohablantes con este verbo. */
  mistakes?: readonly string[];
  /** Notas de uso (auxiliar, excepciones ortográficas…). */
  notes?: readonly string[];
}

export type TenseId =
  | 'present' | 'imparfait' | 'passe_compose' | 'plus_que_parfait' | 'futur_simple' | 'futur_proche'
  | 'futur_anterieur' | 'conditionnel_present' | 'conditionnel_passe' | 'subjonctif_present'
  | 'subjonctif_passe' | 'imperatif' | 'passe_recent' | 'passe_simple';

export type PartRole = 'stem' | 'ending' | 'aux' | 'pp' | 'irregular' | 'pron' | 'plain';

export interface Part {
  t: string;
  role: PartRole;
  /** Se elide ante vocal o h muda (je → j', me → m', ne → n', que → qu'). */
  elide?: boolean;
  /** Se pega al elemento anterior y al siguiente sin espacios (guion de la inversión: «a-t-il»). */
  glue?: boolean;
}

export interface Cell {
  /** Etiqueta de la persona: «Je», «Il/Elle/On»… («Que je» en subjuntivo). */
  label: string;
  /** Forma completa con pronombres y elisiones. */
  text: string;
  parts: Part[];
}

export type Gender = 'm' | 'f' | 'neutral';
