// Enlaces profundos desmesurados o con porcentajes mal formados en masa se descartan; los normales pasan.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOversizedLink, MAX_LINK_LENGTH } from '../link-guard.ts';

test('rutas normales de la app no se consideran desmesuradas', () => {
  assert.equal(isOversizedLink('ouiouiapp://delf/history'), false);
  assert.equal(isOversizedLink('/missions/3?from=home'), false);
  assert.equal(isOversizedLink('x'.repeat(MAX_LINK_LENGTH)), false);
});

test('un enlace con miles de secuencias % mal formadas se descarta', () => {
  assert.equal(isOversizedLink('ouiouiapp://x?a=' + '%E0%A4%A'.repeat(5000)), true);
  assert.equal(isOversizedLink('x'.repeat(MAX_LINK_LENGTH + 1)), true);
});

test('valores no textuales no rompen la comprobación', () => {
  assert.equal(isOversizedLink(null), false);
  assert.equal(isOversizedLink(undefined), false);
});
