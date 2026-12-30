// AI Gateway con proveedor FALSO (nunca se llama a Groq): política de reintentos, errores, uso real, modelo del
// servidor, nada de contenido en el registro, presupuesto de contexto y auditorías estáticas (claves, llamadas directas).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fitHistory } from '../ai/context.ts';
import { claimCode, GatewayError } from '../ai/errors.ts';
import { type GatewayDeps, runJson, runTranscription, shouldRetry } from '../ai/gateway.ts';
import { ProviderError, providersFromKeys } from '../ai/providers.ts';
import { AI_FEATURES, requestId } from '../ai/registry.ts';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');

interface Call { fn: string; args: Record<string, unknown> }

/** RPC falsa: _ai_claim responde lo que diga el test; _ai_finalize se registra. */
function fakeRpc(claim: Record<string, unknown>) {
  const calls: Call[] = [];
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (fn === '_ai_claim') return { data: claim, error: null };
    return { data: { ok: true }, error: null };
  };
  return { rpc, calls };
}

const CLAIM = { ok: true, usage_id: 7, provider: 'groq', model: 'openai/gpt-oss-120b', kind: 'llm', timeout_ms: 200, max_retries: 1,
  max_output_tokens: 500, max_input_chars: 400, max_context_chars: 6000, max_audio_seconds: 180, essential: true, budget_level: 'normal' };

type Reply = { status: number; body?: unknown; headers?: Record<string, string>; hang?: boolean };
/** fetch falso con respuestas en cola; guarda los cuerpos enviados. */
function fakeFetch(replies: Reply[]) {
  const sent: { url: string; body: unknown }[] = [];
  const f = async (url: string, init: RequestInit) => {
    sent.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const r = replies.shift() ?? { status: 500 };
    if (r.hang) {
      return new Promise<Response>((_res, rej) => init.signal?.addEventListener('abort', () => rej(new Error('aborted'))));
    }
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {}), { status: r.status, headers: r.headers });
  };
  return { f, sent };
}

const chat = (content: unknown, inTok = 100, outTok = 50) =>
  ({ status: 200, body: { choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: inTok, completion_tokens: outTok } } });

function deps(claim: Record<string, unknown>, replies: Reply[]) {
  const r = fakeRpc(claim);
  const fx = fakeFetch(replies);
  const d: GatewayDeps = { rpc: r.rpc, providers: providersFromKeys({ groq: 'gsk_fake', xai: null }, fx.f), sleep: async () => {} };
  return { d, calls: r.calls, sent: fx.sent };
}

const ctx = { userId: 'u1', feature: 'conversation_turn' as const, requestId: 'turn:c1:1', inputSize: 20 };
const req = { instructions: 'Eres un camarero', input: 'Alumno: <alumno>Bonjour, une table pour deux</alumno>', schemaName: 's',
  schema: { type: 'object', properties: { reply_fr: { type: 'string' } } }, safetyId: 'anon' };
const okValidate = (d: unknown) => (d && typeof d === 'object' && 'reply_fr' in d ? { ok: true as const, value: d } : { ok: false as const, errors: ['x'] });
const finalizeOf = (calls: Call[]) => calls.find((c) => c.fn === '_ai_finalize')!.args;

test('1 · petición autenticada: reserva → proveedor → uso REAL reconciliado', async () => {
  const { d, calls } = deps(CLAIM, [chat({ reply_fr: 'Bien sûr !' }, 812, 104)]);
  const r = await runJson(d, ctx, req, okValidate);
  assert.deepEqual(r.value, { reply_fr: 'Bien sûr !' });
  const f = finalizeOf(calls);
  assert.equal(f.p_status, 'ok');
  assert.equal(f.p_input_tokens, 812);
  assert.equal(f.p_output_tokens, 104);
  assert.equal(f.p_attempts, 1);
  assert.equal(calls[0].fn, '_ai_claim');
  assert.equal(calls[0].args.p_user, 'u1');
});

