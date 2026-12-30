#!/bin/bash
# Ejecuta las suites SQL que funcionan con el contenido de DEMOSTRACIÓN de la edición pública, sobre una BD local desechable
# creada por reset.sh. NUNCA apunta a producción. Uso: bash scripts/db-local/reset.sh && bash scripts/db-local/run-sql-tests.sh
PG=${PG_BIN:-$(dirname "$(command -v psql)")}
export PGCLIENTENCODING=UTF8 PGPORT=54329 PGUSER=postgres PGHOST=127.0.0.1 PGTZ=UTC
cd "$(dirname "$0")/../.."
DEMO="ai_credits ai_gateway analytics_v10 answer_equivalence c1_home_summary c1_support fsrs_parity leagues learning_path practice_activity rewarded_ads tester_feedback"
fail=0
for t in $DEMO; do
  out=$("$PG/psql" -q -d ouioui_test -v ON_ERROR_STOP=1 -f "supabase/tests/$t.test.sql" 2>&1)
  if [ $? -eq 0 ]; then echo "PASS $t"; else echo "FAIL $t: $(echo "$out" | grep -m1 ERROR)"; fail=1; fi
done
echo "Las demás suites de supabase/tests/ requieren el currículo completo, que no forma parte de la edición pública."
exit $fail
