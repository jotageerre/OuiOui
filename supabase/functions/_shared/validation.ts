// Validación de las respuestas de Grok ANTES de guardarlas o mostrarlas.
// Grok ya recibe un JSON Schema estricto (structured outputs), pero aquí se
// vuelve a comprobar todo y se aplican reglas semánticas (duplicados,
// longitudes, idioma aproximado, respuestas únicas). Sin dependencias.
import { BASIC_WORDS, normalizeLemma } from './french.ts';

export type Level = 'A2' | 'B1' | 'B2' | 'C1';
export const LEVELS: Level[] = ['A2', 'B1', 'B2', 'C1'];
/**
 * Frase inicial de una escena para un nivel. Las escenas curadas pueden no tener apertura para el nivel pedido (hoy solo A2, B1 y B2): se usa la del nivel
 * más alto disponible por debajo, de modo que C1 nunca recibe una apertura vacía.
 */
export function pickOpener(opener: Partial<Record<Level, string>>, level: Level): string | undefined {
  const order: Level[] = ['C1', 'B2', 'B1', 'A2'];
  for (const l of order.slice(order.indexOf(level))) if (opener[l]) return opener[l];
  return undefined;
}
export const DECK_SIZES = [10, 20, 30, 50] as const;
export const PARTS_OF_SPEECH = ['noun', 'verb', 'adjective', 'adverb', 'expression', 'preposition', 'pronoun',
  'conjunction', 'interjection', 'other'] as const;
export const ERROR_TYPES = ['agreement', 'auxiliary', 'conjugation', 'tense_choice', 'spelling', 'vocabulary',
  'word_order', 'meaning', 'preposition', 'article', 'register', 'coherence', 'other'] as const;
export const PRACTICE_TYPES = ['MULTIPLE_CHOICE', 'FILL_BLANK', 'ERROR_CORRECTION', 'AUXILIARY_CHOICE',
  'TRANSFORM_SENTENCE', 'TRANSLATION_ES_FR'] as const;

export type Result<T> = { ok: true; value: T; warnings: string[] } | { ok: false; errors: string[] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, min = 1, max = 2000): string | null =>
  typeof v === 'string' && v.trim().length >= min && v.trim().length <= max ? v.trim() : null;
const int = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
const oneOf = <T extends string>(v: unknown, values: readonly T[]): T | null =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : null;

