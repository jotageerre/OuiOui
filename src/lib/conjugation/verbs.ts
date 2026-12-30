// Base de verbos del conjugador. Las formas se CONSTRUYEN con reglas (verbos regulares y familias) o con tablas
// verificadas (irregulares); nunca se piden a una IA. Un verbo que no esté aquí no se conjuga (no se inventa nada).
import type { Aux, VerbDef } from './types.ts';

type Six = readonly [string, string, string, string, string, string];
type Ex = { fr: string; es: string };

interface Opts {
  aux?: Aux;
  pronominal?: boolean;
  example?: Ex;
  mistakes?: string[];
  notes?: string[];
}

const mk = (d: Omit<VerbDef, 'base' | 'group' | 'regular' | 'irregularStem' | 'pronominal' | 'impersonal' | 'aux'> &
  Partial<Pick<VerbDef, 'group' | 'regular' | 'irregularStem' | 'impersonal'>> & Opts): VerbDef => {
  const pronominal = !!d.pronominal;
  const inf = d.inf;
  const base = inf.replace(/^s['’]|^se /, '');
  const { aux, ...rest } = d;
  return {
    group: 3, regular: false, irregularStem: true, impersonal: false,
    ...rest, aux: pronominal ? 'etre' : aux ?? 'avoir', pronominal, inf: pronominal ? inf : base, base,
  } as VerbDef;
};

const pronounced = (base: string) => (/^[aeiouyéèêàâîôûhœ]/i.test(base) ? `s'${base}` : `se ${base}`);

// ------------------------------------------------------------------------------------------ -er (regulares y con cambios)
type ErKind = 'plain' | 'ger' | 'cer' | 'yer' | 'e_er' | 'e_acute' | 'double';
const lastIndex = (s: string, ch: string) => s.lastIndexOf(ch);

export function er(inf: string, es: string, kind: ErKind = 'plain', o: Opts = {}): VerbDef {
  const stem = inf.slice(0, -2);
  let s = stem; // raíz fuerte (je/tu/il/ils)
  let w = stem; // raíz débil (nous/vous)
  let nous = `${stem}ons`;
  let impStrong = stem;
  let impWeak = stem;
  let fut = inf;
  let pattern = '-er';
  let pr = `${stem}ant`;
  const notes: string[] = [...(o.notes ?? [])];
  switch (kind) {
    case 'ger':
      nous = `${stem}eons`; impStrong = `${stem}e`; pr = `${stem}eant`; pattern = '-er (-ger)';
      notes.push('Delante de a/o se mantiene la «e» para conservar el sonido suave de la «g»: nous mangeons, je mangeais.');
      break;
    case 'cer':
      nous = `${stem.slice(0, -1)}çons`; impStrong = `${stem.slice(0, -1)}ç`; pr = `${stem.slice(0, -1)}çant`; pattern = '-er (-cer)';
      notes.push('Delante de a/o la «c» se escribe «ç» para conservar el sonido /s/: nous commençons, je commençais.');
      break;
    case 'yer': {
      s = `${stem.slice(0, -1)}i`; fut = `${s}er`; pattern = '-er (-yer)';
      notes.push('Delante de una «e» muda la «y» pasa a «i»: je paie, tu paies, il paie, ils paient (nous payons, vous payez).');
      break;
    }
    case 'e_er': {
      const i = lastIndex(stem, 'e');
      s = `${stem.slice(0, i)}è${stem.slice(i + 1)}`; fut = `${s}er`; pattern = '-er (e → è)';
      notes.push('Delante de una sílaba muda la «e» pasa a «è»: je lève, ils lèvent, je lèverai (nous levons, vous levez).');
      break;
    }
    case 'e_acute': {
      const i = lastIndex(stem, 'é');
      s = `${stem.slice(0, i)}è${stem.slice(i + 1)}`; pattern = '-er (é → è)';
      notes.push('En presente y subjuntivo la «é» pasa a «è» delante de una terminación muda: je préfère, ils préfèrent (nous préférons).');
      break;
    }
    case 'double': {
      s = `${stem}${stem.slice(-1)}`; fut = `${s}er`; pattern = '-er (consonante doble)';
      notes.push(`Delante de una «e» muda se dobla la «${stem.slice(-1)}»: j'${s}e, ils ${s}ent, j'${s}erai (nous ${stem}ons).`);
      break;
    }
  }
  const strongIrr = kind !== 'plain' && kind !== 'ger' && kind !== 'cer';
  const subj = [`${s}e`, `${s}es`, `${s}e`, `${w}ions`, `${w}iez`, `${s}ent`] as const;
  const pres = [`${s}e`, `${s}es`, `${s}e`, nous, `${w}ez`, `${s}ent`] as const;
  return mk({
    inf, es, group: 1, regular: kind === 'plain' || kind === 'ger' || kind === 'cer', irregularStem: strongIrr, pattern,
    pres, impf: { strong: impStrong, weak: impWeak }, fut, subj, pp: `${stem}é`,
    pr, ...o, notes, ps: { stem, kind: 'a' as const },
  });
}

function withPron(v: VerbDef, base: string): VerbDef {
  return { ...v, inf: pronounced(base), pronominal: true, aux: 'etre' };
}

// ------------------------------------------------------------------------------------------ -ir regular (finissons)
export function ir2(inf: string, es: string, o: Opts = {}): VerbDef {
  const s = inf.slice(0, -2);
  return mk({
    inf, es, group: 2, regular: true, irregularStem: false, pattern: '-ir (finissons)',
    pres: [`${s}is`, `${s}is`, `${s}it`, `${s}issons`, `${s}issez`, `${s}issent`],
    impf: { strong: `${s}iss`, weak: `${s}iss` }, fut: inf,
    subj: [`${s}isse`, `${s}isses`, `${s}isse`, `${s}issions`, `${s}issiez`, `${s}issent`],
    pp: `${s}i`, pr: `${s}issant`, ps: { stem: s, kind: 'i' as const }, ...o,
  });
}

// ------------------------------------------------------------------------------------------ -re regular (vendre)
export function re(inf: string, es: string, o: Opts = {}): VerbDef {
  const s = inf.slice(0, -2);
  return mk({
    inf, es, group: 3, regular: true, irregularStem: false, pattern: '-re (vendre)',
    pres: [`${s}s`, `${s}s`, s, `${s}ons`, `${s}ez`, `${s}ent`],
    impf: { strong: s, weak: s }, fut: inf.slice(0, -1),
    subj: [`${s}e`, `${s}es`, `${s}e`, `${s}ions`, `${s}iez`, `${s}ent`],
    pp: `${s}u`, pr: `${s}ant`, ps: { stem: s, kind: 'i' as const }, ...o,
  });
}

// ------------------------------------------------------------------------------------------ irregulares
interface Irr {
  inf: string; es: string; pres: Six; impf: string; fut: string; subj: Six; pp: string; pr: string;
  ps?: { stem: string; kind: 'a' | 'i' | 'u' | 'in' };
  aux?: Aux; imp?: readonly [string, string, string]; impersonal?: boolean; irregularStem?: boolean;
  example?: Ex; mistakes?: string[]; notes?: string[]; group?: 1 | 2 | 3;
}

function irr(d: Irr): VerbDef {
  return mk({
    inf: d.inf, es: d.es, aux: d.aux, pattern: 'irrégulier', pres: d.pres, impf: { strong: d.impf, weak: d.impf },
    fut: d.fut, subj: d.subj, pp: d.pp, pr: d.pr, imp: d.imp, ps: d.ps, impersonal: d.impersonal, group: d.group ?? 3,
    example: d.example, mistakes: d.mistakes, notes: d.notes, irregularStem: d.irregularStem ?? true,
  });
}

/** Familia: sustituye el prefijo inicial de TODAS las formas (prendre → comprendre, venir → revenir…). */
function family(base: VerbDef, oldPrefix: string, newPrefix: string, inf: string, es: string, o: Partial<Pick<VerbDef, 'aux' | 'example' | 'mistakes' | 'notes'>> = {}): VerbDef {
  const sw = (x: string) => (x.startsWith(oldPrefix) ? newPrefix + x.slice(oldPrefix.length) : x);
  const arr = (a: readonly string[]) => a.map(sw);
  return {
    ...base, inf, base: inf, es,
    pres: arr(base.pres), subj: arr(base.subj), impf: { strong: sw(base.impf.strong), weak: sw(base.impf.weak) },
    fut: sw(base.fut), pp: sw(base.pp), pr: sw(base.pr),
    ps: base.ps ? { ...base.ps, stem: sw(base.ps.stem) } : undefined,
    imp: base.imp ? (base.imp.map(sw) as unknown as [string, string, string]) : undefined,
    aux: o.aux ?? base.aux, example: o.example, mistakes: o.mistakes, notes: o.notes ?? base.notes,
  };
}

const ETRE = irr({
  inf: 'être', es: 'ser / estar', pres: ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'], impf: 'ét', fut: 'ser',
  subj: ['sois', 'sois', 'soit', 'soyons', 'soyez', 'soient'], ps: { stem: 'f', kind: 'u' }, pp: 'été', pr: 'étant', imp: ['sois', 'soyons', 'soyez'],
  example: { fr: 'Elle est contente de son travail.', es: 'Ella está contenta con su trabajo.' },
  mistakes: ['«Je suis eu» no existe: «être» se conjuga con «avoir» en el passé composé («j\'ai été»).', 'No confundas «es» (tu) con «est» (il): ambos suenan igual.'],
  notes: ['El imparfait usa la raíz «ét-»: j\'étais, nous étions.', 'Es el único verbo cuyo participio pasado (été) se forma con avoir.'],
});
const AVOIR = irr({
  inf: 'avoir', es: 'tener / haber', pres: ['ai', 'as', 'a', 'avons', 'avez', 'ont'], impf: 'av', fut: 'aur',
  subj: ['aie', 'aies', 'ait', 'ayons', 'ayez', 'aient'], ps: { stem: 'e', kind: 'u' }, pp: 'eu', pr: 'ayant', imp: ['aie', 'ayons', 'ayez'],
  example: { fr: "J'ai deux frères et une sœur.", es: 'Tengo dos hermanos y una hermana.' },
  mistakes: ['«eu» se pronuncia /y/ (como «u»), no /ø/.', 'Para la edad se usa «avoir»: «j\'ai vingt ans», no «je suis vingt ans».'],
});
const ALLER = irr({
  inf: 'aller', es: 'ir', aux: 'etre', pres: ['vais', 'vas', 'va', 'allons', 'allez', 'vont'], impf: 'all', fut: 'ir',
  subj: ['aille', 'ailles', 'aille', 'allions', 'alliez', 'aillent'], ps: { stem: 'all', kind: 'a' }, pp: 'allé', pr: 'allant', imp: ['va', 'allons', 'allez'],
  example: { fr: 'Nous allons au marché le samedi.', es: 'Vamos al mercado los sábados.' },
  mistakes: ['El futuro no se forma con «all-» sino con «ir-»: j\'irai, no «j\'allerai».', 'Passé composé con «être»: «je suis allé(e)».'],
  notes: ['Imperativo «va» sin -s, salvo delante de «y»: «vas-y».'],
});
const FAIRE = irr({
  inf: 'faire', es: 'hacer', pres: ['fais', 'fais', 'fait', 'faisons', 'faites', 'font'], impf: 'fais', fut: 'fer',
  subj: ['fasse', 'fasses', 'fasse', 'fassions', 'fassiez', 'fassent'], ps: { stem: 'f', kind: 'i' }, pp: 'fait', pr: 'faisant',
  example: { fr: 'Il fait ses devoirs après le dîner.', es: 'Hace los deberes después de cenar.' },
  mistakes: ['«vous faites» y «ils font» son irregulares: no existe «vous faisez» ni «ils faisent».'],
  notes: ['«faisons» se pronuncia /fəzɔ̃/: la «ai» suena como «e» muda.'],
});
const DIRE = irr({
  inf: 'dire', es: 'decir', pres: ['dis', 'dis', 'dit', 'disons', 'dites', 'disent'], impf: 'dis', fut: 'dir',
  subj: ['dise', 'dises', 'dise', 'disions', 'disiez', 'disent'], ps: { stem: 'd', kind: 'i' }, pp: 'dit', pr: 'disant',
  example: { fr: 'Elle dit toujours la vérité.', es: 'Ella siempre dice la verdad.' },
  mistakes: ['«vous dites» (no «vous disez»).'],
});
const LIRE = irr({
  inf: 'lire', es: 'leer', pres: ['lis', 'lis', 'lit', 'lisons', 'lisez', 'lisent'], impf: 'lis', fut: 'lir',
  subj: ['lise', 'lises', 'lise', 'lisions', 'lisiez', 'lisent'], ps: { stem: 'l', kind: 'u' }, pp: 'lu', pr: 'lisant',
  example: { fr: 'Je lis le journal le matin.', es: 'Leo el periódico por la mañana.' },
});
const ECRIRE = irr({
  inf: 'écrire', es: 'escribir', pres: ['écris', 'écris', 'écrit', 'écrivons', 'écrivez', 'écrivent'], impf: 'écriv', fut: 'écrir',
  subj: ['écrive', 'écrives', 'écrive', 'écrivions', 'écriviez', 'écrivent'], ps: { stem: 'écriv', kind: 'i' }, pp: 'écrit', pr: 'écrivant',
  example: { fr: 'Il écrit un message à ses amis.', es: 'Escribe un mensaje a sus amigos.' },
});

const uire = (inf: string, es: string, root: string, o: Opts = {}) => irr({
  inf, es, pres: [`${root}s`, `${root}s`, `${root}t`, `${root}sons`, `${root}sez`, `${root}sent`], impf: `${root}s`, fut: `${root}r`,
  subj: [`${root}se`, `${root}ses`, `${root}se`, `${root}sions`, `${root}siez`, `${root}sent`], pp: `${root}t`, pr: `${root}sant`, ps: { stem: `${root}s`, kind: 'i' }, ...o,
});

const ouvrir = (inf: string, es: string, stem: string, o: Opts = {}) => irr({
  inf, es, pres: [`${stem}re`, `${stem}res`, `${stem}re`, `${stem}rons`, `${stem}rez`, `${stem}rent`], impf: `${stem}r`, fut: `${stem}rir`,
  subj: [`${stem}re`, `${stem}res`, `${stem}re`, `${stem}rions`, `${stem}riez`, `${stem}rent`], pp: `${stem}ert`, pr: `${stem}rant`, ps: { stem: `${stem}r`, kind: 'i' },
  notes: ['Aunque termina en -ir, se conjuga como un verbo en -er en presente: j\'ouvre, tu ouvres.', 'Participio irregular en -ert.'], ...o,
});

/** partir, sortir, dormir, sentir, servir, mentir: la consonante final de la raíz cae en singular. */
const tir = (inf: string, es: string, strong: string, o: Opts & { aux?: Aux } = {}) => {
  const s = inf.slice(0, -2);
  return irr({
    inf, es, pres: [`${strong}s`, `${strong}s`, `${strong}t`, `${s}ons`, `${s}ez`, `${s}ent`], impf: s, fut: inf,
    subj: [`${s}e`, `${s}es`, `${s}e`, `${s}ions`, `${s}iez`, `${s}ent`], pp: `${s}i`, pr: `${s}ant`, ps: { stem: s, kind: 'i' },
    notes: [`En singular cae la «${s.slice(strong.length)}» final de la raíz: je ${strong}s, tu ${strong}s, il ${strong}t (nous ${s}ons).`], ...o,
  });
};

const COURIR = irr({
  inf: 'courir', es: 'correr', pres: ['cours', 'cours', 'court', 'courons', 'courez', 'courent'], impf: 'cour', fut: 'courr',
  subj: ['coure', 'coures', 'coure', 'courions', 'couriez', 'courent'], ps: { stem: 'cour', kind: 'u' }, pp: 'couru', pr: 'courant',
  notes: ['Futuro y condicional con doble «r»: je courrai, je courrais.'],
});
const VIVRE = irr({
  inf: 'vivre', es: 'vivir', pres: ['vis', 'vis', 'vit', 'vivons', 'vivez', 'vivent'], impf: 'viv', fut: 'vivr',
  subj: ['vive', 'vives', 'vive', 'vivions', 'viviez', 'vivent'], ps: { stem: 'véc', kind: 'u' }, pp: 'vécu', pr: 'vivant',
  example: { fr: "Ils vivent à Lyon depuis cinq ans.", es: 'Viven en Lyon desde hace cinco años.' },
});
const SUIVRE = irr({
  inf: 'suivre', es: 'seguir', pres: ['suis', 'suis', 'suit', 'suivons', 'suivez', 'suivent'], impf: 'suiv', fut: 'suivr',
  subj: ['suive', 'suives', 'suive', 'suivions', 'suiviez', 'suivent'], ps: { stem: 'suiv', kind: 'i' }, pp: 'suivi', pr: 'suivant',
  notes: ['«je suis» puede ser de «être» o de «suivre»: el contexto decide.'],
});
const CROIRE = irr({
  inf: 'croire', es: 'creer', pres: ['crois', 'crois', 'croit', 'croyons', 'croyez', 'croient'], impf: 'croy', fut: 'croir',
  subj: ['croie', 'croies', 'croie', 'croyions', 'croyiez', 'croient'], ps: { stem: 'cr', kind: 'u' }, pp: 'cru', pr: 'croyant',
});
const VOIR = irr({
  inf: 'voir', es: 'ver', pres: ['vois', 'vois', 'voit', 'voyons', 'voyez', 'voient'], impf: 'voy', fut: 'verr',
  subj: ['voie', 'voies', 'voie', 'voyions', 'voyiez', 'voient'], ps: { stem: 'v', kind: 'i' }, pp: 'vu', pr: 'voyant',
  example: { fr: 'Je vois un oiseau dans le jardin.', es: 'Veo un pájaro en el jardín.' },
  notes: ['Futuro y condicional con doble «r»: je verrai, je verrais.'],
});
const RECEVOIR = irr({
  inf: 'recevoir', es: 'recibir', pres: ['reçois', 'reçois', 'reçoit', 'recevons', 'recevez', 'reçoivent'], impf: 'recev', fut: 'recevr',
  subj: ['reçoive', 'reçoives', 'reçoive', 'recevions', 'receviez', 'reçoivent'], ps: { stem: 'reç', kind: 'u' }, pp: 'reçu', pr: 'recevant',
  notes: ['La «c» lleva cedilla («ç») delante de «o» y «u»: je reçois, reçu.'],
});
const DEVOIR = irr({
  inf: 'devoir', es: 'deber / tener que', pres: ['dois', 'dois', 'doit', 'devons', 'devez', 'doivent'], impf: 'dev', fut: 'devr',
  subj: ['doive', 'doives', 'doive', 'devions', 'deviez', 'doivent'], ps: { stem: 'd', kind: 'u' }, pp: 'dû', pr: 'devant',
  example: { fr: 'Nous devons partir avant midi.', es: 'Debemos salir antes del mediodía.' },
});
const POUVOIR = irr({
  inf: 'pouvoir', es: 'poder', pres: ['peux', 'peux', 'peut', 'pouvons', 'pouvez', 'peuvent'], impf: 'pouv', fut: 'pourr',
  subj: ['puisse', 'puisses', 'puisse', 'puissions', 'puissiez', 'puissent'], ps: { stem: 'p', kind: 'u' }, pp: 'pu', pr: 'pouvant',
  example: { fr: 'Pouvez-vous répéter, s\'il vous plaît ?', es: '¿Puede repetir, por favor?' },
  notes: ['En la pregunta con inversión de «je» se usa «puis-je ?» (no «peux-je»).'],
});
const VOULOIR = irr({
  inf: 'vouloir', es: 'querer', pres: ['veux', 'veux', 'veut', 'voulons', 'voulez', 'veulent'], impf: 'voul', fut: 'voudr',
  subj: ['veuille', 'veuilles', 'veuille', 'voulions', 'vouliez', 'veuillent'], ps: { stem: 'voul', kind: 'u' }, pp: 'voulu', pr: 'voulant', imp: ['veuille', 'veuillons', 'veuillez'],
  example: { fr: 'Je voudrais un café, s\'il vous plaît.', es: 'Quisiera un café, por favor.' },
  notes: ['«Veuillez + infinitivo» es una fórmula de cortesía: «Veuillez patienter».'],
});
const SAVOIR = irr({
  inf: 'savoir', es: 'saber', pres: ['sais', 'sais', 'sait', 'savons', 'savez', 'savent'], impf: 'sav', fut: 'saur',
  subj: ['sache', 'saches', 'sache', 'sachions', 'sachiez', 'sachent'], ps: { stem: 's', kind: 'u' }, pp: 'su', pr: 'sachant', imp: ['sache', 'sachons', 'sachez'],
  example: { fr: 'Elle sait parler trois langues.', es: 'Sabe hablar tres idiomas.' },
});
const BOIRE = irr({
  inf: 'boire', es: 'beber', pres: ['bois', 'bois', 'boit', 'buvons', 'buvez', 'boivent'], impf: 'buv', fut: 'boir',
  subj: ['boive', 'boives', 'boive', 'buvions', 'buviez', 'boivent'], ps: { stem: 'b', kind: 'u' }, pp: 'bu', pr: 'buvant',
  example: { fr: "Je bois un verre d'eau.", es: 'Bebo un vaso de agua.' },
});
const PRENDRE = irr({
  inf: 'prendre', es: 'tomar / coger', pres: ['prends', 'prends', 'prend', 'prenons', 'prenez', 'prennent'], impf: 'pren', fut: 'prendr',
  subj: ['prenne', 'prennes', 'prenne', 'prenions', 'preniez', 'prennent'], ps: { stem: 'pr', kind: 'i' }, pp: 'pris', pr: 'prenant',
  example: { fr: 'Je prends le train de huit heures.', es: 'Cojo el tren de las ocho.' },
  mistakes: ['«ils prennent» (no «ils prendent»): la raíz cambia en la 3.ª persona del plural.'],
  notes: ['Familia: comprendre, apprendre, surprendre, reprendre.'],
});
const METTRE = irr({
  inf: 'mettre', es: 'poner', pres: ['mets', 'mets', 'met', 'mettons', 'mettez', 'mettent'], impf: 'mett', fut: 'mettr',
  subj: ['mette', 'mettes', 'mette', 'mettions', 'mettiez', 'mettent'], ps: { stem: 'm', kind: 'i' }, pp: 'mis', pr: 'mettant',
  example: { fr: 'Elle met ses clés dans son sac.', es: 'Pone las llaves en su bolso.' },
  notes: ['Familia: permettre, promettre, remettre, admettre.'],
});
const TENIR = irr({
  inf: 'tenir', es: 'sostener / tener', pres: ['tiens', 'tiens', 'tient', 'tenons', 'tenez', 'tiennent'], impf: 'ten', fut: 'tiendr',
  subj: ['tienne', 'tiennes', 'tienne', 'tenions', 'teniez', 'tiennent'], ps: { stem: 't', kind: 'in' }, pp: 'tenu', pr: 'tenant',
  notes: ['Familia: obtenir, retenir, maintenir, appartenir, contenir.'],
});
const VENIR = family(TENIR, 't', 'v', 'venir', 'venir', {
  aux: 'etre',
  example: { fr: 'Ils viennent de Belgique.', es: 'Vienen de Bélgica.' },
  mistakes: ['Passé composé con «être»: «je suis venu(e)».', '«ils viennent» (no «ils venent»).'],
  notes: ['Familia: revenir, devenir, parvenir (todos con «être»).'],
});
const CONNAITRE = irr({
  inf: 'connaître', es: 'conocer', pres: ['connais', 'connais', 'connaît', 'connaissons', 'connaissez', 'connaissent'], impf: 'connaiss', fut: 'connaîtr',
  subj: ['connaisse', 'connaisses', 'connaisse', 'connaissions', 'connaissiez', 'connaissent'], ps: { stem: 'conn', kind: 'u' }, pp: 'connu', pr: 'connaissant',
  example: { fr: 'Tu connais mon frère ?', es: '¿Conoces a mi hermano?' },
  notes: ['La «i» lleva acento circunflejo delante de «t»: il connaît, je connaîtrai.', 'Familia: reconnaître, paraître, apparaître, disparaître.'],
});
const CRAINDRE = irr({
  inf: 'craindre', es: 'temer', pres: ['crains', 'crains', 'craint', 'craignons', 'craignez', 'craignent'], impf: 'craign', fut: 'craindr',
  subj: ['craigne', 'craignes', 'craigne', 'craignions', 'craigniez', 'craignent'], ps: { stem: 'craign', kind: 'i' }, pp: 'craint', pr: 'craignant',
  notes: ['Familia: peindre, joindre, éteindre, atteindre.'],
});
const RIRE = irr({
  inf: 'rire', es: 'reír', pres: ['ris', 'ris', 'rit', 'rions', 'riez', 'rient'], impf: 'ri', fut: 'rir',
  subj: ['rie', 'ries', 'rie', 'riions', 'riiez', 'rient'], ps: { stem: 'r', kind: 'i' }, pp: 'ri', pr: 'riant',
});
const PLAIRE = irr({
  inf: 'plaire', es: 'gustar / agradar', pres: ['plais', 'plais', 'plaît', 'plaisons', 'plaisez', 'plaisent'], impf: 'plais', fut: 'plair',
  subj: ['plaise', 'plaises', 'plaise', 'plaisions', 'plaisiez', 'plaisent'], ps: { stem: 'pl', kind: 'u' }, pp: 'plu', pr: 'plaisant',
  example: { fr: 'Ce film me plaît beaucoup.', es: 'Esta película me gusta mucho.' },
  mistakes: ['El sujeto es lo que gusta: «Ce film me plaît» (la película me agrada), no «je plais ce film».'],
});
const MOURIR = irr({
  inf: 'mourir', es: 'morir', aux: 'etre', pres: ['meurs', 'meurs', 'meurt', 'mourons', 'mourez', 'meurent'], impf: 'mour', fut: 'mourr',
  subj: ['meure', 'meures', 'meure', 'mourions', 'mouriez', 'meurent'], ps: { stem: 'mour', kind: 'u' }, pp: 'mort', pr: 'mourant',
});
const NAITRE = irr({
  inf: 'naître', es: 'nacer', aux: 'etre', pres: ['nais', 'nais', 'naît', 'naissons', 'naissez', 'naissent'], impf: 'naiss', fut: 'naîtr',
  subj: ['naisse', 'naisses', 'naisse', 'naissions', 'naissiez', 'naissent'], ps: { stem: 'naqu', kind: 'i' }, pp: 'né', pr: 'naissant',
});
const VALOIR = irr({
  inf: 'valoir', es: 'valer', pres: ['vaux', 'vaux', 'vaut', 'valons', 'valez', 'valent'], impf: 'val', fut: 'vaudr',
  subj: ['vaille', 'vailles', 'vaille', 'valions', 'valiez', 'vaillent'], ps: { stem: 'val', kind: 'u' }, pp: 'valu', pr: 'valant',
});
const FALLOIR = irr({
  inf: 'falloir', es: 'ser necesario / hacer falta', impersonal: true, pres: ['', '', 'faut', '', '', ''], impf: 'fall', fut: 'faudr',
  subj: ['', '', 'faille', '', '', ''], ps: { stem: 'fall', kind: 'u' }, pp: 'fallu', pr: '',
  example: { fr: 'Il faut manger pour vivre.', es: 'Hay que comer para vivir.' },
  notes: ['Verbo impersonal: solo existe con «il». Equivale a «hay que / es necesario».'],
});
const PLEUVOIR = irr({
  inf: 'pleuvoir', es: 'llover', impersonal: true, pres: ['', '', 'pleut', '', '', ''], impf: 'pleuv', fut: 'pleuvr',
  subj: ['', '', 'pleuve', '', '', ''], ps: { stem: 'pl', kind: 'u' }, pp: 'plu', pr: 'pleuvant',
  example: { fr: 'Il pleut depuis ce matin.', es: 'Llueve desde esta mañana.' },
  notes: ['Verbo impersonal (meteorología): solo existe con «il».'],
});
const ENVOYER = irr({
  inf: 'envoyer', es: 'enviar', group: 1, pres: ['envoie', 'envoies', 'envoie', 'envoyons', 'envoyez', 'envoient'], impf: 'envoy', fut: 'enverr',
  subj: ['envoie', 'envoies', 'envoie', 'envoyions', 'envoyiez', 'envoient'], ps: { stem: 'envoy', kind: 'a' }, pp: 'envoyé', pr: 'envoyant',
  notes: ['Futuro y condicional irregulares: j\'enverrai, j\'enverrais (no «j\'envoierai»).', 'La «y» pasa a «i» delante de «e» muda.'],
});
// ------------------------------------------------------------------------------------------ ampliación del catálogo (≥ 300)
const BATTRE = irr({
  inf: 'battre', es: 'golpear / batir', pres: ['bats', 'bats', 'bat', 'battons', 'battez', 'battent'], impf: 'batt', fut: 'battr',
  subj: ['batte', 'battes', 'batte', 'battions', 'battiez', 'battent'], ps: { stem: 'batt', kind: 'i' }, pp: 'battu', pr: 'battant',
  notes: ['Solo se escribe una «t» en singular: je bats, il bat (nous battons).'],
});
const CUEILLIR = irr({
  inf: 'cueillir', es: 'recoger / cosechar', group: 3, pres: ['cueille', 'cueilles', 'cueille', 'cueillons', 'cueillez', 'cueillent'], impf: 'cueill', fut: 'cueiller',
  subj: ['cueille', 'cueilles', 'cueille', 'cueillions', 'cueilliez', 'cueillent'], ps: { stem: 'cueill', kind: 'i' }, pp: 'cueilli', pr: 'cueillant',
  notes: ['Se conjuga como un verbo en «-er» en presente (je cueille) y el futuro es «je cueillerai».'],
});
const FUIR = irr({
  inf: 'fuir', es: 'huir', pres: ['fuis', 'fuis', 'fuit', 'fuyons', 'fuyez', 'fuient'], impf: 'fuy', fut: 'fuir',
  subj: ['fuie', 'fuies', 'fuie', 'fuyions', 'fuyiez', 'fuient'], ps: { stem: 'fu', kind: 'i' }, pp: 'fui', pr: 'fuyant',
  notes: ['La «i» pasa a «y» delante de una vocal pronunciada: nous fuyons, ils fuient.'],
});
const CONCLURE = irr({
  inf: 'conclure', es: 'concluir', pres: ['conclus', 'conclus', 'conclut', 'concluons', 'concluez', 'concluent'], impf: 'conclu', fut: 'conclur',
  subj: ['conclue', 'conclues', 'conclue', 'concluions', 'concluiez', 'concluent'], ps: { stem: 'concl', kind: 'u' }, pp: 'conclu', pr: 'concluant',
});
const SUFFIRE = irr({
  inf: 'suffire', es: 'bastar', pres: ['suffis', 'suffis', 'suffit', 'suffisons', 'suffisez', 'suffisent'], impf: 'suffis', fut: 'suffir',
  subj: ['suffise', 'suffises', 'suffise', 'suffisions', 'suffisiez', 'suffisent'], ps: { stem: 'suff', kind: 'i' }, pp: 'suffi', pr: 'suffisant',
});
const NUIRE = irr({
  inf: 'nuire', es: 'perjudicar', pres: ['nuis', 'nuis', 'nuit', 'nuisons', 'nuisez', 'nuisent'], impf: 'nuis', fut: 'nuir',
  subj: ['nuise', 'nuises', 'nuise', 'nuisions', 'nuisiez', 'nuisent'], ps: { stem: 'nuis', kind: 'i' }, pp: 'nui', pr: 'nuisant',
});

const EXTRA: VerbDef[] = [
  // -er regulares
  ...([
    ['adorer', 'adorar'], ['ajouter', 'añadir'], ['allumer', 'encender'], ['améliorer', 'mejorar'], ['apprécier', 'apreciar'], ['arrêter', 'parar / detener'],
    ['attraper', 'atrapar'], ['augmenter', 'aumentar'], ['avouer', 'confesar'], ['baisser', 'bajar'], ['bavarder', 'charlar'], ['blesser', 'herir'],
    ['bloquer', 'bloquear'], ['brûler', 'quemar'], ['cacher', 'esconder'], ['casser', 'romper'], ['causer', 'causar'], ['chauffer', 'calentar'],
    ['collectionner', 'coleccionar'], ['combiner', 'combinar'], ['commander', 'pedir / encargar'], ['commenter', 'comentar'], ['compter', 'contar'],
    ['conseiller', 'aconsejar'], ['consommer', 'consumir'], ['continuer', 'continuar'], ['copier', 'copiar'], ['couper', 'cortar'], ['coûter', 'costar'],
    ['créer', 'crear'], ['critiquer', 'criticar'], ['croiser', 'cruzarse con'], ['décider', 'decidir'], ['décorer', 'decorar'], ['découper', 'recortar'],
    ['dépenser', 'gastar'], ['désirer', 'desear'], ['dessiner', 'dibujar'], ['détester', 'detestar'], ['développer', 'desarrollar'], ['dîner', 'cenar'],
    ['discuter', 'discutir / charlar'], ['distribuer', 'repartir'], ['douter', 'dudar'], ['durer', 'durar'], ['éclairer', 'iluminar'], ['économiser', 'ahorrar'],
    ['embrasser', 'besar / abrazar'], ['emprunter', 'pedir prestado'], ['enseigner', 'enseñar'], ['entraîner', 'entrenar'], ['éviter', 'evitar'], ['examiner', 'examinar'],
    ['exister', 'existir'], ['expérimenter', 'experimentar'], ['fabriquer', 'fabricar'], ['fatiguer', 'cansar'], ['féliciter', 'felicitar'], ['filmer', 'filmar'],
    ['former', 'formar'], ['fréquenter', 'frecuentar'], ['gagner', 'ganar'], ['garder', 'guardar / cuidar'], ['gaspiller', 'malgastar'], ['goûter', 'probar / merendar'],
    ['gronder', 'regañar'], ['hésiter', 'dudar / vacilar'], ['informer', 'informar'], ['inviter', 'invitar'], ['laver', 'lavar'],
    ['livrer', 'entregar'], ['louer', 'alquilar / alabar'], ['manquer', 'faltar / echar de menos'], ['marier', 'casar'], ['mériter', 'merecer'], ['mesurer', 'medir'],
    ['noter', 'anotar'], ['observer', 'observar'], ['occuper', 'ocupar'], ['ôter', 'quitar'], ['oser', 'atreverse a'], ['pardonner', 'perdonar'], ['parier', 'apostar'],
    ['participer', 'participar'], ['pleurer', 'llorar'], ['poser', 'colocar / plantear'], ['pousser', 'empujar'], ['pratiquer', 'practicar'], ['prier', 'rezar / rogar'],
    ['proposer', 'proponer'], ['raconter', 'contar / relatar'], ['ramasser', 'recoger'], ['rapporter', 'devolver / traer de vuelta'], ['refuser', 'rechazar'],
    ['regretter', 'lamentar'], ['remarquer', 'notar'], ['remercier', 'agradecer'], ['réparer', 'reparar'], ['représenter', 'representar'], ['respecter', 'respetar'],
    ['respirer', 'respirar'], ['ressembler', 'parecerse a'], ['retrouver', 'reencontrar'], ['rêver', 'soñar'], ['saluer', 'saludar'], ['sauter', 'saltar'],
    ['sauver', 'salvar'], ['séparer', 'separar'], ['signer', 'firmar'], ['simplifier', 'simplificar'], ['skier', 'esquiar'], ['souhaiter', 'desear'], ['supporter', 'soportar'],
    ['supposer', 'suponer'], ['tirer', 'tirar'], ['toucher', 'tocar'], ['tourner', 'girar'], ['traverser', 'cruzar'], ['tromper', 'engañar'], ['tuer', 'matar'],
    ['vérifier', 'comprobar'], ['voler', 'volar / robar'], ['voter', 'votar'], ['dépasser', 'adelantar / superar'], ['inventer', 'inventar'],
  ] as [string, string][]).map(([i, e]) => er(i, e)),
  // -cer / -ger
  ...([['annoncer', 'anunciar'], ['divorcer', 'divorciarse'], ['effacer', 'borrar'], ['prononcer', 'pronunciar'], ['remplacer', 'sustituir'], ['renoncer', 'renunciar'],
    ['placer', 'colocar'], ['menacer', 'amenazar'], ['financer', 'financiar'], ['influencer', 'influir en']] as [string, string][]).map(([i, e]) => er(i, e, 'cer')),
  ...([['bouger', 'moverse'], ['déranger', 'molestar'], ['envisager', 'plantearse'], ['échanger', 'intercambiar'], ['juger', 'juzgar'], ['loger', 'alojar'],
    ['mélanger', 'mezclar'], ['nager', 'nadar'], ['obliger', 'obligar'], ['plonger', 'sumergirse'], ['songer', 'pensar en'], ['encourager', 'animar'],
    ['diriger', 'dirigir'], ['corriger', 'corregir'], ['arranger', 'arreglar']] as [string, string][]).map(([i, e]) => er(i, e, 'ger')),
  // cambios de raíz
  ...([['mener', 'conducir'], ['peser', 'pesar'], ['geler', 'helar'], ['amener', 'traer (a alguien)'], ['emmener', 'llevar (a alguien)'], ['ramener', 'volver a traer'],
    ['enlever', 'quitar'], ['soulever', 'levantar'], ['achever', 'acabar'], ['harceler', 'acosar']] as [string, string][]).map(([i, e]) => er(i, e, 'e_er')),
  ...([['célébrer', 'celebrar'], ['gérer', 'gestionar'], ['posséder', 'poseer'], ['révéler', 'revelar'], ['considérer', 'considerar'], ['compléter', 'completar'],
    ['exagérer', 'exagerar'], ['régler', 'arreglar / regular'], ['céder', 'ceder'], ['pénétrer', 'penetrar'], ['libérer', 'liberar']] as [string, string][]).map(([i, e]) => er(i, e, 'e_acute')),
  ...([['rappeler', 'recordar / volver a llamar'], ['projeter', 'proyectar'], ['épeler', 'deletrear'], ['étiqueter', 'etiquetar'], ['feuilleter', 'hojear']] as [string, string][]).map(([i, e]) => er(i, e, 'double')),
  ...([['ennuyer', 'aburrir'], ['appuyer', 'apoyar / pulsar'], ['balayer', 'barrer'], ['effrayer', 'asustar'], ['essuyer', 'secar / limpiar'], ['noyer', 'ahogar'], ['tutoyer', 'tutear']] as [string, string][]).map(([i, e]) => er(i, e, 'yer')),
  // auxiliar «être»
  er('décéder', 'fallecer', 'e_acute', { aux: 'etre' }), er('naviguer', 'navegar'),
  // pronominales
  ...([['laver', 'lavarse'], ['reposer', 'descansar'], ['marier', 'casarse'], ['disputer', 'discutir / pelearse'], ['baigner', 'bañarse'], ['installer', 'instalarse'],
    ['amuser', 'divertirse'], ['tromper', 'equivocarse'], ['occuper', 'ocuparse'], ['maquiller', 'maquillarse'], ['brosser', 'cepillarse'], ['débrouiller', 'arreglárselas'],
    ['concentrer', 'concentrarse'], ['intéresser', 'interesarse'], ['énerver', 'ponerse nervioso'], ['doucher', 'ducharse'], ['raser', 'afeitarse'], ['peigner', 'peinarse'],
    ['préparer', 'prepararse'], ['trouver', 'encontrarse'], ['arrêter', 'detenerse'], ['regarder', 'mirarse']] as [string, string][]).map(([i, e]) => withPron(er(i, e), i)),
  withPron(er('rappeler', 'acordarse', 'double'), 'rappeler'), withPron(er('inquiéter', 'preocuparse', 'e_acute'), 'inquiéter'), withPron(er('ennuyer', 'aburrirse', 'yer'), 'ennuyer'),
  // -ir regulares
  ...([['bâtir', 'construir'], ['punir', 'castigar'], ['unir', 'unir'], ['réunir', 'reunir'], ['démolir', 'demoler'], ['guérir', 'curar'], ['nourrir', 'alimentar'],
    ['saisir', 'agarrar'], ['avertir', 'avisar'], ['accomplir', 'cumplir'], ['définir', 'definir'], ['bondir', 'saltar'], ['atterrir', 'aterrizar'], ['ralentir', 'frenar'],
    ['vieillir', 'envejecer'], ['envahir', 'invadir'], ['trahir', 'traicionar'], ['fournir', 'proporcionar'], ['subir', 'sufrir'], ['investir', 'invertir'],
    ['embellir', 'embellecer'], ['élargir', 'ensanchar'], ['enrichir', 'enriquecer'], ['affaiblir', 'debilitar'], ['salir', 'ensuciar'], ['blanchir', 'blanquear'],
    ['noircir', 'ennegrecer'], ['mûrir', 'madurar'], ['abolir', 'abolir'], ['anéantir', 'aniquilar'], ['ravir', 'encantar']] as [string, string][]).map(([i, e]) => ir2(i, e)),
  // -re regulares
  ...([['tendre', 'tender'], ['pendre', 'colgar'], ['fondre', 'derretir'], ['mordre', 'morder'], ['tondre', 'cortar (césped)'], ['prétendre', 'pretender / afirmar'],
    ['suspendre', 'suspender / colgar'], ['dépendre', 'depender'], ['étendre', 'extender'], ['répandre', 'extender / derramar'], ['tordre', 'torcer']] as [string, string][]).map(([i, e]) => re(i, e)),
  // familias de irregulares
  family(ECRIRE, 'é', 'pres', 'prescrire', 'recetar / prescribir'), family(ECRIRE, 'é', 'sous', 'souscrire', 'suscribir'), family(ECRIRE, 'é', 'trans', 'transcrire', 'transcribir'),
  family(LIRE, '', 'é', 'élire', 'elegir (votar)'), family(LIRE, '', 're', 'relire', 'releer'),
  family(PRENDRE, 'pr', 'entrepr', 'entreprendre', 'emprender'),
  family(METTRE, 'm', 'soum', 'soumettre', 'someter'), family(METTRE, 'm', 'ém', 'émettre', 'emitir'), family(METTRE, 'm', 'comm', 'commettre', 'cometer'),
  family(METTRE, 'm', 'transm', 'transmettre', 'transmitir'), family(METTRE, 'm', 'om', 'omettre', 'omitir'), family(METTRE, 'm', 'comprom', 'compromettre', 'comprometer'),
  family(TENIR, 't', 'sout', 'soutenir', 'sostener / apoyar'), family(TENIR, 't', 'dét', 'détenir', 'detentar / retener'), family(TENIR, 't', 'entret', 'entretenir', 'mantener / cuidar'),
  family(VENIR, 'v', 'conv', 'convenir', 'convenir', { aux: 'avoir' }), family(VENIR, 'v', 'prév', 'prévenir', 'avisar / prevenir', { aux: 'avoir' }), family(VENIR, 'v', 'surv', 'survenir', 'sobrevenir', { aux: 'etre' }),
  family(VENIR, 'v', 'interv', 'intervenir', 'intervenir', { aux: 'etre' }), family(VENIR, 'v', 'prov', 'provenir', 'provenir', { aux: 'etre' }),
  withPron(family(VENIR, 'v', 'souv', 'souvenir', 'recordar', { aux: 'etre' }), 'souvenir'),
  family(CRAINDRE, 'crai', 'plai', 'plaindre', 'compadecer'), family(CRAINDRE, 'crai', 'contrai', 'contraindre', 'obligar / constreñir'),
  family(CRAINDRE, 'crai', 'fei', 'feindre', 'fingir'), family(CRAINDRE, 'crai', 'tei', 'teindre', 'teñir'), family(CRAINDRE, 'crai', 'restrei', 'restreindre', 'restringir'),
  family(CRAINDRE, 'crai', 'enfrei', 'enfreindre', 'infringir'),
  family(PLAIRE, 'pl', 'dépl', 'déplaire', 'desagradar'),
  family(FAIRE, 'f', 'ref', 'refaire', 'rehacer'), family(FAIRE, 'f', 'déf', 'défaire', 'deshacer'), family(FAIRE, 'f', 'satisf', 'satisfaire', 'satisfacer'),
  family(RECEVOIR, 're', 'per', 'percevoir', 'percibir'), family(ENVOYER, 'env', 'renv', 'renvoyer', 'devolver / despedir'),
  family(COURIR, '', 'se', 'secourir', 'socorrer'),
  BATTRE, family(BATTRE, 'b', 'comb', 'combattre', 'combatir'), family(BATTRE, 'b', 'ab', 'abattre', 'derribar'), family(BATTRE, 'b', 'déb', 'débattre', 'debatir'),
  CUEILLIR, family(CUEILLIR, 'cueill', 'accueill', 'accueillir', 'acoger / recibir'), family(CUEILLIR, 'cueill', 'recueill', 'recueillir', 'recoger / reunir'),
  FUIR, withPron(family(FUIR, 'fu', 'enfu', 'enfuir', 'huir'), 'enfuir'), CONCLURE, family(CONCLURE, 'conc', 'exc', 'exclure', 'excluir'), SUFFIRE, NUIRE,
  ouvrir('recouvrir', 'recubrir', 'recouv'), ouvrir('rouvrir', 'reabrir', 'rouv'),
  tir('repartir', 'volver a partir', 'repar', { aux: 'etre' }), tir('endormir', 'dormir (a alguien)', 'endor'), tir('ressentir', 'sentir / experimentar', 'ressen'),
  tir('consentir', 'consentir', 'consen'), tir('pressentir', 'presentir', 'pressen'), tir('desservir', 'quitar la mesa / servir (transporte)', 'desser'),
];

// ------------------------------------------------------------------------------------------ catálogo
export const VERBS: readonly VerbDef[] = [
  ETRE, AVOIR, ALLER, FAIRE,
  // -er regulares y con cambios ortográficos
  er('parler', 'hablar', 'plain', { example: { fr: 'Je parle français avec mes collègues.', es: 'Hablo francés con mis compañeros.' } }),
  er('aimer', 'querer / gustar', 'plain', { example: { fr: "J'aime lire le soir.", es: 'Me gusta leer por la noche.' } }),
  er('chanter', 'cantar'), er('danser', 'bailar'), er('donner', 'dar'), er('regarder', 'mirar'), er('écouter', 'escuchar'),
  er('travailler', 'trabajar', 'plain', { example: { fr: 'Elle travaille dans un hôpital.', es: 'Trabaja en un hospital.' } }),
  er('habiter', 'vivir / habitar'), er('trouver', 'encontrar'), er('penser', 'pensar'), er('demander', 'pedir / preguntar'),
  er('marcher', 'caminar / funcionar'), er('jouer', 'jugar / tocar'), er('porter', 'llevar'), er('laisser', 'dejar'),
  er('présenter', 'presentar'), er('rencontrer', 'encontrarse con / conocer'), er('utiliser', 'utilizar'), er('organiser', 'organizar'),
  er('cuisiner', 'cocinar'), er('imaginer', 'imaginar'), er('apporter', 'traer'), er('expliquer', 'explicar'), er('oublier', 'olvidar'),
  er('montrer', 'mostrar'), er('chercher', 'buscar', 'plain', { example: { fr: 'Je cherche un emploi.', es: 'Busco un empleo.' } }),
  er('téléphoner', 'llamar por teléfono'), er('visiter', 'visitar'), er('préparer', 'preparar'), er('réserver', 'reservar'),
  er('fermer', 'cerrar'), er('déjeuner', 'almorzar'), er('étudier', 'estudiar'), er('quitter', 'dejar / abandonar'),
  er('arriver', 'llegar', 'plain', { aux: 'etre', example: { fr: 'Elles arrivent à huit heures.', es: 'Llegan a las ocho.' }, notes: ['Passé composé con «être»: «je suis arrivé(e)».'] }),
  er('entrer', 'entrar', 'plain', { aux: 'etre' }), er('rester', 'quedarse', 'plain', { aux: 'etre' }), er('tomber', 'caer', 'plain', { aux: 'etre' }),
  er('rentrer', 'volver a casa / entrar de nuevo', 'plain', { aux: 'both', notes: ['«être» si no lleva complemento directo («je suis rentré»); «avoir» si lo lleva («j\'ai rentré la voiture»).'] }),
  er('retourner', 'volver / dar la vuelta', 'plain', { aux: 'both', notes: ['«être» al volver a un lugar; «avoir» con complemento directo («j\'ai retourné la carte»).'] }),
  er('monter', 'subir', 'plain', { aux: 'both', notes: ['«être» sin complemento directo («je suis monté»); «avoir» con él («j\'ai monté les valises»).'] }),
  er('passer', 'pasar', 'plain', { aux: 'both', notes: ['«être» al pasar por un sitio («je suis passé»); «avoir» con complemento directo («j\'ai passé un examen»).'] }),
  er('manger', 'comer', 'ger', { example: { fr: 'Nous mangeons à midi.', es: 'Comemos a mediodía.' } }),
  er('voyager', 'viajar', 'ger'), er('partager', 'compartir', 'ger'), er('changer', 'cambiar', 'ger'), er('ranger', 'ordenar', 'ger'),
  er('déménager', 'mudarse de casa', 'ger'),
  er('commencer', 'empezar', 'cer', { example: { fr: 'Le cours commence à neuf heures.', es: 'La clase empieza a las nueve.' } }),
  er('avancer', 'avanzar', 'cer'), er('lancer', 'lanzar', 'cer'),
  er('payer', 'pagar', 'yer'), er('essayer', 'intentar / probar', 'yer'), er('nettoyer', 'limpiar', 'yer'), er('employer', 'emplear', 'yer'),
  ENVOYER,
  er('acheter', 'comprar', 'e_er', { example: { fr: "J'achète du pain chaque matin.", es: 'Compro pan cada mañana.' } }),
  er('préférer', 'preferir', 'e_acute'), er('espérer', 'esperar (tener esperanza)', 'e_acute'), er('répéter', 'repetir', 'e_acute'),
  er('appeler', 'llamar', 'double', { example: { fr: "J'appelle mon frère ce soir.", es: 'Llamo a mi hermano esta noche.' } }),
  er('jeter', 'tirar', 'double'),
  withPron(er('lever', 'levantar', 'e_er', { example: { fr: 'Je me lève à sept heures.', es: 'Me levanto a las siete.' } }), 'lever'),
  withPron(er('promener', 'pasear', 'e_er'), 'promener'), withPron(er('appeler', 'llamarse', 'double', { example: { fr: "Je m'appelle Léa.", es: 'Me llamo Léa.' } }), 'appeler'),
  withPron(er('coucher', 'acostarse'), 'coucher'), withPron(er('réveiller', 'despertarse'), 'réveiller'), withPron(er('habiller', 'vestirse'), 'habiller'),
  withPron(er('dépêcher', 'darse prisa'), 'dépêcher'),
  // -ir regulares
  ir2('finir', 'terminar', { example: { fr: 'Nous finissons le travail à six heures.', es: 'Terminamos el trabajo a las seis.' }, mistakes: ['«nous finissons» (no «nous finons»): el grupo 2 intercala «-iss-» en plural.'] }),
  ir2('choisir', 'elegir'), ir2('réussir', 'conseguir / aprobar'), ir2('grandir', 'crecer'), ir2('remplir', 'llenar'), ir2('obéir', 'obedecer'),
  ir2('réfléchir', 'reflexionar'), ir2('grossir', 'engordar'), ir2('maigrir', 'adelgazar'), ir2('agir', 'actuar'), ir2('réagir', 'reaccionar'),
  ir2('établir', 'establecer'), ir2('rougir', 'ponerse rojo'), ir2('applaudir', 'aplaudir'),
  // -re regulares
  re('vendre', 'vender', { example: { fr: 'Ils vendent des fruits au marché.', es: 'Venden fruta en el mercado.' } }),
  re('attendre', 'esperar', { example: { fr: "J'attends le bus depuis dix minutes.", es: 'Espero el autobús desde hace diez minutos.' } }),
  re('répondre', 'responder'), re('entendre', 'oír'), re('perdre', 'perder'), re('rendre', 'devolver / hacer (+ adj.)'),
  re('défendre', 'defender / prohibir'), re('confondre', 'confundir'), re('correspondre', 'corresponder'),
  re('descendre', 'bajar', { aux: 'both', notes: ['«être» sin complemento directo («je suis descendu»); «avoir» con él («j\'ai descendu la valise»).'] }),
  // irregulares
  DIRE, LIRE, ECRIRE,
  family(ECRIRE, 'é', 'dé', 'décrire', 'describir'), family(ECRIRE, 'é', 'ins', 'inscrire', 'inscribir / apuntar'),
  uire('conduire', 'conducir', 'condui'), uire('construire', 'construir', 'construi'), uire('détruire', 'destruir', 'détrui'),
  uire('produire', 'producir', 'produi'), uire('traduire', 'traducir', 'tradui'), uire('réduire', 'reducir', 'rédui'), uire('cuire', 'cocer', 'cui'),
  ouvrir('ouvrir', 'abrir', 'ouv', { example: { fr: 'Elle ouvre la fenêtre.', es: 'Abre la ventana.' } }),
  ouvrir('offrir', 'ofrecer / regalar', 'off'), ouvrir('souffrir', 'sufrir', 'souff'), ouvrir('couvrir', 'cubrir', 'couv'), ouvrir('découvrir', 'descubrir', 'décou' + 'v'),
  COURIR, family(COURIR, '', 'par', 'parcourir', 'recorrer'), VIVRE, family(VIVRE, '', 'sur', 'survivre', 'sobrevivir'),
  SUIVRE, family(SUIVRE, '', 'pour', 'poursuivre', 'perseguir / continuar'), CROIRE, VOIR, family(VOIR, 'v', 'rev', 'revoir', 'volver a ver'),
  RECEVOIR, family(RECEVOIR, 're', 'aper', 'apercevoir', 'divisar / percibir'), family(RECEVOIR, 're', 'dé', 'décevoir', 'decepcionar'),
  family(RECEVOIR, 're', 'con', 'concevoir', 'concebir'),
  DEVOIR, POUVOIR, VOULOIR, SAVOIR, BOIRE,
  PRENDRE, family(PRENDRE, 'pr', 'compr', 'comprendre', 'comprender', { example: { fr: 'Je comprends la question.', es: 'Entiendo la pregunta.' } }),
  family(PRENDRE, 'pr', 'appr', 'apprendre', 'aprender', { example: { fr: 'Nous apprenons le français.', es: 'Aprendemos francés.' } }),
  family(PRENDRE, 'pr', 'surpr', 'surprendre', 'sorprender'), family(PRENDRE, 'pr', 'repr', 'reprendre', 'retomar / reanudar'),
  METTRE, family(METTRE, 'm', 'perm', 'permettre', 'permitir', { example: { fr: 'Il permet à ses enfants de jouer dehors.', es: 'Deja que sus hijos jueguen fuera.' } }),
  family(METTRE, 'm', 'prom', 'promettre', 'prometer'), family(METTRE, 'm', 'rem', 'remettre', 'volver a poner / entregar'), family(METTRE, 'm', 'adm', 'admettre', 'admitir'),
  TENIR, family(TENIR, 't', 'obt', 'obtenir', 'obtener'), family(TENIR, 't', 'ret', 'retenir', 'retener'), family(TENIR, 't', 'maint', 'maintenir', 'mantener'),
  family(TENIR, 't', 'appart', 'appartenir', 'pertenecer'), family(TENIR, 't', 'cont', 'contenir', 'contener'),
  VENIR, family(VENIR, 'v', 'rev', 'revenir', 'volver', { aux: 'etre' }), family(VENIR, 'v', 'dev', 'devenir', 'convertirse en', { aux: 'etre' }),
  family(VENIR, 'v', 'parv', 'parvenir', 'conseguir / llegar a', { aux: 'etre' }),
  CONNAITRE, family(CONNAITRE, 'conn', 'reconn', 'reconnaître', 'reconocer'), family(CONNAITRE, 'conn', 'par', 'paraître', 'parecer'),
  family(CONNAITRE, 'conn', 'appar', 'apparaître', 'aparecer'), family(CONNAITRE, 'conn', 'dispar', 'disparaître', 'desaparecer'),
  CRAINDRE, family(CRAINDRE, 'crai', 'pei', 'peindre', 'pintar'), family(CRAINDRE, 'crai', 'joi', 'joindre', 'unir / contactar'),
  family(CRAINDRE, 'crai', 'étei', 'éteindre', 'apagar'), family(CRAINDRE, 'crai', 'attei', 'atteindre', 'alcanzar'),
  RIRE, family(RIRE, 'r', 'sour', 'sourire', 'sonreír'), PLAIRE, MOURIR, NAITRE, VALOIR, FALLOIR, PLEUVOIR,
  // -ir irregulares (partir…)
  tir('partir', 'irse / salir', 'par', { aux: 'etre', example: { fr: 'Le train part à midi.', es: 'El tren sale a mediodía.' }, notes: ['Passé composé con «être»: «je suis parti(e)».'] }),
  tir('sortir', 'salir', 'sor', { aux: 'both', example: { fr: 'Nous sortons ce soir.', es: 'Salimos esta noche.' }, notes: ['«être» sin complemento directo («je suis sorti»); «avoir» con él («j\'ai sorti la voiture»).'] }),
  tir('dormir', 'dormir', 'dor'), tir('sentir', 'sentir / oler', 'sen'), tir('servir', 'servir', 'ser'), tir('mentir', 'mentir', 'men'),
  ...EXTRA,
];

/** Todos los verbos son únicos por infinitivo (con «se»/«s'» incluido en los pronominales). */
export const VERB_COUNT = VERBS.length;
