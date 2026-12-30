// npm run check:release [-- --eas]
// Bloqueos de publicación (Google Play): FAIL = no se puede subir esta build; MANUAL = verificar fuera del repo.
// --eas: además consulta en EAS que el entorno «production» tiene las variables públicas de Supabase (red + sesión EAS).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGAL_CONFIG, missingLegalFields } from '../src/config/legal.ts';
import { ACCOUNT_DELETION } from '../src/i18n/content/account-deletion.ts';
import { LEGAL } from '../src/i18n/content/legal.ts';
import { buildLegalSite } from './build-legal-site.mjs';
import * as L from './release-check-lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const expo = JSON.parse(read('app.json')).expo;
const eas = JSON.parse(read('eas.json'));

function files(dir, exts) {
  return readdirSync(join(ROOT, dir)).flatMap((f) => {
    const p = join(ROOT, dir, f);
    if (statSync(p).isDirectory()) return f.startsWith('__') ? [] : files(join(dir, f), exts);
    return exts.some((e) => f.endsWith(e)) ? [[relative(ROOT, p).replace(/\\/g, '/'), readFileSync(p, 'utf8')]] : [];
  });
}
const png = (p) => (existsSync(join(ROOT, p)) ? L.pngInfo(readFileSync(join(ROOT, p))) : null);

const legalTexts = Object.values(LEGAL).flatMap((d) => [d.draftTitle, d.draftNotice, d.version, d.privacyTitle, d.termsTitle,
  ...[...d.privacy, ...d.terms].flatMap((s) => [s.title, ...s.paragraphs])]).filter(Boolean)
  .concat(Object.values(ACCOUNT_DELETION).flatMap((d) => [d.title, d.intro, ...d.sections.flatMap((s) => [s.title, ...s.items])]));

const site = buildLegalSite();
const siteStale = Object.entries(site).filter(([n, html]) => !existsSync(join(ROOT, 'legal-site', n)) || read(`legal-site/${n}`) !== html).map(([n]) => n);
const appCode = files('src', ['.ts', '.tsx']).concat([['app.json', read('app.json')], ['eas.json', read('eas.json')], ['app.config.js', read('app.config.js')]]);
const code = L.scanAppCode(appCode);
const siteSecrets = L.scanAppCode(Object.entries(site).map(([n, h]) => [`legal-site/${n}`, h])).secret;

const results = [
  { name: 'Package Android', ...L.checkPackage(expo) },
  { name: 'Versión / versionCode', ...L.checkVersion(expo, eas) },
  { name: 'Email de soporte', ...L.checkSupportEmail(expo) },
  { name: 'Scheme y deep link de recuperación', ...L.checkScheme(expo, existsSync(join(ROOT, 'src/app/reset-password.tsx'))) },
  { name: 'Datos legales del responsable', ...L.checkLegalConfig(missingLegalFields(LEGAL_CONFIG)) },
  { name: 'Marcadores en textos legales visibles', ...L.checkLegalTexts(legalTexts) },
  { name: 'URLs públicas (privacidad, borrado, términos)', ...L.checkPublicUrls(LEGAL_CONFIG.publicUrls) },
  { name: 'legal-site/ al día con la app', status: siteStale.length ? L.FAIL : L.PASS, detail: siteStale.length ? `regenera: npm run build:legal-site (${siteStale.join(', ')})` : '7 páginas' },
  { name: 'Sin localhost ni IPs de desarrollo', ...code.local },
  { name: 'Sin claves privadas (app y web)', ...(code.secret.status === L.FAIL ? code.secret : siteSecrets) },
  { name: 'Sin logs de depuración en release', ...L.scanDebugCode(files('src', ['.ts', '.tsx'])) },
  { name: '.env de la app (solo públicas, Supabase de producción)', ...(existsSync(join(ROOT, '.env')) ? L.checkEnv(read('.env')) : { status: L.FAIL, detail: 'falta .env' }) },
  { name: 'Permisos Android', ...L.checkPermissions(expo) },
  { name: 'Iconos', ...L.checkIcons({
    icon: png(expo.icon), adaptiveForeground: png(expo.android?.adaptiveIcon?.foregroundImage), monochrome: png(expo.android?.adaptiveIcon?.monochromeImage ?? ''),
    splash: png('assets/images/splash-icon.png'), playIcon: png('store-assets/play-icon-512.png') }) },
  { name: 'Perfiles de EAS', ...L.checkEasProfiles(eas) },
];

if (process.argv.includes('--eas')) {
  try {
    const out = execFileSync('npx', ['eas', 'env:list', '--environment', 'production'], { cwd: ROOT, encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const missing = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'].filter((k) => !new RegExp(`^${k}=`, 'm').test(out));
    results.push({ name: 'Variables del entorno «production» en EAS', status: missing.length ? L.FAIL : L.PASS,
      detail: missing.length ? `faltan: ${missing.join(', ')} (eas env:create --environment production …)` : 'presentes' });
  } catch {
    results.push({ name: 'Variables del entorno «production» en EAS', status: L.MANUAL, detail: 'no se pudo consultar EAS (¿sin sesión o sin red?)' });
  }
} else {
  results.push({ name: 'Variables del entorno «production» en EAS', status: L.MANUAL, detail: 'compruébalo con: npm run check:release -- --eas' });
}
results.push(
  { name: 'Plan de Groq y presupuestos de IA', status: L.MANUAL, detail: 'docs/groq-production-setup.md (plan Developer + ai:report)' },
  { name: 'Recuperación de contraseña en app instalada', status: L.MANUAL, detail: 'docs/device-test-matrix.md · flujo R1–R8 en una build preview/production' },
  { name: 'Data safety / contenido de la app en Play Console', status: L.MANUAL, detail: 'docs/google-play-data-safety.md' },
);

const width = Math.max(...results.map((r) => r.name.length));
for (const r of results) console.log(`${r.status.padEnd(6)} ${r.name.padEnd(width)}  ${r.detail}`);
const s = L.summarize(results);
console.log(`\n${s.ok ? 'RELEASE CHECK: sin bloqueos en el repo' : `RELEASE CHECK: ${s.fails} BLOQUEO(S)`} · ${s.manual} verificación(es) manual(es)`);
process.exit(s.ok ? 0 : 1);