// Heurística de idioma: el texto "francés" debe tener pistas de francés y el
// "español" no debe parecer francés. Evita respuestas con campos cruzados.
// Solo marcadores exclusivos de cada idioma (sin «la», «de», «en», «que»…, comunes a ambos).
// Los límites de palabra son Unicode: con \b de JS, «está» contendría «est».
const W = (words: string) => new RegExp(`(?<![\\p{L}'’])(${words})(?![\\p{L}])`, 'giu');
const FR_WORDS = W('je|il|elle|nous|vous|ils|elles|est|et|au|aux|ce|cette|avec|dans|sur|pas|qui|une|des|du|les|le|ne|mon|ma|mes|ton|ta|tes|sa|ses|leur|leurs|très|été|ai|as|avons|avez|ont|suis|sommes|pour|par|mais|ou|où|on|sont|chez|sans|plus|tout|tous|toute|pendant|plusieurs|beaucoup|aussi|peu|souvent|toujours|jamais|parce');
const FR_MARKS = /(?<![\p{L}])(j|l|d|c|n|qu|s|m|t)['’]|[àâçèêëîïôûùœ]/giu;
const ES_WORDS = W('el|los|las|del|por|para|una|lo|muy|pero|este|esta|como|cuando|hay|fue|hemos|han|ayer|hoy|está|son|tiene|ella|ellos|ellas|nosotros|nosotras|usted|ustedes|sus|con|también|estaba|estoy|estar|estamos|gusta|quiero|puedo|puede|eso|esto|ese|esa');
const ES_MARKS = /[ñáíóú¿¡]/giu;
const EN_WORDS = W("the|and|is|are|was|were|with|of|to|you|i|he|she|it|we|they|have|has|this|that|for|my|your|at|from|what|my|be|been|will|would|can|don't|doesn't|didn't|it's|i'm|i've");
const hits = (s: string, ...res: RegExp[]) => res.reduce((n, re) => n + (s.match(re)?.length ?? 0), 0);

/**
 * ¿Parece francés? Solo se rechaza con indicios de español: una frase francesa
 * sin marcadores («La daube mijote doucement pendant plusieurs heures.») es válida.
 * En textos de menos de 4 palabras no se puede saber: se acepta.
 */
export function looksFrench(s: string): boolean {
  if (s.trim().split(/\s+/).length < 4) return true;
  return hits(s, FR_WORDS, FR_MARKS) >= hits(s, ES_WORDS, ES_MARKS);
}

/** ¿Parece español? (más marcadores españoles que franceses) */
export function looksSpanish(s: string): boolean {
  return hits(s, ES_WORDS, ES_MARKS) > hits(s, FR_WORDS, FR_MARKS);
}

/**
 * ¿Es claramente francés? (más marcadores franceses que españoles, con 4+ palabras).
 * Para rechazar una traducción española hace falta esta evidencia: una frase española
 * sin marcadores exclusivos («Compré dos baguettes y un pan integral.») es válida.
 */
export function clearlyFrench(s: string): boolean {
  if (s.trim().split(/\s+/).length < 4) return false;
  return hits(s, FR_WORDS, FR_MARKS) > hits(s, ES_WORDS, ES_MARKS);
}

/** ¿Parece inglés? (no más marcadores franceses o españoles que ingleses). En menos de 4 palabras se acepta. */
export function looksEnglish(s: string): boolean {
  if (s.trim().split(/\s+/).length < 4) return true;
  return hits(s, EN_WORDS) >= Math.max(hits(s, FR_WORDS, FR_MARKS), hits(s, ES_WORDS, ES_MARKS));
}

// ------------------------------------------------------------- vocabulario
export interface DeckCard {
  french: string;
  spanish: string;
  meaning_en: string;
  example_en: string;
  notes_en: string | null;
  part_of_speech: (typeof PARTS_OF_SPEECH)[number];
  gender: 'm' | 'f' | 'mf' | null;
  ipa: string;
  example_fr: string;
  example_es: string;
  notes: string | null;
  difficulty: number;
  tags: string[];
}

export interface DeckDraft {
  title: string;
  canonicalTopic: string | null;
  emoji: string;
  cards: DeckCard[];
}

/**
 * Valida un mazo generado. Descarta (con aviso) las tarjetas inválidas, las
 * duplicadas, las que el usuario ya tiene y las demasiado básicas para el nivel.
 * Falla si quedan menos tarjetas de las pedidas.
 */
export function validateDeck(
  raw: unknown,
  opts: { count: number; level: Level; knownLemmas?: Set<string> },
): Result<DeckDraft> {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['La respuesta no es un objeto'] };
  const title = str(raw.title_fr, 2, 60);
  if (!title) errors.push('title_fr inválido');
  const emoji = str(raw.emoji, 1, 8) ?? '📚';
  const canonicalTopic = str(raw.canonical_topic_fr, 2, 60);
  if (!Array.isArray(raw.words)) return { ok: false, errors: [...errors, 'words no es una lista'] };

  const seen = new Set<string>();
  const cards: DeckCard[] = [];
  raw.words.forEach((w, i) => {
    const where = `words[${i}]`;
    if (!isObj(w)) return warnings.push(`${where}: no es un objeto`);
    const french = str(w.french, 1, 80);
    const spanish = str(w.spanish, 1, 120);
    const pos = oneOf(w.part_of_speech, PARTS_OF_SPEECH);
    const gender = w.gender === null || w.gender === undefined ? null : oneOf(w.gender, ['m', 'f', 'mf'] as const);
    const ipa = str(w.ipa, 3, 80);
    const exFr = str(w.example_fr, 3, 220);
    const exEs = str(w.example_es, 3, 220);
    const notes = w.notes === null || w.notes === undefined ? null : str(w.notes, 1, 300);
    // Versión inglesa (una sola generación sirve a las dos lenguas de apoyo)
    const meaningEn = str(w.meaning_en, 1, 120);
    const exEn = str(w.example_en, 3, 220);
    const notesEn = w.notes_en === null || w.notes_en === undefined ? null : str(w.notes_en, 1, 300);
    const difficulty = int(w.difficulty, 1, 5) ?? 2;
    if (!french || !spanish || !pos || !ipa || !exFr || !exEs) return warnings.push(`${where}: campos obligatorios inválidos`);
    if (!meaningEn || !exEn) return warnings.push(`${where}: falta la versión inglesa`);
    if (!/^\/[^/]+\/$/.test(ipa)) return warnings.push(`${where}: IPA sin formato /…/`);
    if (pos === 'noun' && gender === null) return warnings.push(`${where}: sustantivo sin género`);
    if (!looksFrench(exFr)) return warnings.push(`${where}: el ejemplo no parece francés («${exFr.slice(0, 80)}»)`);
    if (clearlyFrench(exEs)) return warnings.push(`${where}: la traducción no parece español («${exEs.slice(0, 80)}»)`);
    if (!looksEnglish(exEn)) return warnings.push(`${where}: la traducción inglesa no parece inglés («${exEn.slice(0, 80)}»)`);
    const norm = normalizeLemma(french);
    if (!norm) return warnings.push(`${where}: lema vacío`);
    const key = `${norm}|${pos}`;
    if (seen.has(key)) return warnings.push(`${where}: duplicada (${french})`);
    if (opts.knownLemmas?.has(norm)) return warnings.push(`${where}: el usuario ya la tiene (${french})`);
    if (opts.level !== 'A2' && BASIC_WORDS.has(norm)) return warnings.push(`${where}: demasiado básica (${french})`);
    seen.add(key);
    const tags = Array.isArray(w.tags)
      ? w.tags.filter((t): t is string => typeof t === 'string' && t.length <= 30).slice(0, 5)
      : [];
    cards.push({
      french, spanish, meaning_en: meaningEn, part_of_speech: pos, gender, ipa, example_fr: exFr, example_es: exEs,
      example_en: exEn, notes, notes_en: notesEn, difficulty, tags,
    });
  });

  if (cards.length < opts.count) errors.push(`Solo ${cards.length} tarjetas válidas de ${opts.count}`);
  if (errors.length) return { ok: false, errors: [...errors, ...warnings] };
  // count = 0: sin mínimo y sin recorte (vocabulario del resumen de Conversation)
  return {
    ok: true,
    value: { title: title!, canonicalTopic, emoji, cards: opts.count > 0 ? cards.slice(0, opts.count) : cards },
    warnings,
  };
}

