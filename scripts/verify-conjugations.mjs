// VERIFICACIÓN INDEPENDIENTE de las conjugaciones: compara el motor de OuiOui con las tablas de fr.wiktionary.org
// («Conjugaison:français/<verbe>», licencia CC BY-SA). Se usa SOLO para verificar: no se copia ni se distribuye ningún dato
// (las tablas no entran en la app ni en el repositorio). Los verbos se consultan de uno en uno y con pausa.
//
//   node scripts/verify-conjugations.mjs [--only parler,finir] [--out ruta.json]
//
// Compara: participio presente y pasado, presente, imparfait, passé simple (si el motor lo tiene), futur simple,
// conditionnel présent y subjonctif présent. Informa de las diferencias; la decisión final sobre cada una es humana
// (una diferencia puede ser una variante legítima de la fuente).
import { writeFileSync } from 'node:fs';
import { conjugate } from '../src/lib/conjugation/engine.ts';
import { VERBS } from '../src/lib/conjugation/verbs.ts';

const UA = 'OuiOuiVerbCheck/1.0 (educational verification of verb tables)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--only')?.split(',');
const out = arg('--out');

async function page(base) {
  const u = 'https://fr.wiktionary.org/w/api.php?' + new URLSearchParams({ action: 'parse', page: `Conjugaison:français/${base}`, prop: 'text', format: 'json', formatversion: '2' });
  for (let a = 0; a < 5; a++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    if (r.ok) { const d = await r.json(); return d.parse?.text ?? null; }
    if (r.status === 404 || r.status === 400) return null;
    await sleep(4000 * (a + 1));
  }
  return null;
}

const lines = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<br\s*\/?>/g, '\n').replace(/<\/(tr|p|div|h\d|li|td)>/g, '\n')
  .replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&#123;/g, '{').replace(/&#125;/g, '}').replace(/&amp;/g, '&')
  .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

const PRON = /^(que |qu’)?(je|j’|tu|il\/elle\/on|il|elle|on|nous|vous|ils\/elles|ils|elles)\s*$/i;
const IPA = /^\\.*\\$|^\\/;
const TENSES = { 'Présent': 'present', 'Imparfait': 'imparfait', 'Passé simple': 'passe_simple', 'Futur simple': 'futur_simple' };

/** Devuelve { mode → { tense → [formas] } } con las formas simples (sin pronombre). */
function parse(text) {
  const L = lines(text);
  const res = {};
  let mode = null; let tense = null;
  const MODES = new Set(['Indicatif', 'Subjonctif', 'Conditionnel', 'Impératif']);
  for (let i = 0; i < L.length; i++) {
    const s = L[i];
    if (MODES.has(s)) { mode = s; tense = null; continue; }
    if (s === 'Présent' || s === 'Imparfait' || s === 'Passé simple' || s === 'Futur simple' || s === 'Passé' || s === 'Passé composé' || s === 'Plus-que-parfait' || s === 'Futur antérieur' || s === 'Passé antérieur') { tense = s; continue; }
    if (!mode || !tense) continue;
    if (PRON.test(s) || /^(que |qu’)?(j’|je|tu|il|elle|on|nous|vous|ils|elles)\b/i.test(s) && s.split(' ').length <= 3 && !IPA.test(s)) {
      // pronombre en una línea; la forma es la siguiente que no sea IPA. Con «j’»/«qu’il» la forma puede venir en la misma línea pegada
      const next = L[i + 1];
      if (next && !IPA.test(next)) {
        const key = `${mode}:${tense}`;
        (res[key] ??= []).push(next);
        i++;
      }
    }
  }
  const part = {};
  const m1 = text.match(/Participe[\s\S]{0,400}/);
  void m1;
  const idx = L.indexOf('Participe');
  if (idx >= 0) { part.pr = L[idx + 1]; part.pp = L[idx + 3]; }
  return { res, part };
}

const norm = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const raw = (cell) => cell.parts.filter((p) => p.role !== 'pron' && p.t !== 'ne' && p.t !== 'pas' && p.t !== 'que').map((p) => p.t).join('');

const report = [];
const verbs = VERBS.filter((v) => !only || only.includes(v.inf) || only.includes(v.base));
let n = 0;
for (const v of verbs) {
  n++;
  const html = await page(v.base);
  await sleep(1100);
  if (!html) { report.push({ verb: v.inf, status: 'sin-página' }); console.log(`${v.inf}: sin página`); continue; }
  const { res, part } = parse(html);
  const diffs = [];
  let compared = 0;
  const cmp = (label, mine, theirs) => { if (!theirs) return; compared++; if (norm(mine) !== norm(theirs)) diffs.push({ label, mine, theirs }); };
  if (part.pp) cmp('participe passé', v.pp, part.pp);
  if (part.pr && v.pr) cmp('participe présent', v.pr, part.pr);
  const mineOf = (tense) => { try { return conjugate(v, tense).map(raw); } catch { return null; } };
  const checks = [['present', 'Indicatif:Présent'], ['imparfait', 'Indicatif:Imparfait'], ['futur_simple', 'Indicatif:Futur simple'], ['conditionnel_present', 'Conditionnel:Présent'], ['subjonctif_present', 'Subjonctif:Présent'], ['passe_simple', 'Indicatif:Passé simple']];
  for (const [t, key] of checks) {
    const theirs = res[key];
    const mine = mineOf(t);
    if (!theirs || !mine || !mine.length) continue;
    if (v.impersonal) { cmp(t, mine[0], theirs[theirs.length >= 3 ? 2 : 0]); continue; }
    for (let i = 0; i < Math.min(6, mine.length, theirs.length); i++) cmp(`${t}[${i}]`, mine[i], theirs[i]);
  }
  report.push({ verb: v.inf, status: !compared ? 'sin-datos' : diffs.length ? 'diferencias' : 'ok', compared, diffs });
  console.log(`${v.inf}: [${compared}] ${diffs.length ? 'DIF ' + diffs.map((d) => `${d.label} «${d.mine}» ≠ «${d.theirs}»`).join(' · ') : 'ok'}`);
}
const bad = report.filter((r) => r.status === 'diferencias').length;
console.log(`\n${n} verbos · ${report.filter((r) => r.status === 'ok').length} coinciden · ${bad} con diferencias · ${report.filter((r) => r.status === 'sin-página').length} sin página · ${report.filter((r) => r.status === 'sin-datos').length} sin datos comparables`);
if (out) writeFileSync(out, JSON.stringify(report, null, 1));
