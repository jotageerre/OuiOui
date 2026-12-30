// Busca candidatas en Openverse (API pública, solo licencias CC0 / dominio público / CC BY / CC BY-SA) para las escenas de
// «Décris l'image» que aún no tienen imagen. NO acepta nada por sí solo: deja candidatas y metadatos para REVISIÓN VISUAL.
//   node scripts/fetch-openverse-images.mjs <directorioTemporal> [--only img-a2-classe,...]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SCENES } from './expression-scenes.mjs';

const tmp = process.argv[2];
if (!tmp) { console.error('uso: node scripts/fetch-openverse-images.mjs <dir> [--only ids]'); process.exit(2); }
const oi = process.argv.indexOf('--only');
const only = oi > 0 ? process.argv[oi + 1].split(',') : null;
const accepted = JSON.parse(readFileSync(new URL('./expression-images-accepted.json', import.meta.url), 'utf8'));
const EXTRA = { // consultas alternativas (EN) por escena
  'img-a2-classe': ['school classroom students', 'classroom children teacher'], 'img-a2-boulangerie': ['bakery shop interior', 'baker bread shelves'],
  'img-b1-musee': ['museum visitors gallery', 'people looking at paintings museum'], 'img-b1-concert': ['concert crowd stage', 'live music concert audience'],
  'img-b1-port': ['harbour boats port', 'fishing port boats quay'], 'img-b1-pharmacie': ['pharmacy counter', 'drugstore shelves medicine', 'pharmacist customer'],
  'img-b1-cafe-etudiants': ['students cafe talking', 'students laptops coffee shop'], 'img-b2-entretien': ['job interview office', 'business interview two people'],
  'img-b2-solaire': ['solar panels field', 'solar power plant'], 'img-b2-agriculture': ['farmer field tractor', 'agriculture harvest field'],
  'img-b2-marche-bio': ['organic market stall', 'farmers market vegetables'], 'img-b2-reunion': ['business meeting table', 'office meeting people'],
  'img-c1-ecole-numerique': ['students using laptops in class', 'school computer lab pupils', 'tablet classroom students'], 'img-c1-usine-robots': ['assembly line factory workers', 'car factory robots welding', 'industrial robot arm factory'],
  'img-c1-metro-bonde': ['subway passengers train interior', 'commuters metro platform', 'crowded train commuters'], 'img-c1-seniors': ['elderly people group', 'senior citizens together'],
  'img-c1-open-space-silencieux': ['open plan office employees', 'office desks computers workers', 'coworking space people laptops'], 'img-c1-presse': ['newspapers press reading', 'journalist newsroom'],
};
const pending = SCENES.filter((s) => !(s[0] in accepted) && (!only || only.includes(s[0])));
mkdirSync(join(tmp, 'raw'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'OuiOuiImageSourcing/1.0 (educational app; license-checked)';
const cand = {};
for (const [id, , , q0] of pending) {
  cand[id] = [];
  for (const q of [q0, ...(EXTRA[id] ?? [])]) {
    const u = 'https://api.openverse.org/v1/images/?' + new URLSearchParams({ q, license: 'cc0,pdm,by,by-sa', category: 'photograph', page_size: '8', mature: 'false' });
    let d = null;
    for (let a = 0; a < 4 && !d; a++) {
      const r = await fetch(u, { headers: { 'User-Agent': UA } }).catch(() => null);
      if (r?.ok) d = await r.json(); else await sleep(3000 * (a + 1));
    }
    await sleep(1500);
    for (const x of d?.results ?? []) {
      if (cand[id].some((c) => c.id === x.id)) continue;
      if ((x.width ?? 0) < 700) continue;
      cand[id].push({ id: x.id, title: x.title, creator: x.creator, license: x.license, version: x.license_version, licenseUrl: x.license_url, landing: x.foreign_landing_url, source: x.source, provider: x.provider, url: x.url, thumb: x.thumbnail, w: x.width, h: x.height });
    }
    if (cand[id].length >= 8) break;
  }
  let n = 0;
  for (const c of cand[id].slice(0, 8)) {
    const f = join(tmp, 'raw', `${id}__${++n}.jpg`);
    if (!existsSync(f)) {
      try { const r = await fetch(c.thumb || c.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }); if (r.ok) writeFileSync(f, Buffer.from(await r.arrayBuffer())); } catch { /* sin imagen */ }
      await sleep(400);
    }
    c.file = f;
  }
  console.log(id, cand[id].length, 'candidatas');
}
writeFileSync(join(tmp, 'ov_candidates.json'), JSON.stringify(cand, null, 1));