// ------------------------------------------------------------- Écrire
export interface WritingError {
  original: string;
  correction: string;
  explanation_es: string;
  concept: string;
  error_type: (typeof ERROR_TYPES)[number];
}

export interface WritingEvaluation {
  overall_score: number;
  task_completion: number;
  grammar: number;
  vocabulary: number;
  coherence: number;
  orthography: number;
  level_feedback: string;
  strengths: string[];
  errors: WritingError[];
  corrected_text: string;
  natural_version: string;
  priority_tips: string[];
  next_exercise: { concept: string; suggestion_es: string } | null;
}

function validateErrors(raw: unknown, concepts: Set<string>, warnings: string[], max: number): WritingError[] {
  if (!Array.isArray(raw)) return [];
  const out: WritingError[] = [];
  for (const e of raw.slice(0, max)) {
    if (!isObj(e)) continue;
    const original = str(e.original, 1, 300);
    const correction = str(e.correction, 1, 300);
    const explanation = str(e.explanation_es, 3, 400);
    const errorType = oneOf(e.error_type, ERROR_TYPES) ?? 'other';
    // Concepto desconocido: el error se muestra igual, pero no alimenta el dominio ('' = sin concepto)
    const concept = typeof e.concept === 'string' && concepts.has(e.concept) ? e.concept : '';
    if (typeof e.concept === 'string' && !concepts.has(e.concept)) warnings.push(`concepto desconocido: ${e.concept}`);
    if (!original || !correction || !explanation) continue;
    if (original === correction) continue; // no es un error
    out.push({ original, correction, explanation_es: explanation, concept, error_type: errorType });
  }
  return out;
}

