// Busca candidatos en Wikimedia Commons para cada escena de scripts/expression-scenes.mjs, comprueba la licencia de CADA
// fichero a partir de los metadatos oficiales de Commons, descarga una versión móvil (JPEG ~1000 px) y registra la
// procedencia. NO usa buscadores de imágenes genéricos. Nada se inventa: lo que no se puede comprobar, se descarta.
//
//   node scripts/fetch-expression-images.mjs search [--only id,id]     guarda candidatos en <TMP>/candidates.json
//   node scripts/fetch-expression-images.mjs download [--pick id=N,…]  descarga el candidato elegido (por defecto el 0)
//
// Licencias admitidas: dominio público, CC0, CC BY y CC BY-SA (con atribución). Se rechazan NC, ND, GFDL-solo, «fair use»,
// marcas de agua (por descripción/nombre), logotipos y ficheros que no sean JPEG fotográficos.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES } from './expression-scenes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.env.IMG_TMP;
if (!TMP) { console.error('Define IMG_TMP (directorio de trabajo fuera del repositorio)'); process.exit(1); }
mkdirSync(TMP, { recursive: true });
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'OuiOuiImageLicenseCheck/1.0 (educational app; license-verified image sourcing)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };

const OK_LICENSE = /^(cc0|public domain|pd[- ]|cc[- ]by(-sa)?[- ]\d)/i;
const BAD_LICENSE = /(nc|nd|gfdl|fair use|non-?commercial|no-?deriv)/i;
const BAD_TEXT = /(watermark|marca de agua|logo|stock photo|shutterstock|getty|alamy|screenshot|poster|map of|diagram|drawing|sketch|painting|cartoon)/i;
const stripHtml = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', ...params })}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.ok) return r.json();
    await sleep(6000 * (attempt + 1)); // 429/5xx: se espera más cada vez
  }
  throw new Error(`Commons API falló: ${params.gsrsearch ?? ''}`);
}

export function acceptable(info) {
  const m = info.extmetadata ?? {};
  const license = stripHtml(m.LicenseShortName?.value);
  const desc = `${stripHtml(m.ImageDescription?.value)} ${stripHtml(m.ObjectName?.value)} ${info.title ?? ''}`;
  if (!license || !OK_LICENSE.test(license) || BAD_LICENSE.test(license.replace(/^cc[- ]by(-sa)?/i, ''))) return { ok: false, why: `licencia «${license || 'desconocida'}»` };
  if (info.mime !== 'image/jpeg') return { ok: false, why: `tipo ${info.mime}` };
  if (BAD_TEXT.test(desc)) return { ok: false, why: 'descripción sospechosa (marca de agua/ilustración/logo)' };
  if (info.width < 1000 || info.height < 650) return { ok: false, why: 'resolución baja' };
  if (info.width < info.height) return { ok: false, why: 'vertical' };
  if (!stripHtml(m.Artist?.value)) return { ok: false, why: 'sin autor declarado' };
  return { ok: true };
}

async function search() {
  const only = arg('--only')?.split(',');
  const outFile = join(TMP, 'candidates.json');
  const out = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : {};
  for (const [id, level, , query] of SCENES) {
    if (only && !only.includes(id)) continue;
    if (!only && out[id]?.candidates?.length) continue; // reanuda lo ya buscado
    const words = query.split(' ');
    const attempts = [...new Set([query, words.slice(0, 3).join(' '), words.slice(0, 2).join(' ')])];
    const cands = [];
    try {
    for (const q of attempts) {
      if (cands.length >= 4) break;
      const data = await api({
        action: 'query', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '30',
        prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1000',
        iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|ObjectName|AttributionRequired',
      });
      const pages = Object.values(data.query?.pages ?? {}).sort((x, y) => (x.index ?? 0) - (y.index ?? 0));
      for (const p of pages) {
        const info = p.imageinfo?.[0];
        if (!info || cands.some((c) => c.title === p.title)) continue;
        const verdict = acceptable({ ...info, title: p.title });
        if (!verdict.ok) continue;
        const m = info.extmetadata;
        cands.push({
          title: p.title, pageUrl: info.descriptionurl, thumbUrl: info.thumburl, width: info.thumbwidth, height: info.thumbheight,
          origWidth: info.width, origHeight: info.height, license: stripHtml(m.LicenseShortName.value), licenseUrl: m.LicenseUrl?.value ?? null,
          author: stripHtml(m.Artist.value).slice(0, 160), credit: stripHtml(m.Credit?.value).slice(0, 160), description: stripHtml(m.ImageDescription?.value).slice(0, 200), query: q,
        });
        if (cands.length >= 6) break;
      }
      await sleep(1200);
    }
    } catch (e) { console.log(`${id}: ERROR ${e.message}`); writeFileSync(outFile, JSON.stringify(out, null, 1)); continue; }
    out[id] = { level, query, candidates: cands };
    console.log(`${id}: ${cands.length} candidatos`);
    writeFileSync(outFile, JSON.stringify(out, null, 1));
    await sleep(1500);
  }
  writeFileSync(outFile, JSON.stringify(out, null, 1));
}

async function download() {
  const picks = Object.fromEntries((arg('--pick') ?? '').split(',').filter(Boolean).map((x) => x.split('=')));
  const cands = JSON.parse(readFileSync(join(TMP, 'candidates.json'), 'utf8'));
  const dir = join(TMP, 'raw');
  mkdirSync(dir, { recursive: true });
  const chosen = {};
  for (const [id] of SCENES) {
    const c = cands[id]?.candidates?.[Number(picks[id] ?? 0)];
    if (!c) { console.log(`${id}: SIN candidato`); continue; }
    const file = join(dir, `${id}.jpg`);
    if (!existsSync(file) || picks[id] !== undefined) {
      let ok = false;
      for (let a = 0; a < 4 && !ok; a++) {
        const r = await fetch(c.thumbUrl, { headers: { 'User-Agent': UA } });
        if (r.ok) { writeFileSync(file, Buffer.from(await r.arrayBuffer())); ok = true; } else await sleep(2500 * (a + 1));
      }
      if (!ok) { console.log(`${id}: descarga fallida`); continue; }
      await sleep(900);
    }
    chosen[id] = { ...c, file, bytes: statSync(file).size, sha256: createHash('sha256').update(readFileSync(file)).digest('hex') };
    console.log(`${id}: ${(chosen[id].bytes / 1024).toFixed(0)} KB · ${c.license} · ${c.title}`);
  }
  writeFileSync(join(TMP, 'chosen.json'), JSON.stringify(chosen, null, 1));
}

const cmd = process.argv[2];
if (cmd === 'search') await search();
else if (cmd === 'download') await download();
else console.log('uso: search | download');
void root;
