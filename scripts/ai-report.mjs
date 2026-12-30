// Informe INTERNO de uso de IA (solo con acceso de servicio: CLI de Supabase enlazada). Nunca lo ve un alumno.
//   SUPABASE_WORKDIR=<dir-enlazado> npm run ai:report [-- --days=7]
// Hoy (por función y modelo: peticiones, tokens, audio, fallos, 429, timeouts, rechazos, latencias y coste),
// últimos N días, top usuarios por consumo (solo id, nunca email ni contenido), presupuesto global y umbrales.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workdir = process.env.SUPABASE_WORKDIR;
const days = Number(process.argv.find((a) => a.startsWith('--days='))?.split('=')[1] ?? 7);
const dir = mkdtempSync(join(tmpdir(), 'ai-report-'));

function query(sql) {
  const f = join(dir, 'q.sql');
  writeFileSync(f, sql, 'utf8');
  const out = execFileSync('supabase', ['db', 'query', '--linked', ...(workdir ? ['--workdir', workdir] : []), '-f', f],
    { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] });
  return JSON.parse(out.slice(out.indexOf('{'))).rows;
}
const table = (title, rows) => {
  console.log(`\n== ${title}`);
  if (!rows.length) return console.log('  (sin datos)');
  console.table(rows);
};

const today = "(now() at time zone 'utc')::date";
table('HOY por función y modelo', query(`select feature, model, requests, ok, failures, provider_429, timeouts, rejected, user_limited, global_limited,
  total_tokens, audio_seconds, round(estimated_cost::numeric, 4) as cost_usd, avg_provider_ms, avg_gateway_overhead_ms, avg_claim_ms
  from public.ai_usage_report_daily where day = ${today} order by requests desc`));
table(`ÚLTIMOS ${days} DÍAS por día`, query(`select day, sum(requests)::int requests, sum(failures)::int failures, sum(provider_429)::int p429,
  sum(rejected)::int rejected, sum(total_tokens)::bigint tokens, sum(audio_seconds) audio_s, round(sum(estimated_cost)::numeric, 4) cost_usd
  from public.ai_usage_report_daily where day > ${today} - ${days} group by day order by day desc`));
table(`ÚLTIMOS ${days} DÍAS por modelo`, query(`select model, sum(requests)::int requests, sum(total_tokens)::bigint tokens, sum(audio_seconds) audio_s,
  round(sum(estimated_cost)::numeric, 4) cost_usd from public.ai_usage_report_daily where day > ${today} - ${days} group by model order by requests desc`));
table('TOP usuarios hoy (id, sin email)', query(`select left(user_id::text, 8) as user, requests, tokens, audio_seconds, round(estimated_cost::numeric, 4) cost_usd, rejected
  from public.ai_usage_report_top_users where day = ${today} order by tokens desc, requests desc limit 10`));
table('PRESUPUESTO de hoy', query(`select c.scope, c.requests, c.tokens, c.audio_seconds, round(c.cost, 4) cost,
  case when c.scope = 'global' then s.max_requests_day else m.max_requests_day end max_requests,
  case when c.scope = 'global' then s.max_tokens_day else m.max_tokens_day end max_tokens,
  case when c.scope = 'global' then s.max_audio_seconds_day else m.max_audio_seconds_day end max_audio
  from public.ai_counters c cross join public.ai_settings s
  left join public.ai_model_allowlist m on c.scope = 'model:' || m.provider || '/' || m.model
  where c.day = ${today} order by c.scope`));
table('CIRCUITO y umbrales', query(`select circuit_state, breaker_open_until, warning_pct, critical_pct, stop_pct,
  (select count(*) from public.ai_user_state where abuse_state <> 'normal')::int users_flagged from public.ai_settings`));
table(`UMBRALES cruzados (${days} días)`, query(`select day, scope, dimension, level, pct from public.ai_threshold_events where day > ${today} - ${days} order by day desc, level`));
