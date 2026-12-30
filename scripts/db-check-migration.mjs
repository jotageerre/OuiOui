#!/usr/bin/env node
// =====================================================================
// npm run db:check-migration -- <migración.sql> [--apply] [--suite nombre ...]
//
// 1. Foto de las funciones públicas (firma, tipo devuelto, security definer, search_path, permisos).
// 2. Detecta si la migración toca RPC críticas → «CRITICAL RPC MODIFIED» y exige las suites críticas.
// 3. Para cada suite: UNA transacción = migración (sin commit) + suite + foto de firmas → ROLLBACK siempre.
// 4. Compara firmas antes/después (salvo «-- @expect-change: función» en la migración).
// 5. Solo si TODO pasa y se pidió --apply, aplica la migración de verdad y ejecuta la suite de humo.
// Si algo falla: código 1 y NO se aplica nada.
// Usa la CLI de Supabase enlazada: SUPABASE_WORKDIR (directorio con el proyecto enlazado; por defecto, el actual).
// =====================================================================
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAndMaybeApply, SIGNATURE_SQL, suitesFor } from './migration-check/lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && a.endsWith('.sql'));
const wantApply = args.includes('--apply');
const extra = args.flatMap((a, i) => (a === '--suite' ? [args[i + 1]] : []));
if (!file || !existsSync(file)) {
  console.error('Uso: npm run db:check-migration -- supabase/migrations/<fichero>.sql [--apply] [--suite nombre]');
  process.exit(2);
}
const workdir = process.env.SUPABASE_WORKDIR;
const tmp = mkdtempSync(join(tmpdir(), 'ouioui-migcheck-'));

function query(sql) {
  const f = join(tmp, `q${Date.now()}${Math.random().toString(36).slice(2, 6)}.sql`);
  writeFileSync(f, sql, 'utf8');
  try {
    const out = execFileSync('supabase', ['db', 'query', '--linked', ...(workdir ? ['--workdir', workdir] : []), '-f', f],
      { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    const i = out.indexOf('{');
    const json = i >= 0 ? JSON.parse(out.slice(i)) : null;
    if (!json || json._tag === 'Error' || json.error) return { ok: false, error: (json?.error?.message ?? out).slice(0, 1500) };
    return { ok: true, rows: json.rows ?? [] };
  } catch (e) {
    const text = String(e.stdout ?? '') + String(e.stderr ?? '');
    const m = text.match(/ERROR:[^"\\]*/);
    return { ok: false, error: (m ? m[0] : text).slice(0, 1500) };
  }
}

const migrationSql = readFileSync(file, 'utf8');
const { critical, suites } = suitesFor(migrationSql, { extra });
console.log(`Migración: ${file}`);
if (critical.length) console.log(`⚠ CRITICAL RPC MODIFIED: ${critical.join(', ')} → suites críticas obligatorias`);
console.log(`Suites: ${suites.join(', ')}`);

const base = query(`${SIGNATURE_SQL};`);
if (!base.ok) { console.error('No se pudo leer la foto de firmas:', base.error); process.exit(1); }
const baseline = typeof base.rows[0].sig === 'string' ? JSON.parse(base.rows[0].sig) : base.rows[0].sig;
console.log(`Foto previa: ${Object.keys(baseline).length} funciones públicas`);

const readSuite = (name) => readFileSync(resolve(root, 'supabase/tests', `${name}.test.sql`), 'utf8');
const run = async (sql) => {
  const r = query(sql);
  if (!r.ok) return r;
  const sig = r.rows[0]?.sig;
  return { ok: true, sig: typeof sig === 'string' ? JSON.parse(sig) : sig };
};
const apply = async (sql) => query(sql);

const t0 = Date.now();
const out = await checkAndMaybeApply({ migrationSql, suites, readSuite, run, apply, baseline, wantApply });
for (const r of out.results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.suite}${r.error ? ` · ${r.error}` : ''}`);
  for (const p of r.sigProblems) console.log(`    firma: ${p}`);
}
if (!out.allOk) {
  console.error(`\nFALLO: la migración NO se ha aplicado (todo se ejecutó con rollback). ${out.applyError ?? ''}`);
  process.exit(1);
}
if (wantApply) {
  console.log('\nAplicada. Suite de humo después de aplicar:');
  const smoke = query(readSuite('learning_path'));
  console.log(smoke.ok ? '✓ learning_path' : `✗ learning_path · ${smoke.error}`);
  if (!smoke.ok) process.exit(1);
} else {
  console.log(`\nOK en ${Math.round((Date.now() - t0) / 1000)} s: se puede aplicar con --apply.`);
}
