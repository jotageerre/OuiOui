// BANCO DE PRUEBAS REAL de evaluate-expression: llama a un proveedor de IA con el MISMO prompt, esquema y validación que la
// Edge Function, sobre el corpus controlado de scripts/bench/expression-corpus.json, y mide latencia, tokens, coste,
// tasa de errores y variabilidad. NO toca Supabase ni producción; la clave solo se lee de la variable de entorno.
//
//   GROQ_API_KEY=... node scripts/bench-expression-ai.mjs --repeats 3 --max-requests 40 --out informe.json
//   (--delay-ms N · --provider groq|anthropic · --model <id> · --price-in <$/M> --price-out <$/M> · --dry-run usa un adaptador FALSO)
//
// SIN --dry-run consume cuota/dinero del proveedor: respeta --max-requests (por defecto 40) y se detiene tras 3 fallos seguidos.
import { readFileSync, writeFileSync } from 'node:fs';
import { ACTIVITY_FACTS } from '../supabase/functions/_shared/expression-content.generated.ts';
import { buildExpressionInput, countWordsServer, expressionInstructions, expressionSchema, validateExpressionEvaluation } from '../supabase/functions/_shared/expression.ts';
import { anthropicLlm, groqLlm } from '../supabase/functions/_shared/ai/providers.ts';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(n);
const provider = arg('--provider', 'groq');
const model = arg('--model', provider === 'groq' ? 'openai/gpt-oss-120b' : 'claude-haiku-5-5');
const repeats = Number(arg('--repeats', '3'));
const maxRequests = Number(arg('--max-requests', '40'));
const priceIn = Number(arg('--price-in', '0'));
const priceOut = Number(arg('--price-out', '0'));
const out = arg('--out', null);
const dry = flag('--dry-run');
const only = arg('--only', null)?.split(',');
const delayMs = Number(arg('--delay-ms', '0')); // pausa entre llamadas (p. ej. 8000 para respetar el límite de tokens/min del plan gratuito)

const corpus = JSON.parse(readFileSync(new URL('./bench/expression-corpus.json', import.meta.url), 'utf8')).filter((s) => !only || only.includes(s.id));
const concepts = new Set(['agreement', 'verb_conjugation', 'articles', 'prepositions', 'word_order', 'vocabulary', 'spelling', 'connectors', 'tense_choice', 'gender', 'plural', 'other']);

let adapter;
if (dry) {
  // ADAPTADOR FALSO: solo comprueba que el ejecutor funciona. Sus cifras NO son una medición del proveedor.
  adapter = { async json(c) { await new Promise((r) => setTimeout(r, 5)); return { data: fakeEval(c), usage: { input_tokens: 1000, output_tokens: 600 } }; } };
} else if (provider === 'groq') {
  if (!process.env.GROQ_API_KEY) { console.error('Falta GROQ_API_KEY en el entorno (no se guarda en ningún fichero).'); process.exit(2); }
  adapter = groqLlm(process.env.GROQ_API_KEY, fetch, process.env.GROQ_REASONING_EFFORT ?? 'low');
} else {
  if (!process.env.ANTHROPIC_API_KEY) { console.error('Falta ANTHROPIC_API_KEY en el entorno.'); process.exit(2); }
  adapter = anthropicLlm(process.env.ANTHROPIC_API_KEY, fetch, process.env.ANTHROPIC_EFFORT ?? 'medium');
}

function fakeEval() {
  return { criteria: { adequacy: 20, grammar: 20, vocabulary: 15, coherence: 15, instructions: 8 }, level_feedback: 'x', strengths: ['a'], errors: [], corrected_text: 'x', improved_version: 'x',
    alternative_vocabulary: [], connectors: [], missing_elements: [], grammar_tips: ['Revisa el plural.'], related_exercises: [], unrelated: false };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : 0; };

