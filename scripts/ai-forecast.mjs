// npm run ai:forecast                                → matriz 100 / 500 / 1000 usuarios × LOW / NORMAL / HEAVY
// npm run ai:forecast -- --users=500 --daily-active=0.35 [--profile=normal] [--json]
// Todo es ESTIMACIÓN: baseline medido (scripts/ai-baseline.json) × hipótesis de uso documentadas en el mismo fichero.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { forecast, formatForecast } from './ai-forecast-lib.mjs';

const baseline = JSON.parse(readFileSync(fileURLToPath(new URL('./ai-baseline.json', import.meta.url)), 'utf8'));
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const users = arg('users') ? Number(arg('users')) : null;
const dailyActive = arg('daily-active') ? Number(arg('daily-active')) : null;
const profile = arg('profile') ?? null;
const json = process.argv.includes('--json');

const runs = users
  ? (profile ? [profile] : ['low', 'normal', 'heavy']).map((p) => forecast(baseline, { users, profile: p, dailyActive }))
  : [100, 500, 1000].flatMap((u) => ['low', 'normal', 'heavy'].map((p) => forecast(baseline, { users: u, profile: p })));

if (json) console.log(JSON.stringify(runs, null, 2));
else {
  console.log(`AI FORECAST (ESTIMATE) · baseline ${baseline.measured_at} · tarifas y límites en scripts/ai-baseline.json\n`);
  for (const r of runs) console.log(formatForecast(r) + '\n');
}
