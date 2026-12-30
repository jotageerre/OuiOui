// Safe migration pipeline: detección de RPC críticas, dry-run con rollback, firmas y permisos, y nunca aplicar si falla.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkAndMaybeApply, criticalTouched, dryRunSql, expectedChanges, migrationBody, signatureDiff, suitesFor, touchedFunctions,
} from '../migration-check/lib.mjs';

const MIG = `-- comentario: create or replace function public.get_home() no cuenta
begin;
create or replace function public.submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)
returns json language plpgsql security definer set search_path = '' as $$ begin return null; end; $$;
create or replace function public.mi_rpc_nueva() returns int language sql as $$ select 1 $$;
alter function public.finish_session(uuid) rename to _finish_session_core;
commit;`;

test('33 · detecta RPC críticas (crear, sustituir, renombrar) e ignora comentarios', () => {
  assert.deepEqual(touchedFunctions(MIG), ['_finish_session_core', 'finish_session', 'mi_rpc_nueva', 'submit_answer']);
  assert.deepEqual(criticalTouched(MIG), ['_finish_session_core', 'finish_session', 'submit_answer']);
  const { critical, suites } = suitesFor(MIG);
  assert.ok(critical.includes('submit_answer') && suites.includes('learning_path') && suites.includes('v10'), 'suites críticas obligatorias');
  assert.deepEqual(suitesFor('create or replace function public.get_delf_overview() returns json as $$ $$;').suites, ['learning_path'], 'solo humo');
  assert.deepEqual(criticalTouched('create trigger t after insert on public.exercise_attempts for each row execute function public._evidence_from_attempt();'),
    ['_evidence_from_attempt'], 'triggers que llaman a funciones críticas');
});

test('34 · el dry-run aplica la migración sin commit y termina SIEMPRE en rollback', () => {
  const sql = dryRunSql(MIG, 'begin;\ndo $$ begin assert true; end $$;\nselect \'X TESTS PASSED\' as result;\nrollback;');
  assert.ok(sql.startsWith('begin;') && sql.trimEnd().endsWith('rollback;'));
  assert.ok(!/^\s*commit\s*;/im.test(sql), 'nunca commit');
  assert.equal((sql.match(/^\s*begin\s*;/gim) ?? []).length, 1, 'una sola transacción');
  assert.ok(!/TESTS PASSED/.test(sql), 'la marca final de la suite se sustituye por la foto de firmas');
  assert.ok(!/^commit;$/m.test(migrationBody(MIG)));
});

const sig = (over = {}) => ({ 'submit_answer(p_session_id uuid, p_exercise_id bigint, p_answer jsonb)':
  { returns: 'json', secdef: true, config: 'search_path=""', anon: false, authenticated: true, service_role: true, ...over } });

test('36 · detecta regresiones de firma (tipo devuelto, security, search_path, desaparición)', () => {
  assert.deepEqual(signatureDiff(sig(), sig()), []);
  assert.match(signatureDiff(sig(), sig({ returns: 'jsonb' }))[0], /tipo devuelto json → jsonb/);
  assert.match(signatureDiff(sig(), sig({ secdef: false }))[0], /security definer → invoker/);
  assert.match(signatureDiff(sig(), sig({ config: '' }))[0], /configuración/);
  assert.match(signatureDiff(sig(), {})[0], /desaparece/);
  assert.deepEqual(signatureDiff(sig(), {}, ['submit_answer']), [], 'cambio declarado con @expect-change');
  assert.deepEqual(expectedChanges('-- @expect-change: submit_answer\nselect 1;'), ['submit_answer']);
});

test('37 · los permisos se conservan (y nada nuevo ejecutable por anon)', () => {
  assert.match(signatureDiff(sig(), sig({ authenticated: false }))[0], /permiso de authenticated true → false/);
  assert.match(signatureDiff(sig(), sig({ anon: true }))[0], /permiso de anon false → true/);
  const extra = { ...sig(), 'nueva()': { returns: 'void', secdef: true, config: '', anon: true, authenticated: true, service_role: true } };
  const p = signatureDiff(sig(), extra);
  assert.ok(p.some((x) => /nueva\(\): función nueva ejecutable por anon/.test(x)) && p.some((x) => /sin search_path/.test(x)));
});

test('35 · 38 · si una suite falla: se detiene, todo con rollback y NO se aplica en producción', async () => {
  const applied = [];
  const runs = [];
  const run = async (sql) => {
    runs.push(sql);
    return sql.includes('SUITE_ROTA') ? { ok: false, error: 'ERROR: P0004: assertion failed' } : { ok: true, sig: sig() };
  };
  const out = await checkAndMaybeApply({
    migrationSql: MIG, suites: ['ok_suite', 'rota', 'otra'], baseline: sig(), wantApply: true,
    readSuite: (n) => (n === 'rota' ? 'do $$ begin raise exception \'SUITE_ROTA\'; end $$;' : 'select 1;'),
    run, apply: async (s) => { applied.push(s); return { ok: true }; },
  });
  assert.equal(out.allOk, false);
  assert.equal(out.applied, false);
  assert.deepEqual(applied, [], 'nunca se aplica con un fallo');
  assert.equal(runs.length, 3, 'migración sola, ok_suite y rota; «otra» ya no se ejecuta');
  assert.ok(runs.every((s) => s.trimEnd().endsWith('rollback;')));
});

test('38 · una regresión de firma también impide aplicar; con todo bien se aplica una sola vez', async () => {
  const applied = [];
  const common = { migrationSql: MIG, suites: ['a'], readSuite: () => 'select 1;', wantApply: true, baseline: sig(),
    apply: async (s) => { applied.push(s); return { ok: true }; } };
  const bad = await checkAndMaybeApply({ ...common, run: async () => ({ ok: true, sig: sig({ authenticated: false }) }) });
  assert.equal(bad.applied, false);
  assert.equal(applied.length, 0);
  const good = await checkAndMaybeApply({ ...common, run: async () => ({ ok: true, sig: sig() }) });
  assert.equal(good.applied, true);
  assert.equal(applied.length, 1);
  assert.equal(applied[0], MIG, 'se aplica la migración tal cual (con su commit)');
  const dry = await checkAndMaybeApply({ ...common, wantApply: false, run: async () => ({ ok: true, sig: sig() }) });
  assert.equal(dry.applied, false, 'sin --apply solo se comprueba');
});

test('tocar una función del AI Gateway exige la suite ai_gateway', () => {
  const sql = 'create or replace function public._ai_claim(p_user uuid) returns jsonb as $$ $$;';
  assert.deepEqual(suitesFor(sql).suites, ['learning_path', 'ai_gateway', 'ai_credits', 'rewarded_ads']);
});
