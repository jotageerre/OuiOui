// Adaptador Anthropic (Claude Haiku 5.5) y créditos de IA con proveedor FALSO: nunca se llama a la API real ni se gasta cuota.
// Cubre: forma exacta de la petición, lectura de la respuesta, clasificación de errores, uso real, operación de crédito (opKey),
// y que ningún secreto acaba en el registro de uso, en los errores ni en la app.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { claimCode, GatewayError } from '../ai/errors.ts';
import { type GatewayDeps, runJson } from '../ai/gateway.ts';
import { ANTHROPIC_VERSION, anthropicSchema, providersFromKeys } from '../ai/providers.ts';
import { AI_FEATURES } from '../ai/registry.ts';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');
const KEY = 'sk-ant-api03-FAKEFAKEFAKEFAKEFAKE';
const CLAIM = { ok: true, usage_id: 9, provider: 'anthropic', model: 'claude-haiku-5-5', kind: 'llm', timeout_ms: 300, max_retries: 1,
  max_output_tokens: 500, max_input_chars: 4000, max_context_chars: null, max_audio_seconds: null, essential: true, budget_level: 'normal' };

interface Sent { url: string; headers: Record<string, string>; body: Record<string, unknown> }
type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

function setup(replies: Reply[], claim: Record<string, unknown> = CLAIM) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const sent: Sent[] = [];
  const f = async (url: string, init: RequestInit) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    const r = replies.shift() ?? { status: 500 };
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {}), { status: r.status, headers: r.headers });
  };
  const d: GatewayDeps = {
    rpc: async (fn, args) => { calls.push({ fn, args }); return { data: fn === '_ai_claim' ? claim : { ok: true }, error: null }; },
    providers: providersFromKeys({ groq: null, xai: null, anthropic: KEY }, f),
    sleep: async () => {},
  };
  return { d, calls, sent };
}

const msg = (content: unknown, extra: Record<string, unknown> = {}, inTok = 300, outTok = 120) => ({
  status: 200,
  body: { id: 'msg_x', type: 'message', role: 'assistant', stop_reason: 'end_turn',
    content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: JSON.stringify(content) }],
    usage: { input_tokens: inTok, output_tokens: outTok }, ...extra },
});
const ctx = { userId: 'u1', feature: 'evaluate_writing' as const, requestId: 'writing:s1', inputSize: 50 };
const schema = {
  type: 'object',
  properties: {
    overall_score: { type: 'integer', minimum: 0, maximum: 100 },
    summary: { type: 'string', minLength: 2, maxLength: 200 },
    errors: { type: 'array', minItems: 0, maxItems: 8, items: { type: 'object', properties: { original: { type: 'string', maxLength: 300 } } } },
    minimum: { type: 'string' },   // una PROPIEDAD llamada «minimum» no debe borrarse
  },
};
const req = { instructions: 'Corrige el texto', input: '<alumno>Je suis allé</alumno>', schemaName: 'writing_evaluation', schema, safetyId: 'anon-123' };
const ok = (d: unknown) => (d && typeof d === 'object' && 'overall_score' in d ? { ok: true as const, value: d } : { ok: false as const, errors: ['x'] });
const finalizeOf = (calls: { fn: string; args: Record<string, unknown> }[]) => calls.find((c) => c.fn === '_ai_finalize')!.args;