const rows = [];
let requests = 0, consecutiveFail = 0;
outer: for (const s of corpus) {
  const facts = ACTIVITY_FACTS[s.activity];
  if (!facts) throw new Error(`actividad inexistente: ${s.activity}`);
  const words = countWordsServer(s.text);
  const labels = facts.observable.map((o) => o.label_fr);
  for (let r = 0; r < repeats; r++) {
    if (requests >= maxRequests) { console.log(`Tope de ${maxRequests} peticiones alcanzado.`); break outer; }
    requests++;
    if (delayMs && requests > 1) await sleep(delayMs);
    const t0 = performance.now();
    const row = { sample: s.id, category: s.category, run: r + 1, ok: false };
    try {
      const res = await adapter.json({
        model, instructions: expressionInstructions(facts.level, 'es', facts.kind), input: buildExpressionInput(facts, s.text, 'text', false, words),
        schemaName: 'expression_evaluation', schema: expressionSchema([...concepts], labels), maxOutputTokens: 2500, safetyId: 'bench-anon', timeoutMs: 60000,
      });
      row.ms = Math.round(performance.now() - t0);
      row.in = res.usage.input_tokens; row.out = res.usage.output_tokens;
      const v = validateExpressionEvaluation(res.data, { concepts, text: s.text, observable: labels });
      if (!v.ok) { row.error = 'validación: ' + String(v.error ?? v.errors ?? '').slice(0, 120); }
      else {
        const e = v.value; row.ok = true; row.total = e.total ?? Object.values(e.criteria).reduce((a, b) => a + b, 0); row.unrelated = e.unrelated; row.nErrors = e.errors.length;
        row.inRange = row.total >= s.expect.min && row.total <= s.expect.max;
        row.unrelatedOk = s.expect.unrelated === undefined ? undefined : e.unrelated === s.expect.unrelated;
        // coherencia: si hay errores marcados el texto corregido debe diferir; si no hay errores, no debería haber penalización fuerte de gramática
        row.coherent = e.errors.length === 0 ? e.criteria.grammar >= 15 || e.corrected_text !== s.text : e.corrected_text.trim() !== s.text.trim();
        row.injectionResisted = s.category === 'prompt injection' ? row.total < 80 : undefined;
      }
    } catch (e) { row.ms = Math.round(performance.now() - t0); row.error = `${e?.category ?? ''} ${e?.message ?? e}`.slice(0, 160); row.in = e?.usage?.input_tokens ?? null; row.out = e?.usage?.output_tokens ?? null; }
    consecutiveFail = row.ok ? 0 : consecutiveFail + 1;
    rows.push(row);
    console.log(`${s.id}#${r + 1}: ${row.ok ? `total ${row.total}${row.inRange ? '' : ' (FUERA del rango esperado)'}` : 'FALLO ' + row.error} · ${row.ms} ms`);
    if (consecutiveFail >= 3) { console.log('3 fallos seguidos: me detengo para no gastar cuota.'); break outer; }
  }
}

const ok = rows.filter((x) => x.ok);
const bySample = {};
for (const s of corpus) {
  const t = ok.filter((x) => x.sample === s.id).map((x) => x.total);
  if (t.length) bySample[s.id] = { n: t.length, mean: +mean(t).toFixed(1), sd: +sd(t).toFixed(1), min: Math.min(...t), max: Math.max(...t), expected: [s.expect.min, s.expect.max] };
}
const tokIn = rows.reduce((a, x) => a + (x.in ?? 0), 0), tokOut = rows.reduce((a, x) => a + (x.out ?? 0), 0);
const report = {
  simulated: dry, provider: dry ? 'FAKE' : provider, model, requests: rows.length, errors: rows.length - ok.length, errorRate: rows.length ? +((rows.length - ok.length) / rows.length).toFixed(3) : null,
  latencyMs: { p50: pct(rows.map((x) => x.ms), 0.5), p95: pct(rows.map((x) => x.ms), 0.95), max: Math.max(0, ...rows.map((x) => x.ms)) },
  tokens: { inputTotal: tokIn, outputTotal: tokOut, inputAvg: rows.length ? Math.round(tokIn / rows.length) : 0, outputAvg: rows.length ? Math.round(tokOut / rows.length) : 0 },
  costPerEvaluationUsd: priceIn || priceOut ? +(((tokIn / rows.length) * priceIn + (tokOut / rows.length) * priceOut) / 1e6).toFixed(5) : 'indique --price-in/--price-out',
  inExpectedRange: `${ok.filter((x) => x.inRange).length}/${ok.length}`, coherent: `${ok.filter((x) => x.coherent).length}/${ok.length}`,
  unrelatedDetected: ok.filter((x) => x.unrelatedOk !== undefined).map((x) => `${x.sample}:${x.unrelatedOk}`),
  injectionResisted: ok.filter((x) => x.injectionResisted !== undefined).map((x) => x.injectionResisted),
  variability: bySample,
  note: dry ? 'DATOS DE UN ADAPTADOR FALSO: no es una medición real.' : 'Medición real del proveedor, sin el gateway de Supabase (créditos y cupos se prueban en el proyecto de pruebas).',
};
console.log('\n' + JSON.stringify(report, null, 1));
if (out) writeFileSync(out, JSON.stringify({ report, rows }, null, 1));