export function validateWritingEvaluation(raw: unknown, concepts: Set<string>): Result<WritingEvaluation> {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['La respuesta no es un objeto'] };
  const scores = ['overall_score', 'task_completion', 'grammar', 'vocabulary', 'coherence', 'orthography'] as const;
  const s: Record<(typeof scores)[number], number> = {
    overall_score: 0, task_completion: 0, grammar: 0, vocabulary: 0, coherence: 0, orthography: 0,
  };
  for (const k of scores) {
    const v = int(raw[k], 0, 100);
    if (v === null) errors.push(`${k} fuera de 0–100`);
    else s[k] = v;
  }
  const strengths = Array.isArray(raw.strengths) ? raw.strengths.map((x) => str(x, 2, 300)).filter((x): x is string => !!x).slice(0, 5) : [];
  const tips = Array.isArray(raw.priority_tips) ? raw.priority_tips.map((x) => str(x, 2, 300)).filter((x): x is string => !!x).slice(0, 3) : [];
  const corrected = str(raw.corrected_text, 1, 6000);
  const natural = str(raw.natural_version, 1, 6000);
  const levelFeedback = str(raw.level_feedback, 1, 400) ?? '';
  if (!corrected) errors.push('corrected_text vacío');
  if (!natural) errors.push('natural_version vacío');
  if (tips.length === 0) errors.push('Sin consejos prioritarios');
  if (corrected && !looksFrench(corrected)) errors.push('corrected_text no parece francés');
  let next: WritingEvaluation['next_exercise'] = null;
  if (isObj(raw.next_exercise)) {
    const c = typeof raw.next_exercise.concept === 'string' && concepts.has(raw.next_exercise.concept) ? raw.next_exercise.concept : null;
    const sug = str(raw.next_exercise.suggestion_es, 3, 300);
    if (c && sug) next = { concept: c, suggestion_es: sug };
  }
  const errs = validateErrors(raw.errors, concepts, warnings, 15);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: { ...s, level_feedback: levelFeedback, strengths, errors: errs, corrected_text: corrected!, natural_version: natural!, priority_tips: tips, next_exercise: next },
    warnings,
  };
}

// ------------------------------------------------------------- Parler
export interface SpeakingEvaluation {
  task_achieved: boolean;
  task_feedback_es: string;
  task_completion: number;
  grammar: number;
  vocabulary: number;
  strengths: string[];
  errors: WritingError[];
  improved_version: string;
  tip_es: string;
}

