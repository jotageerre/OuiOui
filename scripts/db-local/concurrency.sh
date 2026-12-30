#!/bin/bash
PG=${PG_BIN:-$(dirname "$(command -v psql)")}; export PGCLIENTENCODING=UTF8 PGPORT=54329 PGUSER=postgres PGHOST=127.0.0.1; DB=ouioui_test
U=00000000-0000-4000-8000-0000000c0001
$PG/psql.exe -q -d $DB -c "insert into auth.users (id, aud, role, email) values ('$U','authenticated','authenticated','conc@ouioui.invalid') on conflict do nothing" 
call() { $PG/psql.exe -q -t -d $DB -c "begin; select set_config('request.jwt.claims','{\"sub\":\"$U\",\"role\":\"authenticated\"}',true); set local role authenticated; select public.record_practice_activity('$1','$2','$3'::jsonb); commit;" 2>&1 | grep -o '"xp" *: *[0-9]*\|ERROR.*' | head -1; }
echo "== A) 8 llamadas simultáneas con la MISMA referencia"
for i in 1 2 3 4 5 6 7 8; do call reading rd-a2-concurrent:20261125 '{"score":90}' & done | sort | uniq -c; wait
echo "== B) 30 referencias DISTINTAS en paralelo (tope diario de lectura = 15)"
for i in $(seq 1 30); do call reading rd-b1-par$i:20261125 '{"score":90}' & done | sort | uniq -c; wait
$PG/psql.exe -q -t -d $DB -c "select 'xp_total_registrado=' || coalesce(sum(xp),0) || ' filas=' || count(*) from public.practice_activity_log where user_id='$U'"
$PG/psql.exe -q -d $DB -c "delete from auth.users where id='$U'" ; $PG/psql.exe -q -t -d $DB -c "select 'tras borrar cuenta, filas log=' || count(*) from public.practice_activity_log where user_id='$U'"
