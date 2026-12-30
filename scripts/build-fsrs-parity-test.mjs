// Genera supabase/tests/fsrs_parity.test.sql: compara el planificador FSRS
// de Postgres (public._fsrs_review) con la librería de referencia ts-fsrs.
//
//   node scripts/build-fsrs-parity-test.mjs
//
// Se simulan tarjetas con repasos aleatorios (minutos, horas y meses entre
// repasos; las cuatro calificaciones) y cada paso se convierte en una
// aserción: mismo estado, fecha, intervalo, estabilidad y dificultad.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEmptyCard, fsrs, generatorParameters } from 'ts-fsrs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'supabase/tests/fsrs_parity.test.sql');

const scheduler = fsrs(generatorParameters({ enable_fuzz: false }));

// PRNG determinista para que el test sea reproducible
let seed = 20261003;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const pick = (items) => items[Math.floor(rand() * items.length)];

function nextGapMs() {
  const kind = rand();
  if (kind < 0.25) return Math.floor(rand() * 30) * 60e3;             // mismo rato (0–30 min)
  if (kind < 0.45) return Math.floor(1 + rand() * 20) * 3600e3;        // horas
  return Math.floor(1 + rand() * 90) * 86400e3 + Math.floor(rand() * 86400e3); // días
}

const lit = (v) => (v === null || v === undefined ? 'null' : `'${v}'`);
const cardRow = (c) =>
  `row(${c.state}, ${lit(c.due.toISOString())}, ${c.stability}, ${c.difficulty}, ${c.elapsed_days}, ${c.scheduled_days}, ` +
  `${c.reps}, ${c.lapses}, ${c.learning_steps}, ${c.last_review ? lit(c.last_review.toISOString()) : 'null'}::timestamptz)::public.fsrs_card`;

const cases = [];
for (let cardNo = 0; cardNo < 60; cardNo++) {
  let now = new Date(Date.UTC(2026, 9, 3, 6 + Math.floor(rand() * 16), Math.floor(rand() * 60)));
  let card = createEmptyCard(now);
  for (let step = 0; step < 10; step++) {
    const rating = pick([1, 2, 3, 3, 3, 4]);
    const next = scheduler.next(card, now, rating).card;
    cases.push({ input: card, now, rating, expected: next });
    card = next;
    now = new Date(now.getTime() + nextGapMs());
  }
}

const lines = cases.map(
  (c) => `  (${cardRow(c.input)}, ${lit(c.now.toISOString())}::timestamptz, ${c.rating}, ${c.expected.state}, ` +
    `${lit(c.expected.due.toISOString())}::timestamptz, ${c.expected.stability}, ${c.expected.difficulty}, ` +
    `${c.expected.scheduled_days}, ${c.expected.reps}, ${c.expected.lapses}, ${c.expected.learning_steps})`,
);

const sql = `-- =====================================================================
-- OuiOui · Paridad FSRS (GENERADO por scripts/build-fsrs-parity-test.mjs)
-- Referencia: ts-fsrs ${scheduler.parameters ? '5.x' : ''} (FSRS-6, sin fuzz). ${cases.length} repasos simulados.
-- Solo lee: no modifica datos.
-- =====================================================================
do $$
declare
  v record;
  got public.fsrs_card;
  fails int := 0;
  first_fail text;
begin
  for v in
    select * from (values
${lines.join(',\n')}
    ) as t(input, now_ts, rating, e_state, e_due, e_stability, e_difficulty, e_scheduled, e_reps, e_lapses, e_steps)
  loop
    got := public._fsrs_review(v.input, v.now_ts, v.rating);
    if got.state <> v.e_state or got.due <> v.e_due or got.scheduled_days <> v.e_scheduled
       or got.reps <> v.e_reps or got.lapses <> v.e_lapses or got.learning_steps <> v.e_steps
       or abs(got.stability - v.e_stability) > 1e-6 or abs(got.difficulty - v.e_difficulty) > 1e-6 then
      fails := fails + 1;
      if first_fail is null then
        first_fail := format('rating %s @ %s: esperado (%s, %s, s=%s, d=%s, ivl=%s) obtenido (%s, %s, s=%s, d=%s, ivl=%s)',
          v.rating, v.now_ts, v.e_state, v.e_due, v.e_stability, v.e_difficulty, v.e_scheduled,
          got.state, got.due, got.stability, got.difficulty, got.scheduled_days);
      end if;
    end if;
  end loop;
  assert fails = 0, format('%s discrepancias con ts-fsrs. Primera: %s', fails, first_fail);
end $$;

select 'FSRS PARITY OK (${cases.length} repasos)' as result;
`;

writeFileSync(out, sql, 'utf8');
console.log(`OK → ${out} (${cases.length} casos)`);