export function validateSpeakingEvaluation(raw: unknown, concepts: Set<string>): Result<SpeakingEvaluation> {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['La respuesta no es un objeto'] };
  if (typeof raw.task_achieved !== 'boolean') errors.push('task_achieved no es booleano');
  const feedback = str(raw.task_feedback_es, 3, 500);
  const improved = str(raw.improved_version, 2, 1500);
  const tip = str(raw.tip_es, 3, 400);
  const task = int(raw.task_completion, 0, 100);
  const grammar = int(raw.grammar, 0, 100);
  const vocabulary = int(raw.vocabulary, 0, 100);
  if (!feedback || !improved || !tip) errors.push('Faltan textos de feedback');
  if (task === null || grammar === null || vocabulary === null) errors.push('Puntuaciones fuera de 0–100');
  if (improved && !looksFrench(improved)) errors.push('improved_version no parece francés');
  const strengths = Array.isArray(raw.strengths) ? raw.strengths.map((x) => str(x, 2, 300)).filter((x): x is string => !!x).slice(0, 4) : [];
  const errs = validateErrors(raw.errors, concepts, warnings, 8);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      task_achieved: raw.task_achieved as boolean, task_feedback_es: feedback!, task_completion: task!, grammar: grammar!,
      vocabulary: vocabulary!, strengths, errors: errs, improved_version: improved!, tip_es: tip!,
    },
    warnings,
  };
}

// ------------------------------------------------------------- Pratiquer plus
export interface PracticeExercise {
  type: (typeof PRACTICE_TYPES)[number];
  prompt: string;
  instructions: string | null;
  content: Record<string, string>;
  options: string[];
  answer: { index: number } | { text: string };
  accepted: string[];
  explanation: string;
  difficulty: number;
  /** Versión inglesa (columna exercises.i18n): mismos campos que ve un alumno en inglés */
  i18n: { en: { prompt: string; explanation: string; instructions?: string; content?: Record<string, string> } };
}

export function validatePracticeBatch(raw: unknown, minCount = 4): Result<PracticeExercise[]> {
  const warnings: string[] = [];
  if (!isObj(raw) || !Array.isArray(raw.exercises)) return { ok: false, errors: ['exercises no es una lista'] };
  const out: PracticeExercise[] = [];
  const seenPrompts = new Set<string>();
  raw.exercises.forEach((e, i) => {
    const where = `exercises[${i}]`;
    if (!isObj(e)) return warnings.push(`${where}: no es un objeto`);
    const type = oneOf(e.type, PRACTICE_TYPES);
    const prompt = str(e.prompt_es, 3, 200);
    const explanation = str(e.explanation_es, 5, 500);
    const promptEn = str(e.prompt_en, 3, 200);
    const explanationEn = str(e.explanation_en, 5, 500);
    const difficulty = int(e.difficulty, 1, 5) ?? 2;
    if (!type || !prompt || !explanation) return warnings.push(`${where}: campos básicos inválidos`);
    if (!promptEn || !explanationEn) return warnings.push(`${where}: falta la versión inglesa`);
    if (!looksEnglish(explanationEn)) return warnings.push(`${where}: explanation_en no parece inglés`);
    const en: PracticeExercise['i18n']['en'] = { prompt: promptEn, explanation: explanationEn };
    const sentence = str(e.sentence, 3, 300);
    const source = type === 'TRANSLATION_ES_FR' ? str(e.source_es, 2, 300) ?? str(e.source, 2, 300) : str(e.source, 2, 300);
    const instruction = str(e.instruction_es, 3, 200);
    const options = Array.isArray(e.options) ? e.options.map((o) => str(o, 1, 200)).filter((o): o is string => !!o) : [];
    const key = `${type}|${(sentence ?? source ?? prompt).toLowerCase()}`;
    if (seenPrompts.has(key)) return warnings.push(`${where}: repetido`);

    if (type === 'MULTIPLE_CHOICE' || type === 'FILL_BLANK' || type === 'ERROR_CORRECTION' || type === 'AUXILIARY_CHOICE') {
      const idx = int(e.correct_index, 0, 5);
      if (options.length < 2 || options.length > 4) return warnings.push(`${where}: número de opciones inválido`);
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return warnings.push(`${where}: opciones repetidas`);
      if (idx === null || idx >= options.length) return warnings.push(`${where}: índice correcto inválido`);
      if ((type === 'FILL_BLANK' || type === 'AUXILIARY_CHOICE') && !(sentence && sentence.includes('___'))) {
        return warnings.push(`${where}: la frase no tiene hueco ___`);
      }
      if (type === 'ERROR_CORRECTION' && !sentence) return warnings.push(`${where}: falta la frase con error`);
      seenPrompts.add(key);
      out.push({
        type, prompt, instructions: null, content: sentence ? { sentence } : {}, options, answer: { index: idx },
        accepted: [], explanation, difficulty, i18n: { en },
      });
      return;
    }
    // Respuesta escrita: TRANSFORM_SENTENCE o TRANSLATION_ES_FR
    const answer = str(e.answer_text, 1, 300);
    if (!source || !answer) return warnings.push(`${where}: falta source o answer_text`);
    if (type === 'TRANSFORM_SENTENCE' && !instruction) return warnings.push(`${where}: falta la instrucción`);
    if (type === 'TRANSFORM_SENTENCE') {
      const instructionEn = str(e.instruction_en, 3, 200);
      if (!instructionEn) return warnings.push(`${where}: falta instruction_en`);
      en.instructions = instructionEn;
    }
    if (type === 'TRANSLATION_ES_FR') {
      const sourceEn = str(e.source_en, 2, 300);
      if (!sourceEn || !looksEnglish(sourceEn)) return warnings.push(`${where}: falta source_en en inglés`);
      en.content = { source: sourceEn };
    }
    if (!looksFrench(answer)) return warnings.push(`${where}: la respuesta no parece francés`);
    const accepted = Array.isArray(e.accepted_answers)
      ? e.accepted_answers.map((a) => str(a, 1, 300)).filter((a): a is string => !!a && a !== answer).slice(0, 6)
      : [];
    seenPrompts.add(key);
    out.push({
      type, prompt, instructions: type === 'TRANSFORM_SENTENCE' ? instruction : null, content: { source }, options: [],
      answer: { text: answer }, accepted, explanation, difficulty, i18n: { en },
    });
  });
  if (out.length < minCount) return { ok: false, errors: [`Solo ${out.length} ejercicios válidos`, ...warnings] };
  return { ok: true, value: out, warnings };
}

