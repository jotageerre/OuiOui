// Descarga los ORIGINALES de las candidatas de Openverse que se han aprobado tras la revisión visual y escribe su procedencia
// en chosen_openverse.json (mismo formato que build-expression-images.py). No decide nada: la lista la fija una persona/revisión.
//   node scripts/accept-openverse-images.mjs <dirOv1> <dirOv2> <dirOv3> <dirSalida>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [d1, d2, d3, outDir] = process.argv.slice(2);
if (!outDir) { console.error('uso: node scripts/accept-openverse-images.mjs <ov1> <ov2> <ov3> <salida>'); process.exit(2); }
const load = (d) => JSON.parse(readFileSync(join(d, 'ov_candidates.json'), 'utf8'));
const src = [load(d1), load(d2), load(d3)];
// DESCARTADAS por procedencia no verificable: 5 fotos de la cuenta de Flickr «EU-Ukraine cooperation» (aspecto de stock; no consta que
// quien las sube sea el autor, así que su licencia CC BY-SA no es fiable).
// [id final, índice del directorio, id de escena en el directorio, nº de la candidata (1-based, como en la hoja de contactos), nota de la revisión]
const ACCEPT = [
  ['img-a2-classe', 0, 'img-a2-classe', 5, 'aula antigua en sepia con alumnos y profesor'],
  ['img-a2-boulangerie', 0, 'img-a2-boulangerie', 1, 'mostrador de panadería con clientes esperando'],
  ['img-b1-musee', 0, 'img-b1-musee', 8, 'sala de museo con cuadros y dos visitantes'],
  ['img-b1-concert', 0, 'img-b1-concert', 6, 'grupo en un escenario con teclados y guitarra'],
  ['img-b1-port', 0, 'img-b1-port', 4, 'puerto pesquero con barco de rescate y casas'],
  ['img-b2-reunion', 0, 'img-b2-reunion', 8, 'reunión de personas sentadas en mesas con cuadernos'],
  ['img-b2-solaire', 0, 'img-b2-solaire', 7, 'operario con casco y chaleco entre paneles solares'],
  ['img-b2-entretien', 0, 'img-b2-entretien', 8, 'dos mujeres conversan en una mesa con cuadernos'],
  ['img-c1-seniors', 0, 'img-c1-seniors', 1, 'dos personas mayores sonríen en un evento al aire libre'],
  ['img-c1-open-space', 2, 'img-c1-open-space-silencieux', 6, 'hombre con portátil en una oficina abierta tipo loft'],
];
const LIC = { by: 'CC BY', 'by-sa': 'CC BY-SA', cc0: 'CC0', pdm: 'Public Domain Mark' };
mkdirSync(join(outDir, 'raw'), { recursive: true });
const chosen = {}, accepted = {};
const UA = 'OuiOuiImageSourcing/1.0 (educational app; license-checked)';
for (const [id, di, sceneId, n, scene] of ACCEPT) {
  const c = src[di][sceneId][n - 1];
  if (!c) throw new Error(`sin candidata ${sceneId}#${n}`);
  const r = await fetch(c.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`descarga ${id}: ${r.status}`);
  const file = join(outDir, 'raw', `${id}.jpg`);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  const license = `${LIC[c.license] ?? c.license}${c.version ? ' ' + c.version : ''}`.trim();
  chosen[id] = { title: c.title || id, pageUrl: c.landing, author: c.creator || 'Autor no indicado', license, licenseUrl: c.licenseUrl ?? null, file, source: `Openverse (${c.provider ?? c.source})` };
  accepted[id] = { reviewedOn: '2026-11-25', scene };
  console.log(id, license, '·', c.creator, '·', c.provider);
  await new Promise((s) => setTimeout(s, 500));
}
writeFileSync(join(outDir, 'chosen_openverse.json'), JSON.stringify(chosen, null, 1));
writeFileSync(join(outDir, 'accepted_openverse.json'), JSON.stringify(accepted, null, 1));