test('5 · el modelo lo decide el servidor: aunque la petición traiga otro, se usa el de la reserva', async () => {
  const { d, sent } = deps({ ...CLAIM, model: 'openai/gpt-oss-20b' }, [chat({ reply_fr: 'Oui' })]);
  await runJson(d, ctx, { ...req, model: 'modelo-x' } as typeof req, okValidate);
  assert.equal((sent[0].body as { model: string }).model, 'openai/gpt-oss-20b');
  assert.ok(!JSON.stringify(sent[0].body).includes('modelo-x'));
  assert.ok((sent[0].body as { max_completion_tokens: number }).max_completion_tokens <= 500 + 2000, 'tope de salida de la configuración');
});

test('9/39 · el registro de uso NUNCA lleva prompt, respuesta ni texto del alumno', async () => {
  const { d, calls } = deps(CLAIM, [chat({ reply_fr: 'Une table pour deux, très bien.' })]);
  await runJson(d, ctx, req, okValidate);
  const logged = JSON.stringify(calls.map((c) => c.args));
  for (const secret of ['Bonjour, une table', 'Eres un camarero', 'très bien', 'gsk_fake']) assert.ok(!logged.includes(secret), secret);
});

test('22 · timeout del proveedor: sin reintento (no se duplica la espera ni el coste) → ai_timeout', async () => {
  const { d, calls, sent } = deps({ ...CLAIM, timeout_ms: 30 }, [{ status: 200, hang: true }, chat({ reply_fr: 'x' })]);
  await assert.rejects(runJson(d, ctx, req, okValidate), (e: unknown) => e instanceof GatewayError && e.code === 'ai_timeout');
  assert.equal(sent.length, 1);
  assert.equal(finalizeOf(calls).p_error_category, 'timeout');
  assert.equal(finalizeOf(calls).p_status, 'failed');
});

test('23 · 429 del proveedor: espera corta → un reintento; espera larga → «IA ocupada» con Retry-After', async () => {
  const short = deps(CLAIM, [{ status: 429, body: 'rate limit', headers: { 'retry-after': '2' } }, chat({ reply_fr: 'Oui' })]);
  assert.deepEqual((await runJson(short.d, ctx, req, okValidate)).value, { reply_fr: 'Oui' });
  assert.equal(finalizeOf(short.calls).p_attempts, 2);

  const long = deps(CLAIM, [{ status: 429, body: 'Please try again in 30s' }, chat({ reply_fr: 'Oui' })]);
  await assert.rejects(runJson(long.d, ctx, req, okValidate),
    (e: unknown) => e instanceof GatewayError && e.code === 'ai_provider_busy' && e.retryAfterS === 30);
  assert.equal(long.sent.length, 1, 'sin reintento si pide esperar mucho');
  // 429 del proveedor ≠ límite de OuiOui
  assert.equal(claimCode('user_daily'), 'ai_daily_limit');
  assert.notEqual(claimCode('user_daily'), 'ai_provider_busy');

  // Regresión (encontrada en el E2E): el 429 real de Groq por TPM menciona «billing» y NO es «sin saldo»
  const groqTpm = '{"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_x` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Used 6850, Requested 2600. Please try again in 10.8s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing","type":"tokens","code":"rate_limit_exceeded"}}';
  const tpm = deps(CLAIM, [{ status: 429, body: groqTpm }, chat({ reply_fr: 'Oui' })]);
  await assert.rejects(runJson(tpm.d, ctx, req, okValidate),
    (e: unknown) => e instanceof GatewayError && e.code === 'ai_provider_busy' && e.retryAfterS === 11);
  assert.equal(finalizeOf(tpm.calls).p_error_category, 'provider_busy');
  const credit = deps(CLAIM, [{ status: 400, body: '{"error":{"message":"Your credit balance is too low"}}' }]);
  await assert.rejects(runJson(credit.d, ctx, req, okValidate), (e: unknown) => e instanceof GatewayError && e.code === 'ai_no_credit');
});

