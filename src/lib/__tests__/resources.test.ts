import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterResources, isOpenable, RESOURCES, SECTIONS } from '../../content/resources.ts';

test('los 11 recursos del documento están, con ids únicos y URL https', () => {
  assert.equal(RESOURCES.length, 11);
  assert.equal(new Set(RESOURCES.map((r) => r.id)).size, RESOURCES.length);
  const required = ['lexpress.fr', '20minutes.fr', 'nouvelobs.com', 'leparisien.fr', 'francetvinfo.fr', 'franceinter.fr', 'tv5mondeplus.com', 'rfi.fr', 'lepointdufle.net', 'leconjugueur.lefigaro.fr', 'francaisfacile.com'];
  for (const host of required) assert.ok(RESOURCES.some((r) => r.url.includes(host)), host);
  for (const r of RESOURCES) {
    assert.match(r.url, /^https:\/\//);
    assert.match(r.openUrl, /^https:\/\//);
  }
});

test('cada recurso tiene la información pedida: descripción, tipo, nivel, competencias, consejos y acceso', () => {
  for (const r of RESOURCES) {
    assert.ok(r.description.length > 20, r.id);
    assert.ok(r.contentType, r.id);
    assert.ok(r.levels.length >= 1, r.id);
    assert.ok(r.skills.length >= 1, r.id);
    assert.ok(r.tips.length >= 1, r.id);
    assert.ok(['free', 'partial', 'paid', 'account'].includes(r.access), r.id);
    assert.ok(r.accessNote.length > 10, r.id);
    assert.ok(r.linkCheck.date && r.linkCheck.note, r.id);
    assert.ok(SECTIONS.includes(r.section), r.id);
    if (r.section === 'oral') assert.ok(r.transcripts, `${r.id}: falta decir si hay transcripción/subtítulos`);
  }
});

test('la comprobación de enlaces es honesta: un 403 se documenta como no verificado, no como correcto', () => {
  const tv5 = RESOURCES.find((r) => r.id === 'tv5mondeplus')!;
  assert.equal(tv5.linkCheck.status, 403);
  assert.match(tv5.linkCheck.note, /403/);
  assert.ok(RESOURCES.filter((r) => r.id !== 'tv5mondeplus').every((r) => r.linkCheck.status === 200));
});

test('filtros por nivel, competencia, sección y favoritos', () => {
  const none = { level: null, skill: null, section: null, onlyFavorites: false };
  assert.equal(filterResources(RESOURCES, none, []).length, 11);
  const a2 = filterResources(RESOURCES, { ...none, level: 'A2' }, []);
  assert.ok(a2.length > 0 && a2.every((r) => r.levels.includes('A2')));
  assert.ok(a2.some((r) => r.id === 'rfi-facile'));
  const conj = filterResources(RESOURCES, { ...none, skill: 'conjugaison' }, []);
  assert.ok(conj.some((r) => r.id === 'leconjugueur'));
  assert.equal(filterResources(RESOURCES, { ...none, section: 'oral' }, []).length, 4);
  assert.deepEqual(filterResources(RESOURCES, { ...none, onlyFavorites: true }, ['lepointdufle']).map((r) => r.id), ['lepointdufle']);
  assert.equal(filterResources(RESOURCES, { ...none, onlyFavorites: true }, []).length, 0);
});

test('solo se abren enlaces https de los dominios del catálogo', () => {
  assert.equal(isOpenable('https://www.lepointdufle.net/'), true);
  assert.equal(isOpenable('https://www.franceinfo.fr/replay-radio/emissions-podcasts.html'), true);
  assert.equal(isOpenable('http://www.lepointdufle.net/'), false);
  assert.equal(isOpenable('https://evil.example/'), false);
  assert.equal(isOpenable('javascript:alert(1)'), false);
  assert.equal(isOpenable('not a url'), false);
});

test('sin logotipos, imágenes ni contenido de terceros embebido', () => {
  const dump = JSON.stringify(RESOURCES);
  assert.ok(!/\.(png|jpg|jpeg|svg|gif|mp3|mp4)\b/i.test(dump));
  assert.ok(!/convenio|acuerdo de colaboraci|socio oficial|partner/i.test(dump));
});
