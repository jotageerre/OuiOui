// Motor de conjugación determinista. Entrada: un VerbDef verificado. Salida: celdas con las partes resaltables
// (raíz, terminación, auxiliar, participio, irregularidad) y el texto final con elisiones y concordancias.
import { foldAccents } from '../cartes/normalize.ts';
import type { Cell, Gender, Part, PartRole, TenseId, VerbDef } from './types.ts';
import { VERBS } from './verbs.ts';

export const PERSONS = ['je', 'tu', 'il', 'nous', 'vous', 'ils'] as const;
export const PERSON_LABELS = ['Je', 'Tu', 'Il/Elle/On', 'Nous', 'Vous', 'Ils/Elles'] as const;
const SUBJ_LABELS = ['Que je', 'Que tu', "Qu'il/elle/on", 'Que nous', 'Que vous', "Qu'ils/elles"] as const;
const IMP_LABELS = ['(tu)', '(nous)', '(vous)'] as const;
const REFLEXIVE = ['me', 'te', 'se', 'nous', 'vous', 'se'] as const;

export const TENSES: readonly TenseId[] = [
  'present', 'imparfait', 'passe_compose', 'plus_que_parfait', 'futur_simple', 'futur_proche', 'futur_anterieur',
  'conditionnel_present', 'conditionnel_passe', 'subjonctif_present', 'subjonctif_passe', 'imperatif', 'passe_recent', 'passe_simple',
];

export const TENSE_NAMES: Record<TenseId, string> = {
  present: 'Présent', imparfait: 'Imparfait', passe_compose: 'Passé composé', plus_que_parfait: 'Plus-que-parfait',
  futur_simple: 'Futur simple', futur_proche: 'Futur proche', futur_anterieur: 'Futur antérieur',
  conditionnel_present: 'Conditionnel présent', conditionnel_passe: 'Conditionnel passé', subjonctif_present: 'Subjonctif présent',
  subjonctif_passe: 'Subjonctif passé', imperatif: 'Impératif', passe_recent: 'Passé récent', passe_simple: 'Passé simple',
};

const END_PS = { a: ['ai', 'as', 'a', 'âmes', 'âtes', 'èrent'], i: ['is', 'is', 'it', 'îmes', 'îtes', 'irent'], u: ['us', 'us', 'ut', 'ûmes', 'ûtes', 'urent'], in: ['ins', 'ins', 'int', 'înmes', 'întes', 'inrent'] } as const;

const END_IMPF = ['ais', 'ais', 'ait', 'ions', 'iez', 'aient'] as const;
const END_FUT = ['ai', 'as', 'a', 'ons', 'ez', 'ont'] as const;
const END_ER = ['e', 'es', 'e', 'ons', 'ez', 'ent'] as const;
const END_IR2 = ['is', 'is', 'it', 'issons', 'issez', 'issent'] as const;
const END_RE = ['s', 's', '', 'ons', 'ez', 'ent'] as const;
const END_SUBJ = ['e', 'es', 'e', 'ions', 'iez', 'ent'] as const;

const byInf = new Map(VERBS.map((v) => [v.inf, v]));
const AVOIR = byInf.get('avoir')!;
const ETRE = byInf.get('être')!;
const ALLER = byInf.get('aller')!;
const VENIR = byInf.get('venir')!;

export interface ConjugateOptions {
  /** Auxiliar a usar en verbos con dos posibilidades (sortir, monter…). Por defecto «être» en los «both». */
  aux?: 'avoir' | 'etre';
  /** Género para la concordancia con «être»; «neutral» escribe «allé(e)». */
  gender?: Gender;
  negative?: boolean;
  question?: 'est-ce-que' | 'inversion';
}

// ------------------------------------------------------------------------------------------ utilidades
const VOWEL = /^[aeiouyéèêëàâîïôûùüœh]/i;
const ELIDED: Record<string, string> = { je: "j'", me: "m'", te: "t'", se: "s'", ne: "n'", que: "qu'", de: "d'" };

const p = (t: string, role: PartRole = 'plain', extra: Partial<Part> = {}): Part => ({ t, role, ...extra });