test('24/25 · 500 del proveedor: reintentos según la política (máx. 1 aquí) y nunca más', async () => {
  const { d, calls, sent } = deps(CLAIM, [{ status: 500 }, { status: 502 }, chat({ reply_fr: 'tarde' })]);
  await assert.rejects(runJson(d, ctx, req, okValidate), (e: unknown) => e instanceof GatewayError && e.code === 'ai_provider_down');
  assert.equal(sent.length, 2, '1 + max_retries');
  assert.equal(finalizeOf(calls).p_attempts, 2);
  const none = deps({ ...CLAIM, max_retries: 0 }, [{ status: 500 }, chat({ reply_fr: 'x' })]);
  await assert.rejects(runJson(none.d, ctx, req, okValidate));
  assert.equal(none.sent.length, 1, 'max_retries 0 = una sola llamada');
  const capped = deps({ ...CLAIM, max_retries: 9 }, [{ status: 500 }, { status: 500 }, { status: 500 }, { status: 500 }]);
  await assert.rejects(runJson(capped.d, ctx, req, okValidate));
  assert.equal(capped.sent.length, 3, 'nunca más de 2 reintentos aunque la configuración diga otra cosa');
});

test('salida inválida: se reintenta y el uso de los dos intentos se suma (también lo facturado)', async () => {
  const { d, calls } = deps(CLAIM, [chat({ otra: 1 }, 100, 40), { status: 400, body: '{"error":{"code":"json_validate_failed"}}' }]);
  await assert.rejects(runJson(d, ctx, req, okValidate), (e: unknown) => e instanceof GatewayError && e.code === 'ai_invalid');
  const f = finalizeOf(calls);
  assert.equal(f.p_input_tokens, 100);
  assert.equal(f.p_error_category, 'invalid_output');
});

test('26 · sin reintento ni llamada al proveedor si OuiOui rechaza (cupo, global, apagado, tamaño, auth)', async () => {
  for (const [reason, code] of [['user_daily', 'ai_daily_limit'], ['user_rate', 'ai_user_rate_limit'], ['global_limit', 'ai_global_limit'],
    ['feature_disabled', 'ai_disabled'], ['circuit_disabled', 'ai_disabled'], ['breaker_open', 'ai_provider_down'],
    ['input_too_large', 'ai_input_too_large'], ['in_progress', 'ai_in_progress'], ['duplicate', 'ai_duplicate']] as const) {
    const { d, sent, calls } = deps({ ok: false, reason, retry_after_s: 12 }, [chat({ reply_fr: 'x' })]);
    await assert.rejects(runJson(d, ctx, req, okValidate), (e: unknown) => e instanceof GatewayError && e.code === code, reason);
    assert.equal(sent.length, 0, `${reason}: el proveedor no se llama`);
    assert.ok(!calls.some((c) => c.fn === '_ai_finalize'), `${reason}: nada que reconciliar`);
  }
  for (const cat of ['bad_request', 'auth', 'no_credit', 'timeout'] as const) assert.equal(shouldRetry(new ProviderError(cat, 'x'), 2), false, cat);
});

test('sin clave del proveedor: la reserva se libera (no cuenta) y responde «no configurado»', async () => {
  const r = fakeRpc(CLAIM);
  const d: GatewayDeps = { rpc: r.rpc, providers: providersFromKeys({ groq: null, xai: null }) };
  await assert.rejects(runJson(d, ctx, req, okValidate), (e: unknown) => e instanceof GatewayError && e.code === 'not_configured');
  assert.equal(finalizeOf(r.calls).p_status, 'released');
});

