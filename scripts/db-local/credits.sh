#!/bin/bash
# Concurrencia real sobre _ai_claim (el mismo gateway que usan evaluate_writing y evaluate-expression: feature 'evaluate_writing')
PG=${PG_BIN:-$(dirname "$(command -v psql)")}; export PGCLIENTENCODING=UTF8 PGPORT=54329 PGUSER=postgres PGHOST=127.0.0.1; DB=ouioui_test
newuser() { U=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python -c "import uuid;print(uuid.uuid4())"); $PG/psql.exe -q -d $DB -c "insert into auth.users (id, aud, role, email) values ('$U','authenticated','authenticated','c-$U@ouioui.invalid')"; }
claim() { $PG/psql.exe -At -d $DB -c "select (j->>'ok')||':'||coalesce(j->>'code',j->>'reason','') from (select public._ai_claim('$U','evaluate_writing','$1',500,2000,null,'$2')::jsonb j) q" 2>&1 | head -1 | cut -c1-60; }
newuser; echo "== A) 8 claims simultáneos con la MISMA request_id"
for i in $(seq 1 8); do claim dup-1 op-dup & done | sort | uniq -c; wait
newuser; echo "== B) 40 claims simultáneos con request_id DISTINTAS (usuario nuevo)"
for i in $(seq 1 40); do claim par-$i op-par-$i & done | sort | uniq -c; wait
$PG/psql.exe -At -d $DB -c "select 'reservas registradas: ' || count(*) from public.ai_usage_events where user_id='$U'"