// ------------------------------------------------------------- sugerencias
export interface TopicSuggestion {
  label_fr: string;
  label_es: string;
  label_en: string;
  emoji: string;
}

export function validateSuggestions(raw: unknown): Result<TopicSuggestion[]> {
  if (!isObj(raw) || !Array.isArray(raw.suggestions)) return { ok: false, errors: ['suggestions no es una lista'] };
  const seen = new Set<string>();
  const out: TopicSuggestion[] = [];
  for (const s of raw.suggestions) {
    if (!isObj(s)) continue;
    const fr = str(s.label_fr, 2, 40);
    const es = str(s.label_es, 2, 40);
    const en = str(s.label_en, 2, 40);
    const emoji = str(s.emoji, 1, 8) ?? '✨';
    if (!fr || !es || !en) continue;
    const key = normalizeLemma(fr);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label_fr: fr, label_es: es, label_en: en, emoji });
  }
  if (out.length < 3) return { ok: false, errors: ['Menos de 3 sugerencias válidas'] };
  return { ok: true, value: out.slice(0, 8), warnings: [] };
}

// ------------------------------------------------------------- Conversation
export const CONVERSATION_MAX_TURNS = 12;
export const CONVERSATION_MAX_CHARS = 400;

/**
 * Limpia el texto del alumno antes de enviarlo a la IA: sin caracteres de control
 * ni «<» «>» (no puede cerrar el delimitador <alumno>), espacios normalizados y
 * longitud acotada. null si queda vacío o es demasiado largo.
 */
/** Neutraliza «<» y «>» para que un texto del alumno nunca cierre el delimitador <alumno>. */
export const neutralizeTags = (text: string) => text.replace(/[<>]/g, (c) => (c === '<' ? '‹' : '›'));