/** Une las partes con espacios, elisiones y guiones pegados; devuelve trozos con su rol (para resaltar). */
export function partsToTokens(parts: readonly Part[]): { text: string; role: PartRole }[] {
  const list = parts.filter((x) => x.t !== '');
  const out: { text: string; role: PartRole }[] = [];
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const next = list[i + 1];
    // Un trozo (raíz + terminación) forma una palabra: no se separa por espacios
    const joinsNext = !!next && next.role === 'ending' && cur.role !== 'pron';
    if (cur.elide && next && VOWEL.test(next.t) && ELIDED[cur.t]) { out.push({ text: ELIDED[cur.t], role: cur.role }); continue; }
    out.push({ text: cur.t + (next && !next.glue && !joinsNext ? ' ' : ''), role: cur.role });
  }
  return out;
}

export function renderParts(parts: readonly Part[]): string {
  return partsToTokens(parts).map((x) => x.text).join('');
}

const endsWithAny = (s: string, set: string) => set.includes(s.slice(-1));

function splitEnding(form: string, ending: string, stemRole: PartRole): Part[] {
  if (ending && form.endsWith(ending)) return [p(form.slice(0, -ending.length), stemRole), p(ending, 'ending')];
  return [p(form, stemRole)];
}

function presentParts(v: VerbDef, i: number, subjunctive: boolean): Part[] {
  const form = subjunctive ? v.subj[i] : v.pres[i];
  if (v.pattern === 'irrégulier') return [p(form, 'irregular')];
  const stemRole: PartRole = v.irregularStem ? 'irregular' : 'stem';
  const ending = subjunctive
    ? (v.pattern.startsWith('-ir') ? ['e', 'es', 'e', 'ions', 'iez', 'ent'][i] : END_SUBJ[i])
    : v.pattern.startsWith('-er') ? END_ER[i] : v.pattern.startsWith('-ir') ? END_IR2[i] : END_RE[i];
  return splitEnding(form, ending, stemRole);
}

function stemEndingParts(stem: string, ending: string, irregular: boolean): Part[] {
  return [p(stem, irregular ? 'irregular' : 'stem'), p(ending, 'ending')];
}

function imperfectParts(v: VerbDef, i: number): Part[] {
  const stem = i === 3 || i === 4 ? v.impf.weak : v.impf.strong;
  return stemEndingParts(stem, END_IMPF[i], v.irregularStem && v.pattern === 'irrégulier');
}

