// Verificación INDEPENDIENTE del auxiliar del passé composé contra fr.wiktionary (solo lectura; no se copia ningún dato).
//   node scripts/verify-aux.mjs [--sample 40] [--out ruta.json]
// Compara el auxiliar del motor (avoir / etre / both) con el que figura en la tabla «Passé composé» de la fuente.
import { writeFileSync } from 'node:fs';
import { VERBS } from '../src/lib/conjugation/verbs.ts';

const UA = 'OuiOuiVerbCheck/1.0 (educational verification of verb tables)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const sample = Number(arg('--sample', '40'));
const out = arg('--out', null);

async function page(base) {
  const u = 'https://fr.wiktionary.org/w/api.php?' + new URLSearchParams({ action: 'parse', page: `Conjugaison:français/${base}`, prop: 'text', format: 'json', formatversion: '2' });
  for (let a = 0; a < 5; a++) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (r.ok) { const d = await r.json(); return d.parse?.text ?? null; }
      if (r.status === 404 || r.status === 400) return null;
    } catch { /* reintento */ }
    await sleep(4000 * (a + 1));
  }
  return null;
}
const lines = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<br\s*\/?>/g, '\n').replace(/<\/(tr|p|div|h\d|li|td)>/g, '\n')
  .replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

function sourceAux(html) {
  const L = lines(html);
  const i = L.findIndex((x) => x === 'Passé composé');
  if (i < 0) return null;
  const seg = L.slice(i, i + 8).join(' ').toLowerCase().replace(/’/g, "'");
  const hasAvoir = /\bj'ai\b|\btu as\b/.test(seg), hasEtre = /\bje suis\b|\btu es\b/.test(seg);
  return hasAvoir && hasEtre ? 'both' : hasEtre ? 'etre' : hasAvoir ? 'avoir' : null;
}

const base = VERBS.filter((v) => !v.pronominal);
const special = base.filter((v) => v.aux !== 'avoir');
const regular = base.filter((v) => v.aux === 'avoir');
// muestra reproducible de verbos con avoir (cada k-ésimo)
const step = Math.max(1, Math.floor(regular.length / sample));
const picked = [...special, ...regular.filter((_, i) => i % step === 0).slice(0, sample)];
const rows = [];
for (const v of picked) {
  const html = await page(v.base);
  await sleep(1100);
  const src = html ? sourceAux(html) : null;
  const mine = v.aux;
  const status = src === null ? 'sin-dato' : src === mine ? 'ok' : 'DIFERENCIA';
  rows.push({ verb: v.inf, mine, source: src, status });
  console.log(`${v.inf}: motor=${mine} fuente=${src ?? '—'} ${status}`);
}
console.log(`\n${rows.length} verbos · ${rows.filter((r) => r.status === 'ok').length} coinciden · ${rows.filter((r) => r.status === 'DIFERENCIA').length} con diferencias · ${rows.filter((r) => r.status === 'sin-dato').length} sin dato`);
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
