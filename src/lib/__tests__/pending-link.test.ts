// 17 · Deep links: inválidos → nada (pantalla «no existe»); privados sin sesión → continuar solo a destinos seguros.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeContinuePath, setPendingPath, takePendingPath } from '../pending-link.ts';

test('destinos conocidos de la app se aceptan desde cualquier esquema', () => {
  assert.equal(safeContinuePath('ouiouiapp://delf/history'), '/delf/history');
  assert.equal(safeContinuePath('exp://192.168.0.10:8081/--/missions/3'), '/missions/3');
  assert.equal(safeContinuePath('/favorites/'), '/favorites');
  assert.equal(safeContinuePath('ouiouiapp://delf/2b1c3d4e-0000-4000-8000-000000000001'), '/delf/2b1c3d4e-0000-4000-8000-000000000001');
});

test('nunca se continúa a auth, recuperación, tokens ni rutas desconocidas', () => {
  for (const bad of ['ouiouiapp://reset-password', 'ouiouiapp://login', 'ouiouiapp://#access_token=abc&type=recovery',
    'ouiouiapp://delf?x=1', 'ouiouiapp://ruta-que-no-existe', 'ouiouiapp://missions/../../login', 'ouiouiapp://delete-account',
    'https://evil.example/delf', '', null]) {
    assert.equal(safeContinuePath(bad), null, String(bad));
  }
});

test('el destino pendiente se usa una sola vez', () => {
  setPendingPath('ouiouiapp://carnet');
  assert.equal(takePendingPath(), '/carnet');
  assert.equal(takePendingPath(), null);
  setPendingPath('ouiouiapp://reset-password');
  assert.equal(takePendingPath(), null, 'un destino no seguro ni se guarda');
});