function futureParts(v: VerbDef, i: number, conditional: boolean): Part[] {
  const irregular = v.irregularStem && (v.pattern === 'irrégulier' || v.fut !== v.inf.replace(/^se |^s'/, ''));
  return stemEndingParts(v.fut, conditional ? END_IMPF[i] : END_FUT[i], !v.regular && irregular && v.fut !== v.base);
}

/** Forma simple de una conjugación (sin pronombres) como partes. */
function psParts(v: VerbDef, i: number): Part[] {
  const ps = v.ps;
  if (!ps) return [p(`${v.base}?`, 'plain')];
  const end = END_PS[ps.kind][i];
  let stem = ps.stem;
  if (ps.kind === 'a' && /^[aâ]/.test(end)) {
    if (v.pattern.includes('-ger')) stem += 'e';          // mangeai, mangeâmes (la «e» conserva el sonido suave)
    if (v.pattern.includes('-cer')) stem = stem.replace(/c$/, 'ç'); // commençai, commençâmes
  }
  return stemEndingParts(stem, end, v.pattern === 'irrégulier');
}

function simpleParts(v: VerbDef, tense: 'present' | 'imparfait' | 'futur_simple' | 'conditionnel_present' | 'subjonctif_present' | 'passe_simple', i: number): Part[] {
  switch (tense) {
    case 'passe_simple': return psParts(v, i);
    case 'present': return presentParts(v, i, false);
    case 'imparfait': return imperfectParts(v, i);
    case 'futur_simple': return futureParts(v, i, false);
    case 'conditionnel_present': return futureParts(v, i, true);
    case 'subjonctif_present': return presentParts(v, i, true);
  }
}

function chosenAux(v: VerbDef, o: ConjugateOptions): 'avoir' | 'etre' {
  if (v.pronominal) return 'etre';
  if (v.aux === 'both') return o.aux ?? 'etre';
  return v.aux;
}

function agree(pp: string, i: number, gender: Gender): string {
  const plural = i >= 3;
  const fem = gender === 'f';
  const neutral = gender === 'neutral';
  const noS = /[sx]$/.test(pp);
  let out = pp;
  if (neutral) out += '(e)';
  else if (fem) out += 'e';
  if (plural && !(noS && !fem && !neutral)) out += neutral ? 's' : 's';
  return out;
}

// ------------------------------------------------------------------------------------------ frase estructurada
interface Sentence {
  que: boolean;
  subj: string;
  /** Pronombre reflexivo delante del verbo finito (tiempos simples y compuestos). */
  refl: string | null;
  fin: Part[];
  after: Part[];
  /** Persona 0–5 (para la inversión). */
  i: number;
}

function buildSentence(v: VerbDef, tense: TenseId, i: number, o: ConjugateOptions): Sentence | null {
  if (v.impersonal && i !== 2) return null;
  const gender = o.gender ?? 'neutral';
  const base: Pick<Sentence, 'subj' | 'i' | 'que'> = { subj: PERSONS[i], i, que: tense === 'subjonctif_present' || tense === 'subjonctif_passe' };
  const refl = v.pronominal ? REFLEXIVE[i] : null;
  const auxV = chosenAux(v, o) === 'avoir' ? AVOIR : ETRE;
  const compound = (auxTense: 'present' | 'imparfait' | 'futur_simple' | 'conditionnel_present' | 'subjonctif_present'): Sentence => {
    const auxParts = simpleParts(auxV, auxTense, i).map((x) => (x.role === 'ending' || x.role === 'plain' ? x : { ...x, role: 'aux' as const }));
    const ppText = auxV === ETRE ? agree(v.pp, i, gender) : v.pp;
    return { ...base, refl, fin: auxParts, after: [p(ppText, 'pp')] };
  };
  switch (tense) {
    case 'present': case 'imparfait': case 'futur_simple': case 'conditionnel_present': case 'subjonctif_present': case 'passe_simple':
      return { ...base, refl, fin: simpleParts(v, tense, i), after: [] };
    case 'passe_compose': return compound('present');
    case 'plus_que_parfait': return compound('imparfait');
    case 'futur_anterieur': return compound('futur_simple');
    case 'conditionnel_passe': return compound('conditionnel_present');
    case 'subjonctif_passe': return compound('subjonctif_present');
    case 'futur_proche':
      return { ...base, refl: null, fin: presentParts(ALLER, i, false).map((x) => ({ ...x, role: 'aux' as const })), after: infinitiveParts(v, i) };
    case 'passe_recent':
      return { ...base, refl: null, fin: presentParts(VENIR, i, false).map((x) => ({ ...x, role: 'aux' as const })), after: [p('de', 'plain', { elide: true }), ...infinitiveParts(v, i)] };
    case 'imperatif': return null;
  }
}

function infinitiveParts(v: VerbDef, i: number): Part[] {
  return [...(v.pronominal ? [p(REFLEXIVE[i], 'pron', { elide: true })] : []), p(v.base, 'plain')];
}

const PRON_ROLE = (t: string, extra: Partial<Part> = {}) => p(t, 'pron', extra);

function affirmativeParts(s: Sentence): Part[] {
  return [
    ...(s.que ? [PRON_ROLE('que', { elide: true })] : []),
    PRON_ROLE(s.subj, s.subj === 'je' ? { elide: true } : {}),
    ...(s.refl ? [PRON_ROLE(s.refl, { elide: true })] : []),
    ...s.fin, ...s.after,
  ];
}

function negativeParts(s: Sentence): Part[] {
  return [
    ...(s.que ? [PRON_ROLE('que', { elide: true })] : []),
    PRON_ROLE(s.subj, s.subj === 'je' ? { elide: true } : {}),
    p('ne', 'plain', { elide: true }),
    ...(s.refl ? [PRON_ROLE(s.refl, { elide: true })] : []),
    ...s.fin, p('pas'), ...s.after,
  ];
}

function questionParts(s: Sentence, style: 'est-ce-que' | 'inversion'): Part[] {
  if (style === 'est-ce-que' || s.i === 0 || s.que) {
    return [p('est-ce', 'plain'), p('que', 'plain', { elide: true }), PRON_ROLE(s.subj, s.subj === 'je' ? { elide: true } : {}),
      ...(s.refl ? [PRON_ROLE(s.refl, { elide: true })] : []), ...s.fin, ...s.after];
  }
  const lastFin = s.fin[s.fin.length - 1];
  const needsT = s.i === 2 && /[aeé]$/.test(lastFin.t);
  return [
    ...(s.refl ? [PRON_ROLE(s.refl, { elide: true })] : []),
    ...s.fin,
    p('-', 'plain', { glue: true }), ...(needsT ? [p('t-', 'plain', { glue: true })] : []),
    p(s.subj, 'pron', { glue: true }),
    ...s.after,
  ];
}

// ------------------------------------------------------------------------------------------ API pública
function imperativeForms(v: VerbDef): [string, string, string] {
  if (v.imp) return [...v.imp] as [string, string, string];
  const tuForm = v.pres[1].endsWith('es') ? v.pres[1].slice(0, -1) : v.pres[1];
  return [tuForm, v.pres[3], v.pres[4]];
}

function imperativeCells(v: VerbDef, o: ConjugateOptions): Cell[] {
  if (v.impersonal || !v.pres[3]) return [];
  const forms = imperativeForms(v);
  const refl = ['toi', 'nous', 'vous'];
  const reflPre = ['te', 'nous', 'vous'];
  return forms.map((form, k) => {
    const verbParts: Part[] = [p(form, v.pattern === 'irrégulier' ? 'irregular' : 'plain')];
    let parts: Part[];
    if (o.negative) {
      parts = [p('ne', 'plain', { elide: true }), ...(v.pronominal ? [PRON_ROLE(reflPre[k], { elide: true })] : []), ...verbParts, p('pas')];
    } else {
      parts = v.pronominal ? [...verbParts, p('-', 'plain', { glue: true }), p(refl[k], 'pron', { glue: true })] : verbParts;
    }
    return { label: IMP_LABELS[k], parts, text: renderParts(parts) };
  });
}

/** Una tabla de conjugación: 6 celdas (3 en imperativo, 1 en verbos impersonales). */
export function conjugate(v: VerbDef, tense: TenseId, o: ConjugateOptions = {}): Cell[] {
  if (tense === 'imperatif') return imperativeCells(v, o);
  const out: Cell[] = [];
  for (let i = 0; i < 6; i++) {
    const s = buildSentence(v, tense, i, o);
    if (!s) continue;
    const parts = o.question ? questionParts(s, o.question) : o.negative ? negativeParts(s) : affirmativeParts(s);
    const label = s.que ? SUBJ_LABELS[i] : PERSON_LABELS[i];
    out.push({ label, parts, text: renderParts(parts) + (o.question ? ' ?' : '') });
  }
  return out;
}

/** Texto plano de una persona concreta (para ejercicios y validación). */
export function formOf(v: VerbDef, tense: TenseId, person: number, o: ConjugateOptions = {}): string | null {
  const cells = conjugate(v, tense, o);
  if (tense === 'imperatif') return cells[person]?.text ?? null;
  const label = (tense.startsWith('subjonctif') ? SUBJ_LABELS : PERSON_LABELS)[person];
  return cells.find((c) => c.label === label)?.text ?? null;
}

export const supportedAux = (v: VerbDef): ('avoir' | 'etre')[] => (v.aux === 'both' ? ['etre', 'avoir'] : [v.aux]);

// ------------------------------------------------------------------------------------------ búsqueda
const norm = (s: string) => foldAccents(s.toLowerCase().trim().replace(/[’‘´`]/g, "'").replace(/\s+/g, ' '));

/** Busca un verbo por infinitivo (sin acentos ni mayúsculas). null si no está soportado: NO se inventan conjugaciones. */
export function findVerb(query: string): VerbDef | null {
  const q = norm(query);
  if (!q) return null;
  const qBase = q.replace(/^se |^s'/, '');
  const pronominalQuery = qBase !== q;
  const exact = VERBS.filter((v) => norm(v.inf) === q);
  if (exact.length) return exact[0];
  const sameBase = VERBS.filter((v) => norm(v.base) === qBase);
  if (!sameBase.length) return null;
  return (pronominalQuery ? sameBase.find((v) => v.pronominal) : sameBase.find((v) => !v.pronominal)) ?? sameBase[0];
}

export function suggestVerbs(query: string, limit = 8): VerbDef[] {
  const q = norm(query).replace(/^se |^s'/, '');
  if (!q) return [];
  const starts = VERBS.filter((v) => norm(v.base).startsWith(q));
  const contains = VERBS.filter((v) => !norm(v.base).startsWith(q) && norm(v.base).includes(q));
  return [...starts, ...contains].slice(0, limit);
}

export { endsWithAny };
