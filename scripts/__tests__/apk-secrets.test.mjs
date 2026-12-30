// Lo que acaba dentro del APK (todo EXPO_PUBLIC_* y la configuración de la app) no contiene secretos: solo la URL y la clave ANÓNIMA de Supabase
// (públicas por diseño, protegidas por RLS). AdMob no tiene secretos en la app: los App IDs/ad units no lo son y la verificación SSV usa las claves
// PÚBLICAS de Google; las ad units reales ni siquiera están en el cliente (las entrega el servidor).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const FORBIDDEN = /service_role|SERVICE_ROLE|sk-ant-|ANTHROPIC_API_KEY|GROQ_API_KEY|XAI_API_KEY|gsk_[A-Za-z0-9]{10,}|sb_secret_|BEGIN [A-Z ]*PRIVATE KEY/;

test('configuración que viaja en la app (app.json, app.config.js, eas.json, scripts/admob-config.js): sin secretos', () => {
  for (const f of ['app.json', 'app.config.js', 'eas.json', 'scripts/admob-config.js', '.env.example']) assert.ok(!FORBIDDEN.test(read(f)), f);
});

test('.env local: solo variables EXPO_PUBLIC_* y la clave de Supabase es la ANÓNIMA (nunca service_role)', { skip: !existsSync(join(ROOT, '.env')) }, () => {
  for (const line of read('.env').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#'))) {
    const [key, ...rest] = line.split('=');
    assert.match(key.trim(), /^EXPO_PUBLIC_[A-Z0-9_]+$/, `${key} no es pública`);
    const v = rest.join('=').trim();
    if (/^eyJ/.test(v)) {
      const role = JSON.parse(Buffer.from(v.split('.')[1], 'base64url').toString()).role;
      assert.equal(role, 'anon', `${key} lleva un JWT con rol ${role}`);
    }
    assert.ok(!FORBIDDEN.test(v), key);
  }
});

test('el código de la app (src/) no contiene claves ni URLs de proveedores de IA ni secretos de AdMob/Supabase', () => {
  const out = [];
  const walk = (dir) => { for (const e of readdirSyncSafe(dir)) { const p = join(dir, e.name); if (e.isDirectory()) { if (!/__/.test(e.name)) walk(p); } else if (/\.(ts|tsx)$/.test(e.name)) { if (FORBIDDEN.test(readFileSync(p, 'utf8'))) out.push(p); } } };
  walk(join(ROOT, 'src'));
  assert.deepEqual(out, []);
});

import { readdirSync } from 'node:fs';
function readdirSyncSafe(dir) { return readdirSync(dir, { withFileTypes: true }); }
