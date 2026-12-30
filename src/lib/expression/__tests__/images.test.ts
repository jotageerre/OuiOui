// Integridad de las imágenes de «Décris l'image»: ficheros reales, hash, licencia admitida, procedencia y reparto por nivel.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { IMAGE_ACTIVITIES } from '../../../content/expression.ts';
import { IMAGE_INFO } from '../../../content/expression-images-info.ts';

const root = new URL('../../../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('src/content/expression-images.manifest.json', root), 'utf8')) as {
  id: string; file: string; width: number; bytes: number; sha256: string; sourceUrl: string; source?: string; author: string; license: string; retrievedAt: string;
}[];
const OK = /^(cc0|public domain|pd[- ]|cc[- ]by(-sa)?[- ]\d)/i;

test('hay 72 imágenes y cada una existe, coincide su hash y pesa poco para el móvil', () => {
  assert.equal(manifest.length, 72);
  let total = 0;
  for (const m of manifest) {
    const f = new URL(m.file, root);
    assert.ok(existsSync(f), m.id);
    const data = readFileSync(f);
    assert.equal(createHash('sha256').update(data).digest('hex'), m.sha256, m.id);
    assert.equal(statSync(f).size, m.bytes);
    assert.ok(m.width <= 1000, `${m.id} ancho`);
    assert.ok(m.bytes < 400_000, `${m.id} pesa ${m.bytes}`);
    total += m.bytes;
  }
  assert.ok(total < 15_000_000, `total ${total}`);
});

test('toda imagen declara licencia admitida, autor y fuente https de Wikimedia Commons; sin URL externa de carga', () => {
  for (const m of manifest) {
    assert.match(m.license, OK, m.id);
    assert.ok(m.author.trim(), m.id);
    assert.match(m.sourceUrl, /^https:\/\//, m.id);
    const src = m.source ?? 'Wikimedia Commons';
    assert.match(src, /^(Wikimedia Commons|Openverse \()/, `${m.id}: fuente no admitida «${src}»`);
    if (src === 'Wikimedia Commons') assert.match(m.sourceUrl, /^https:\/\/commons\.wikimedia\.org\//, m.id);
    assert.ok(IMAGE_INFO[m.id], m.id);
  }
});

test('cada actividad con imagen apunta a una imagen del manifiesto y los niveles están equilibrados', () => {
  const ids = new Set(manifest.map((m) => m.id));
  const by: Record<string, number> = { A2: 0, B1: 0, B2: 0, C1: 0 };
  for (const a of IMAGE_ACTIVITIES) {
    if (!a.image || !ids.has(a.image.asset)) continue;
    assert.ok(a.image.alt_es.length > 20, `${a.id} alt`);
    assert.ok(a.scene_description && a.scene_description.length > 30, `${a.id} descripción`);
    by[a.level]++;
  }
  assert.deepEqual(by, { A2: 20, B1: 18, B2: 18, C1: 16 });
});