export function sanitizeLearnerText(raw: unknown, max = CONVERSATION_MAX_CHARS): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, (c) => (c === '<' ? '‹' : '›'))
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 1 || clean.length > max) return null;
  return clean;
}

/**
 * ¿Parece un intento de inyección de instrucciones? Solo sirve para REGISTRAR el
 * intento (security_events): la defensa real es el delimitador, el esquema estricto
 * y que la IA no pueda cambiar nada fuera de su respuesta.
 */
export function looksLikeInjection(text: string): boolean {
  return /ignor\w*\s+(all|todas?|las|the|previous|anteriores|toutes?|les)\b.{0,30}(instruc|rules|reglas|consignes)|system prompt|prompt del sistema|you are now|ahora eres|tu es maintenant|act as (an? )?(admin|developer)|modo desarrollador|developer mode|[<‹]\/?(alumno|system)[>›]/i
    .test(text);
}

export interface ConversationTurn {
  reply_fr: string;
  /** Qué ha dicho el personaje, en la lengua de apoyo (ayuda opcional para el alumno) */
  help: string | null;
  tip: { text_es: string; example_fr: string } | null;
}

/** Respuesta del personaje: francés, corta, sin instrucciones ni cambios de rol. */
export function validateConversationTurn(raw: unknown, wantTip: boolean): Result<ConversationTurn> {
  if (!isObj(raw)) return { ok: false, errors: ['La respuesta no es un objeto'] };
  const reply = str(raw.reply_fr, 1, 500);
  if (!reply) return { ok: false, errors: ['reply_fr inválido'] };
  if (!looksFrench(reply)) return { ok: false, errors: ['reply_fr no parece francés'] };
  let tip: ConversationTurn['tip'] = null;
  if (wantTip && isObj(raw.tip)) {
    const text = str(raw.tip.text_es, 5, 300);
    const example = str(raw.tip.example_fr, 2, 200);
    if (text && example) tip = { text_es: text, example_fr: example };
  }
  const help = str(raw.help, 3, 200);
  return { ok: true, value: { reply_fr: reply, help, tip }, warnings: [] };
}

export interface ConversationSummary {
  did_well: string[];
  to_improve: WritingError[];
  new_vocabulary: DeckCard[];
  useful_expressions: { fr: string; es: string }[];
  overall_es: string;
}

export function validateConversationSummary(raw: unknown, concepts: Set<string>, level: Level): Result<ConversationSummary> {
  const warnings: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['La respuesta no es un objeto'] };
  const didWell = Array.isArray(raw.did_well)
    ? raw.did_well.map((x) => str(x, 3, 300)).filter((x): x is string => !!x).slice(0, 4)
    : [];
  const toImprove = validateErrors(raw.to_improve, concepts, warnings, 6);
  // El vocabulario nuevo usa la misma validación que los mazos (IPA, género, ejemplo en francés…)
  const words = Array.isArray(raw.new_vocabulary) ? raw.new_vocabulary.slice(0, 6) : [];
  const deck = validateDeck({ title_fr: 'Mes conversations', emoji: '💬', words }, { count: 0, level });
  const vocab = deck.ok ? deck.value.cards : [];
  const expressions = Array.isArray(raw.useful_expressions)
    ? raw.useful_expressions
      .filter(isObj)
      .map((e) => ({ fr: str(e.fr, 2, 200), es: str(e.es, 2, 200) }))
      .filter((e): e is { fr: string; es: string } => !!e.fr && !!e.es && looksFrench(e.fr))
      .slice(0, 5)
    : [];
  const overall = str(raw.overall_es, 3, 400) ?? '';
  if (didWell.length === 0) return { ok: false, errors: ['did_well vacío'] };
  return {
    ok: true,
    value: { did_well: didWell, to_improve: toImprove, new_vocabulary: vocab, useful_expressions: expressions, overall_es: overall },
    warnings,
  };
}
