// =====================================================================
// OuiOui · Safe migration pipeline — lógica pura (testeable sin base de datos)
//
// Regla nacida del incidente de la iteración 10 (submit_answer roto unos minutos en producción):
// NINGUNA migración que toque una RPC crítica se aplica sin ejecutar antes, en la MISMA transacción que la
// migración y siempre con ROLLBACK, las suites críticas y una comparación de firmas, seguridad y permisos.
// =====================================================================

/**
 * RPC y funciones internas críticas: las usa cada ejercicio, cada sesión o el progreso entero.
 * Cambiar cualquiera de estas exige las suites críticas (CRITICAL_SUITES).
 */
export const CRITICAL_RPCS = [
  'submit_answer', '_submit_answer_core', 'finish_session', '_finish_session_core', 'start_session', '_start_session_core',
  'start_review_session', 'start_topic_practice', 'get_home', 'get_review_plan', 'get_weekly_plan', 'get_weekly_coach',
  '_evidence_from_attempt', '_evidence_from_speaking', '_evidence_from_writing', '_record_learning', '_concept_state',
  '_concept_events', '_practice_pool', '_practice_counts', '_select_exercises', '_grade_final', '_public_exercise',
  '_localize_exercise', 'review_card', 'get_review_queue', 'get_review_counts', '_settle_game', '_lose_heart',
  '_plan_progress', '_build_week_items', '_budget_items', '_skill_scores',
];

/** Suites que se ejecutan siempre que cambia una RPC crítica (cada una en su propia transacción con la migración). */
export const CRITICAL_SUITES = ['learning_path', 'adaptive', 'learning_evidence', 'practice_progress_v8', 'learning_loop_v9', 'v10', 'srs_writing_rls'];
/** Suite mínima para cualquier migración (aunque no toque nada crítico). */
export const SMOKE_SUITES = ['learning_path'];

const norm = (s) => s.toLowerCase();

/** Funciones que una migración crea, sustituye, renombra o borra (nombre sin esquema). */
export function touchedFunctions(sql) {
  const out = new Set();
  const text = stripComments(sql);
  for (const m of text.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi)) out.add(norm(m[1]));
  for (const m of text.matchAll(/alter\s+function\s+(?:public\.)?([a-z_][a-z0-9_]*)\s*\([^)]*\)\s*rename\s+to\s+([a-z_][a-z0-9_]*)/gi)) {
    out.add(norm(m[1])); out.add(norm(m[2]));
  }
  for (const m of text.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi)) out.add(norm(m[1]));
  for (const m of text.matchAll(/create\s+(?:or\s+replace\s+)?trigger\s+[a-z0-9_]+\s+[\s\S]*?execute\s+function\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi)) out.add(norm(m[1]));
  return [...out].sort();
}

/** RPC críticas que toca la migración. */
export const criticalTouched = (sql, critical = CRITICAL_RPCS) => touchedFunctions(sql).filter((f) => critical.includes(f));

/** Quita comentarios SQL (-- y /* *​/) para que un nombre en un comentario no cuente. */
export function stripComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
}

/** Cuerpo de una migración sin su begin/commit de nivel superior (se ejecutará dentro de otra transacción). */
export function migrationBody(sql) {
  return sql.split('\n').filter((l) => !/^\s*(begin|commit|rollback)\s*;\s*$/i.test(l)).join('\n');
}

/** Cuerpo de una suite sin su begin/rollback ni la selección final de «PASSED». */
export function suiteBody(sql) {
  return sql.split('\n').filter((l) => !/^\s*(begin|commit|rollback)\s*;\s*$/i.test(l) && !/^\s*select\s+'[^']*passed[^']*'\s+as\s+result\s*;\s*$/i.test(l)).join('\n');
}

/** Consulta que captura firma, tipo devuelto, security definer, search_path y permisos de las funciones públicas. */
export const SIGNATURE_SQL = `select coalesce(json_object_agg(k, v), '{}'::json) as sig from (
  select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as k,
         json_build_object('returns', pg_get_function_result(p.oid), 'secdef', p.prosecdef,
           'config', coalesce(array_to_string(p.proconfig, ','), ''),
           'anon', has_function_privilege('anon', p.oid, 'execute'),
           'authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
           'service_role', has_function_privilege('service_role', p.oid, 'execute')) as v
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f') x`;

/**
 * Transacción de prueba: migración + suite + firmas, y SIEMPRE rollback. Nunca contiene commit.
 * Si cualquier assert de la suite falla, la transacción aborta y la CLI devuelve ERROR.
 */
