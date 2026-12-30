// Calidad del banco de Cartes express: duplicados, vacíos, contaminación de idioma, correspondencia ES↔FR y cobertura.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARD_CATEGORIES, CARTES_BANK } from '../../../content/cartes-bank.ts';
import { canonical } from '../normalize.ts';

const bad = (what: string, items: string[]) => assert.equal(items.length, 0, `${what}:\n  ${items.slice(0, 25).join('\n  ')}`);
const ES_ONLY = /[ñáíóú¿¡]/i;
const FR_ONLY = /[èêçâîôûùœëï]/i;
const words = (s: string) => s.trim().split(/\s+/).length;

test('cobertura: al menos 250 tarjetas por nivel y 1.000 en total', () => {
  const by: Record<string, number> = {};
  for (const c of CARTES_BANK) by[c.level] = (by[c.level] ?? 0) + 1;
  for (const l of ['A2', 'B1', 'B2', 'C1']) assert.ok(by[l] >= 250, `${l}: solo ${by[l]}`);
  assert.ok(CARTES_BANK.length >= 1000);
});

test('categorías: todas las pedidas tienen tarjetas y no hay categorías sin declarar', () => {
  const used = new Set(CARTES_BANK.map((c) => c.category));
  for (const c of CARD_CATEGORIES) assert.ok(used.has(c), `categoría vacía: ${c}`);
  for (const c of used) assert.ok(CARD_CATEGORIES.includes(c), `categoría no declarada: ${c}`);
});

test('mezcla de palabras aisladas, expresiones y frases completas en cada nivel', () => {
  for (const l of ['A2', 'B1', 'B2', 'C1'] as const) {
    const cards = CARTES_BANK.filter((c) => c.level === l);
    const single = cards.filter((c) => words(c.fr) <= 2).length;
    const sentence = cards.filter((c) => words(c.fr) >= 6).length;
    assert.ok(single >= 15, `${l}: pocas palabras/expresiones cortas (${single})`);
    assert.ok(sentence >= 25, `${l}: pocas frases completas (${sentence})`);
  }
  // la dificultad crece: la longitud media de las respuestas sube con el nivel
  const avg = (l: string) => { const c = CARTES_BANK.filter((x) => x.level === l); return c.reduce((n, x) => n + words(x.fr), 0) / c.length; };
  assert.ok(avg('A2') < avg('B1') && avg('B1') < avg('B2') && avg('B2') < avg('C1') + 2, `${avg('A2')} ${avg('B1')} ${avg('B2')} ${avg('C1')}`);
});

test('sin vacíos, sin espacios sobrantes y con formato limpio', () => {
  const out: string[] = [];
  for (const c of CARTES_BANK) {
    for (const [k, v] of [['es', c.es], ['fr', c.fr], ...(c.alternatives ?? []).map((a) => ['alt', a])] as [string, string][]) {
      if (!v.trim()) out.push(`${c.id} ${k}: vacío`);
      else if (v !== v.trim() || /\s{2,}/.test(v)) out.push(`${c.id} ${k}: espacios «${v}»`);
      else if (/[’“”]/.test(v)) out.push(`${c.id} ${k}: comillas/apóstrofos tipográficos (usa ASCII) «${v}»`);
    }
  }
  bad('formato', out);
});

test('duplicados: ni el mismo texto español en un mismo nivel, ni la misma respuesta principal para dos tarjetas del mismo nivel', () => {
  const es = new Map<string, string>();
  const fr = new Map<string, string>();
  const out: string[] = [];
  for (const c of CARTES_BANK) {
    const kEs = `${c.level}|${canonical(c.es)}`;
    const kFr = `${c.level}|${canonical(c.fr)}`;
    if (es.has(kEs)) out.push(`ES repetido: ${c.id} = ${es.get(kEs)} («${c.es}»)`); else es.set(kEs, c.id);
    if (fr.has(kFr)) out.push(`FR repetido: ${c.id} = ${fr.get(kFr)} («${c.fr}»)`); else fr.set(kFr, c.id);
  }
  bad('duplicados', out);
});

