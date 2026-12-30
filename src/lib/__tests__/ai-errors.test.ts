// Mapeo de errores de IA: se prueba con el cliente real de supabase-js
// (FunctionsClient) y un fetch simulado, incluido uno al estilo de expo/fetch
// cuya respuesta NO es instanceof Response (la causa real de "No hay conexión").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FunctionsClient } from '@supabase/functions-js';
import { AI_CODES, aiMessage, mapAiError, mapHttpError, RETRYABLE } from '../ai-errors.ts';

/** Respuesta "a lo expo/fetch": misma forma que Response, pero otra clase. */
class ExpoLikeResponse {
  status: number;
  body: string;
  extraHeaders: Record<string, string>;
  constructor(status: number, body: string, extraHeaders: Record<string, string> = {}) {
    this.status = status;
    this.body = body;
    this.extraHeaders = extraHeaders;
  }
  get ok() { return this.status >= 200 && this.status < 300; }
  headers = { get: (k: string) => ({ 'content-type': 'application/json', ...this.extraHeaders })[k.toLowerCase()] ?? null };
  clone() { return new ExpoLikeResponse(this.status, this.body, this.extraHeaders); }
  async text() { return this.body; }
  async json() { return JSON.parse(this.body); }
}

type FakeFetch = (url: string, init?: RequestInit) => Promise<unknown>;
const client = (fake: FakeFetch) =>
  new FunctionsClient('https://example.supabase.co/functions/v1', { customFetch: fake as unknown as typeof fetch });

async function codeFor(fake: FakeFetch) {
  const { data, error } = await client(fake).invoke('generate-vocabulary-deck', { body: { level: 'B1' } });
  return error ? await mapAiError(error) : (data as object);
}

const json = (status: number, body: unknown) => async () => new ExpoLikeResponse(status, JSON.stringify(body));
const native = (status: number, body: unknown) => async () =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('200 → datos (sin error)', async () => {
  assert.deepEqual(await codeFor(json(200, { deck_id: 7 })), { deck_id: 7 });
});

test('503 not_configured NO se muestra como "sin conexión" (respuesta no instanceof Response)', async () => {
  const fake = json(503, { error: 'not_configured', message: 'x' });
  const r = (await fake()) as unknown;
  assert.equal(r instanceof Response, false);
  assert.equal(await codeFor(fake), 'not_configured');
  assert.notEqual(await codeFor(fake), 'network');
});

test('códigos del servidor de OuiOui', async () => {
  const cases: [number, string, string][] = [
    [400, 'invalid_params', 'invalid_input'],
    [401, 'unauthorized', 'unauthorized'],
    [403, 'forbidden', 'forbidden'],
    [429, 'rate_limited', 'rate_limited'],
    [502, 'ai_failed', 'server_error'],
    [502, 'ai_invalid', 'ai_invalid'],
    [503, 'ai_no_credit', 'no_credit'],
    [503, 'ai_unavailable', 'not_configured'],
    [503, 'ai_busy', 'busy'],
    [504, 'ai_timeout', 'timeout'],
    [413, 'payload_too_large', 'payload_too_large'],
  ];
  for (const [status, server, expected] of cases) {
    assert.equal(await codeFor(json(status, { error: server })), expected, `${status} ${server}`);
    assert.equal(await codeFor(native(status, { error: server })), expected, `${status} ${server} (Response nativa)`);
  }
});

test('estados sin cuerpo de OuiOui (gateway de Supabase)', async () => {
  assert.equal(await codeFor(async () => new ExpoLikeResponse(500, 'Internal error')), 'server_error');
  assert.equal(await codeFor(async () => new ExpoLikeResponse(503, '')), 'server_error');
  assert.equal(await codeFor(json(401, { code: 401, message: 'Invalid JWT' })), 'unauthorized');
  assert.equal(await codeFor(json(404, { code: 'NOT_FOUND' })), 'server_error');
  assert.equal(await codeFor(json(429, {})), 'rate_limited');
  assert.equal(await codeFor(json(546, { code: 'WORKER_LIMIT' })), 'server_error');
});

test('error del relay de Supabase → servidor', async () => {
  const fake = async () => new ExpoLikeResponse(502, '{}', { 'x-relay-error': 'true' });
  assert.equal(await codeFor(fake), 'server_error');
});

test('fallo de red → network', async () => {
  assert.equal(await codeFor(async () => { throw new TypeError('Network request failed'); }), 'network');
  assert.equal(await codeFor(async () => { throw new Error('fetch failed: Unable to resolve host "x.supabase.co"'); }), 'network');
});

test('timeout / abort → timeout', async () => {
  assert.equal(await codeFor(async () => { throw new DOMException('The operation was aborted.', 'AbortError'); }), 'timeout');
  assert.equal(await mapAiError({ name: 'TimeoutError' }), 'timeout');
  assert.equal(await mapAiError(new DOMException('signal timed out', 'TimeoutError')), 'timeout');
});

test('un fallo del propio cliente no se disfraza de "sin conexión"', async () => {
  assert.equal(await codeFor(async () => { throw new Error('Unsupported FormDataPart implementation'); }), 'server_error');
  assert.equal(await mapAiError(new Error('algo raro')), 'server_error');
  assert.equal(await mapAiError(undefined), 'server_error');
});

test('mapHttpError y reintentos', () => {
  assert.equal(mapHttpError(400), 'invalid_input');
  assert.equal(mapHttpError(422), 'invalid_input');
  assert.equal(mapHttpError(504), 'timeout');
  for (const code of ['unauthorized', 'invalid_input', 'rate_limited', 'not_configured', 'no_credit', 'forbidden'] as const) {
    assert.equal(RETRYABLE.has(code), false, `${code} no se reintenta`);
  }
  for (const code of ['network', 'timeout', 'server_error'] as const) assert.ok(RETRYABLE.has(code));
  for (const code of AI_CODES) assert.ok(aiMessage(code).length > 10);
  assert.match(aiMessage('network'), /conexión/);
  assert.doesNotMatch(aiMessage('not_configured'), /conexión/);
});