test('13/36 · transcripción: segundos REALES de Whisper, sin tokens inventados', async () => {
  const { d, calls } = deps({ ...CLAIM, kind: 'stt', model: 'whisper-large-v3', max_retries: 0 },
    [{ status: 200, body: { text: ' Je voudrais un café. ', duration: 6.7 } }]);
  const r = await runTranscription(d, { userId: 'u1', feature: 'speech_transcription', requestId: 'stt:r1' }, new Blob([new Uint8Array(3000)]), 'a.m4a');
  assert.equal(r.text, 'Je voudrais un café.');
  const f = finalizeOf(calls);
  assert.equal(f.p_audio_seconds, 6.7);
  assert.equal(f.p_input_tokens, null);
  assert.equal(f.p_output_tokens, null);
  assert.equal(calls[0].args.p_input_size, 3000, 'el tamaño del audio se comprueba en la reserva (límite en bytes)');
  assert.ok(!JSON.stringify(calls).includes('Je voudrais'), 'la transcripción no se registra');
});

test('37 · presupuesto de contexto: se conservan los turnos recientes que caben, nunca la historia infinita', () => {
  const lines = Array.from({ length: 40 }, (_, i) => `Alumno: <alumno>mensaje ${i} ${'x'.repeat(200)}</alumno>`);
  const r = fitHistory(lines, 1500, 6000);
  assert.ok(r.chars <= 6000);
  assert.ok(r.dropped > 0);
  assert.equal(r.lines[r.lines.length - 1], lines[39], 'el último turno siempre');
  assert.ok(r.lines[0].includes(`mensaje ${40 - r.lines.length} `), 'se descarta lo más antiguo');
  assert.equal(fitHistory(lines.slice(0, 2), 100, null).dropped, 0, 'sin presupuesto no se toca');
});

test('3/4 · registro: 13 funciones, las mismas que la configuración del servidor; request_id seguro', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/20261014100000_v13_ai_gateway.sql'), 'utf8');
  const block = sql.slice(sql.indexOf('insert into public.ai_features'), sql.indexOf('on conflict (feature) do nothing'));
  const seeded = [...block.matchAll(/\('([a-z_]+)',\s+'(llm|stt|tts)'/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(Object.fromEntries(seeded), AI_FEATURES);
  assert.match(requestId('writing', 'a1b2-c3', 'x y/z'), /^[A-Za-z0-9:_.-]{1,100}$/);
});

/** Ficheros .ts de un directorio (recursivo, sin tests). */
function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === '__tests__' || f === 'node_modules' ? [] : tsFiles(p);
    return /\.(ts|tsx|js|mjs)$/.test(f) ? [p] : [];
  });
}

test('46 · llamadas directas a proveedores fuera del gateway = 0', () => {
  const fnDir = join(ROOT, 'supabase/functions');
  const allowed = new Set(['_shared/ai/providers.ts', '_shared/ai/index.ts']);
  const offenders = tsFiles(fnDir).map((p) => relative(fnDir, p).replace(/\\/g, '/')).filter((rel) => !allowed.has(rel)).filter((rel) => {
    // solo código: los comentarios pueden nombrar la clave para documentarla
    const s = readFileSync(join(fnDir, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    return /api\.groq\.com|api\.x\.ai|api\.openai\.com|api\.anthropic\.com|GROQ_API_KEY|XAI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|chat\/completions|audio\/transcriptions|v1\/messages/.test(s);
  });
  assert.deepEqual(offenders, []);
});

test('7 · ninguna clave ni URL de proveedor en la app (src/, app.json, .env público)', () => {
  const app = tsFiles(join(ROOT, 'src')).filter((p) => !p.includes('__'));
  const bad = app.filter((p) => /GROQ_API_KEY|XAI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|api\.groq\.com|api\.x\.ai|api\.anthropic\.com|gsk_[A-Za-z0-9]{10,}|sk-ant-/.test(readFileSync(p, 'utf8')));
  assert.deepEqual(bad.map((p) => relative(ROOT, p)), []);
  const appJson = readFileSync(join(ROOT, 'app.json'), 'utf8');
  assert.ok(!/GROQ|XAI|OPENAI|gsk_|secret/i.test(appJson), 'app.json sin claves');
});