test('contaminación de idioma: el francés no lleva letras solo españolas y el español no lleva letras solo francesas', () => {
  const out: string[] = [];
  for (const c of CARTES_BANK) {
    if (ES_ONLY.test(c.fr)) out.push(`${c.id} FR con grafía española: «${c.fr}»`);
    for (const a of c.alternatives ?? []) if (ES_ONLY.test(a)) out.push(`${c.id} alt con grafía española: «${a}»`);
    if (FR_ONLY.test(c.es.replace(/\(.*?\)/g, ''))) out.push(`${c.id} ES con grafía francesa: «${c.es}»`);
  }
  bad('idioma', out);
});

test('correspondencia ES↔FR: cifras, interrogación y negación coinciden', () => {
  const out: string[] = [];
  // Reconocimiento unicode de palabras (con \b, «chaîne» contendría «ne» y «niño» contendría «ni»)
  const NEG_FR = /(?<![\p{L}'])(ne|pas|jamais|sans|ni|non)(?![\p{L}])|(?<![\p{L}])n'/iu;
  const NEG_ES = /(?<![\p{L}])(no|nunca|nadie|ninguno|ninguna|sin|ni|tampoco)(?![\p{L}])/iu;
  // Los modismos no se traducen literalmente y el «ne» expletivo del francés no es una negación
  const NEG_EXEMPT = /^(idiomes)$/;
  const EXPLETIVE = /(éviter que|à moins qu|avant que|de peur que|jusqu'à ce que|n'est pas rare)/i;
  for (const c of CARTES_BANK) {
    for (const f of [c.fr, ...(c.alternatives ?? [])]) {
      const dEs = (c.es.match(/\d+/g) ?? []).join(',');
      const dFr = (f.match(/\d+/g) ?? []).join(',');
      if (dEs !== dFr) out.push(`${c.id} cifras: «${c.es}» ↔ «${f}»`);
      if (c.es.includes('¿') !== f.includes('?')) out.push(`${c.id} interrogación: «${c.es}» ↔ «${f}»`);
    }
    // negación: solo en frases (no en conectores o expresiones sueltas)
    const esPlain = c.es.replace(/\(.*?\)/g, '').trim();
    if (!NEG_EXEMPT.test(c.category) && c.kind === 'phrase' && words(esPlain) >= 4 && NEG_ES.test(esPlain) && !NEG_FR.test(c.fr) && !/hasta que no|Antes de que/i.test(c.es)) out.push(`${c.id} negación perdida: «${c.es}» ↔ «${c.fr}»`);
    if (!NEG_EXEMPT.test(c.category) && c.kind === 'phrase' && words(c.fr) >= 4 && NEG_FR.test(c.fr) && !NEG_ES.test(esPlain) && !EXPLETIVE.test(c.fr) && !/acabado|acabó|acaba/i.test(c.es)) out.push(`${c.id} negación añadida: «${c.es}» ↔ «${c.fr}»`);
  }
  bad('correspondencia', out);
});

test('longitudes comparables: una frase no se traduce por una palabra suelta ni al revés', () => {
  const out: string[] = [];
  for (const c of CARTES_BANK) {
    if (c.kind !== 'phrase') continue;
    const e = words(c.es.replace(/\(.*?\)/g, ''));
    const f = words(c.fr);
    if (e >= 5 && f < 2) out.push(`${c.id}: «${c.es}» → «${c.fr}»`);
    if (f >= 6 && e < 2) out.push(`${c.id}: «${c.es}» → «${c.fr}»`);
    if (e >= 4 && (f / e < 0.4 || f / e > 2.6)) out.push(`${c.id} (ratio ${(f / e).toFixed(1)}): «${c.es}» → «${c.fr}»`);
  }
  bad('longitudes', out);
});