export function dryRunSql(migrationSql, suiteSql) {
  const body = [
    'begin;',
    '-- ===== migración en prueba (sin commit)',
    migrationBody(migrationSql),
    ...(suiteSql ? ['-- ===== suite', suiteBody(suiteSql), 'reset role;'] : []),
    '-- ===== firmas después de la migración',
    `${SIGNATURE_SQL};`,
    'rollback;',
  ].join('\n');
  if (/^\s*commit\s*;/im.test(body)) throw new Error('el dry-run no puede contener commit');
  return body;
}

/** Declaraciones de cambios esperados en la migración: «-- @expect-change: nombre_funcion». */
export const expectedChanges = (sql) => [...sql.matchAll(/--\s*@expect-change:\s*([a-z_][a-z0-9_]*)/gi)].map((m) => norm(m[1]));

/**
 * Compara firmas antes / después. Errores: una función existente que desaparece, cambia de tipo devuelto, deja de ser
 * security definer, pierde su search_path o cambia permisos (salvo que la migración lo declare con @expect-change).
 * Las funciones nuevas no son error.
 */
export function signatureDiff(before, after, expected = []) {
  const problems = [];
  const name = (k) => k.slice(0, k.indexOf('('));
  for (const [k, b] of Object.entries(before)) {
    const a = after[k];
    if (expected.includes(name(k))) continue;
    if (!a) {
      problems.push(`${k}: desaparece (firma cambiada o borrada)`);
      continue;
    }
    if (a.returns !== b.returns) problems.push(`${k}: tipo devuelto ${b.returns} → ${a.returns}`);
    if (a.secdef !== b.secdef) problems.push(`${k}: security ${b.secdef ? 'definer' : 'invoker'} → ${a.secdef ? 'definer' : 'invoker'}`);
    if (a.config !== b.config) problems.push(`${k}: configuración «${b.config}» → «${a.config}»`);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      if (a[role] !== b[role]) problems.push(`${k}: permiso de ${role} ${b[role]} → ${a[role]}`);
    }
  }
  // Nunca una función nueva ejecutable por anon, ni una security definer sin search_path fijo
  for (const [k, a] of Object.entries(after)) {
    if (before[k]) continue;
    if (a.anon) problems.push(`${k}: función nueva ejecutable por anon`);
    if (a.secdef && !/search_path=/.test(a.config)) problems.push(`${k}: security definer sin search_path`);
  }
  return problems;
}

/**
 * Funciones del AI Gateway (iteración 13): cuotas, reservas atómicas y coste. Tocarlas exige su suite propia
 * (ai_gateway) además de la de humo: un fallo aquí puede dejar sin IA a todos o dejar pasar ráfagas sin límite.
 */
export const AI_GATEWAY_RPCS = ['_ai_claim', '_ai_finalize', '_ai_finalize_core', '_ai_reject', '_ai_reap_stale', '_ai_cost', 'get_my_ai_allowance',
  '_ai_credit_day', '_ai_credit_resets_at', '_ai_credit_state', '_ai_credit_check', '_ai_credit_refund', '_ai_grant_credit', 'get_my_ai_credits',
  '_ai_extra_state', '_ai_ad_prepare', '_ai_ad_redeem'];
// v15: las funciones de créditos comparten la suite ai_credits (además de ai_gateway)
export const AI_GATEWAY_SUITES = ['ai_gateway', 'ai_credits', 'rewarded_ads'];

/** Suites a ejecutar para una migración. */
export function suitesFor(sql, { critical = CRITICAL_RPCS, extra = [] } = {}) {
  const crit = criticalTouched(sql, critical);
  const ai = touchedFunctions(sql).some((f) => AI_GATEWAY_RPCS.includes(f)) ? AI_GATEWAY_SUITES : [];
  return { critical: crit, suites: [...new Set([...(crit.length ? CRITICAL_SUITES : SMOKE_SUITES), ...ai, ...extra])] };
}

/**
 * Orquestación (inyectable para tests): ejecuta cada dry-run; aplica SOLO si todo pasó y se pidió --apply.
 * run(sql) → { ok, error?, sig? } · apply(sql) → { ok, error? }
 */
export async function checkAndMaybeApply({ migrationSql, suites, readSuite, run, apply, baseline, wantApply }) {
  const results = [];
  const expected = expectedChanges(migrationSql);
  for (const suite of [null, ...suites]) {
    const r = await run(dryRunSql(migrationSql, suite ? readSuite(suite) : null));
    const sigProblems = r.ok && r.sig ? signatureDiff(baseline, r.sig, expected) : [];
    results.push({ suite: suite ?? '(solo migración)', ok: r.ok && sigProblems.length === 0, error: r.error, sigProblems });
    if (!r.ok || sigProblems.length) break;   // al primer fallo no se sigue
  }
  const allOk = results.every((x) => x.ok);
  let applied = false;
  if (allOk && wantApply) {
    const a = await apply(migrationSql);
    if (!a.ok) return { results, allOk: false, applied: false, applyError: a.error };
    applied = true;
  }
  return { results, allOk, applied };
}