test('A1 · petición: API oficial, versión fija, modelo del servidor, esquema estricto y sin parámetros prohibidos', async () => {
  const { d, sent, calls } = setup([msg({ overall_score: 80 })]);
  const r = await runJson(d, ctx, req, ok);
  assert.deepEqual(r.value, { overall_score: 80 });
  const s = sent[0];
  assert.equal(s.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(s.headers['x-api-key'], KEY);
  assert.equal(s.headers['anthropic-version'], ANTHROPIC_VERSION);
  assert.equal(ANTHROPIC_VERSION, '2026-10-21');
  assert.equal(s.body.model, 'claude-haiku-5-5');
  assert.equal(s.body.system, 'Corrige el texto');
  assert.deepEqual(s.body.messages, [{ role: 'user', content: '<alumno>Je suis allé</alumno>' }]);
  assert.equal((s.body.metadata as { user_id: string }).user_id, 'anon-123');
  assert.ok((s.body.max_tokens as number) > 500, 'margen para el razonamiento');
  for (const banned of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice']) assert.ok(!(banned in s.body), `sin ${banned}`);
  assert.notEqual((s.body.messages as { role: string }[]).at(-1)!.role, 'assistant', 'sin prefill');
  const oc = s.body.output_config as { effort: string; format: { type: string; schema: Record<string, unknown> } };
  assert.equal(oc.effort, 'medium');
  assert.equal(oc.format.type, 'json_schema');
  // uso REAL reconciliado
  const f = finalizeOf(calls);
  assert.equal(f.p_status, 'ok');
  assert.equal(f.p_input_tokens, 300);
  assert.equal(f.p_output_tokens, 120);
});

test('A2 · esquema: sin restricciones que Anthropic rechaza, objetos cerrados y propiedades homónimas intactas', () => {
  const out = anthropicSchema(schema) as { additionalProperties: boolean; required: string[]; properties: Record<string, Record<string, unknown>> };
  const text = JSON.stringify(out);
  assert.ok(!/"(minimum|maximum|minLength|maxLength|minItems|maxItems)":\d/.test(text), 'sin límites numéricos');
  assert.equal(out.additionalProperties, false);
  assert.deepEqual(out.required, ['overall_score', 'summary', 'errors', 'minimum']);
  assert.deepEqual(out.properties.minimum, { type: 'string' });
  assert.equal(out.properties.overall_score.type, 'integer');
  const items = (out.properties.errors as { items: { additionalProperties: boolean } }).items;
  assert.equal(items.additionalProperties, false);
});

test('A3 · respuesta: se leen los bloques de texto por tipo (aunque haya «thinking» delante) y se concatenan', async () => {
  const body = { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 },
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"overall_score":' }, { type: 'text', text: '71}' }] };
  const { d } = setup([{ status: 200, body }]);
  assert.deepEqual((await runJson(d, ctx, req, ok)).value, { overall_score: 71 });
});

test('A4 · errores del proveedor → categorías estables, sin cuerpo ni clave en lo que sale', async () => {
  const cases: [Reply, string][] = [
    [{ status: 429, body: '{"type":"error","error":{"type":"rate_limit_error","message":"slow down"}}', headers: { 'retry-after': '40' } }, 'ai_provider_busy'],
    [{ status: 529, body: '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}' }, 'ai_provider_busy'],
    [{ status: 500 }, 'ai_provider_down'],
    [{ status: 401, body: `{"error":{"message":"invalid x-api-key ${KEY}"}}` }, 'not_configured'],
    [{ status: 403 }, 'not_configured'],
    [{ status: 400, body: '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}' }, 'ai_no_credit'],
    [{ status: 400, body: '{"type":"error","error":{"type":"invalid_request_error","message":"bad schema"}}' }, 'ai_failed'],
  ];
  for (const [reply, code] of cases) {
    const { d, calls } = setup([reply, reply]);
    await assert.rejects(runJson(d, ctx, req, ok), (e: unknown) => {
      assert.ok(e instanceof GatewayError);
      assert.equal(e.code, code);
      assert.ok(!JSON.stringify([e.message, e.code, e.reason]).includes(KEY), 'la clave no sale en el error');
      return true;
    });
    assert.equal(finalizeOf(calls).p_status, 'failed', 'el fallo se reconcilia (el crédito se devuelve en la base de datos)');
    assert.ok(!JSON.stringify(calls).includes(KEY), 'la clave no llega al registro');
  }
});

test('A5 · rechazo de seguridad y salida cortada: el rechazo no se reintenta; lo facturado se cuenta', async () => {
  const refusal = setup([msg({}, { stop_reason: 'refusal', content: [] }, 40, 0), msg({ overall_score: 1 })]);
  await assert.rejects(runJson(refusal.d, ctx, req, ok), (e: unknown) => e instanceof GatewayError && e.code === 'ai_failed');
  assert.equal(refusal.sent.length, 1, 'un rechazo no se reintenta');
  assert.equal(finalizeOf(refusal.calls).p_input_tokens, 40);

  const cut = setup([msg({}, { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"overall' }] }, 100, 3500), msg({ overall_score: 55 })]);
  const r = await runJson(cut.d, ctx, req, ok);
  assert.equal(r.value.overall_score, 55);
  assert.equal(finalizeOf(cut.calls).p_output_tokens, 3500 + 120, 'suma los dos intentos, también el cortado');
  assert.equal(finalizeOf(cut.calls).p_attempts, 2);
});

test('A6 · sin ANTHROPIC_API_KEY: «no configurado», la reserva se libera y NO se llama a ningún proveedor', async () => {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  let fetched = 0;
  const d: GatewayDeps = {
    rpc: async (fn, args) => { calls.push({ fn, args }); return { data: fn === '_ai_claim' ? CLAIM : { ok: true }, error: null }; },
    providers: providersFromKeys({ groq: 'gsk_fake', xai: null, anthropic: null }, async () => { fetched++; return new Response('{}'); }),
  };
  await assert.rejects(runJson(d, ctx, req, ok), (e: unknown) => e instanceof GatewayError && e.code === 'not_configured');
  assert.equal(fetched, 0);
  assert.equal(finalizeOf(calls).p_status, 'released', 'liberada: el alumno no pierde el uso');
});

test('A7 · rollback por configuración: el MISMO código sirve a Groq o a Anthropic según lo que devuelva la reserva', async () => {
  const groqClaim = { ...CLAIM, provider: 'groq', model: 'openai/gpt-oss-120b' };
  const urls: string[] = [];
  const f = async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(url.includes('anthropic')
      ? { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"overall_score":1}' }], usage: { input_tokens: 1, output_tokens: 1 } }
      : { choices: [{ message: { content: '{"overall_score":2}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  };
  const providers = providersFromKeys({ groq: 'gsk_fake', xai: null, anthropic: KEY }, f);
  for (const claim of [CLAIM, groqClaim]) {
    const d: GatewayDeps = { rpc: async (fn) => ({ data: fn === '_ai_claim' ? claim : { ok: true }, error: null }), providers };
    await runJson(d, ctx, req, ok);
  }
  assert.ok(urls[0].includes('api.anthropic.com') && urls[1].includes('api.groq.com'));
});

test('A8 · crédito: la operación (opKey) viaja a _ai_claim; sin ella, la reserva usa el request_id', async () => {
  const withOp = setup([msg({ overall_score: 1 })]);
  await runJson(withOp.d, { ...ctx, feature: 'conversation_turn', requestId: 'turn:c1:3', opKey: 'conv:c1' }, req, ok);
  assert.equal(withOp.calls.find((c) => c.fn === '_ai_claim')!.args.p_op_key, 'conv:c1');
  const without = setup([msg({ overall_score: 1 })]);
  await runJson(without.d, ctx, req, ok);
  assert.equal(without.calls.find((c) => c.fn === '_ai_claim')!.args.p_op_key, null);
});

test('A9 · «sin usos» es un rechazo de OuiOui (A), distinto del cupo por función y de un fallo del proveedor', () => {
  assert.equal(claimCode('credits_exhausted'), 'ai_credits_exhausted');
  assert.notEqual(claimCode('credits_exhausted'), claimCode('user_daily'));
});

test('A10 · cobro por acción: solo las acciones explícitas del alumno cuestan; las internas, 0', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/20261030100000_v15_ai_credits.sql'), 'utf8');
  const block = /update public\.ai_features set credit_cost = 1 where feature in\s*\(([^)]*)\)/.exec(sql)![1];
  const charged = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(charged, ['carnet_correction', 'conversation_turn', 'deck_generation', 'delf_speaking', 'delf_writing',
    'evaluate_speaking', 'evaluate_writing', 'practice_generation', 'scenario_conversation']);
  for (const internal of ['speech_transcription', 'conversation_summary', 'topic_suggestion', 'tts_generation']) {
    assert.ok(!charged.includes(internal), `${internal} no cobra`);
  }
  for (const f of charged) assert.ok(f in AI_FEATURES, `${f} registrada`);
  // la migración no mueve ninguna función de proveedor (el cambio es manual y reversible)
  assert.ok(!/update public\.ai_features set[^;]*provider/i.test(sql), 'la migración no cambia de proveedor');
});

/** Ficheros de código de un directorio (recursivo, sin tests). */
function codeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === '__tests__' || f === 'node_modules' ? [] : codeFiles(p);
    return /\.(ts|tsx|js|mjs|json)$/.test(f) ? [p] : [];
  });
}

test('A11 · la clave de Anthropic no existe en la app, en app.json, en eas.json ni en .env públicos', () => {
  const files = [...codeFiles(join(ROOT, 'src')), join(ROOT, 'app.json'), join(ROOT, 'app.config.js'), join(ROOT, 'eas.json')];
  const bad = files.filter((p) => /ANTHROPIC_API_KEY|sk-ant-|api\.anthropic\.com|EXPO_PUBLIC_ANTHROPIC/i.test(readFileSync(p, 'utf8')));
  assert.deepEqual(bad.map((p) => relative(ROOT, p)), []);
});

test('A12 · solo providers.ts e index.ts conocen la URL y la clave de Anthropic', () => {
  const fnDir = join(ROOT, 'supabase/functions');
  const allowed = new Set(['_shared/ai/providers.ts', '_shared/ai/index.ts']);
  const offenders = codeFiles(fnDir).map((p) => relative(fnDir, p).replace(/\\/g, '/')).filter((r) => !allowed.has(r)).filter((r) => {
    const s = readFileSync(join(fnDir, r), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    return /api\.anthropic\.com|ANTHROPIC_API_KEY|x-api-key/.test(s);
  });
  assert.deepEqual(offenders, []);
});
