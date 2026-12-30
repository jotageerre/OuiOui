#!/bin/bash
# Reinicia la BD de pruebas local (puerto 54329) y aplica shim + schema.sql + migraciones. NUNCA apunta a producción.
PG=${PG_BIN:-$(dirname "$(command -v psql)")}; export PGCLIENTENCODING=UTF8 PGPORT=54329 PGUSER=postgres PGHOST=127.0.0.1
# Las suites asumen la zona horaria de Supabase (UTC). Para acentos/mayúsculas el clúster debe usar un proveedor ICU (ver docs/testing-local.md).
export PGTZ=UTC
cd "$(dirname "$0")/../.."
$PG/psql -q -c "drop database if exists postgres_t" postgres >/dev/null 2>&1
$PG/psql -q -c "drop role if exists anon" postgres >/dev/null 2>&1
for d in t; do :; done
$PG/dropdb --if-exists ouioui_test >/dev/null 2>&1; $PG/createdb ouioui_test
DB=ouioui_test
# roles son globales: se crean solo si faltan
$PG/psql -q -d $DB -f scripts/db-local/shim.sql 2>&1 | grep -v "already exists" | head -3
$PG/psql -q -d $DB -v ON_ERROR_STOP=1 -f supabase/schema.sql 2>&1 >/dev/null | grep -m1 "ERROR:" && { echo "FALLO schema.sql"; exit 1; }
# Parches de entorno para historial previo desordenado (no son parte de la migraci�n nueva)
[ -f scripts/db-local/prepatch.sql ] && $PG/psql -q -d $DB -f scripts/db-local/prepatch.sql >/dev/null 2>&1
for f in $(ls supabase/migrations/*.sql); do
  $PG/psql -q -d $DB -f scripts/db-local/prepatch.sql >/dev/null 2>&1
  out=$($PG/psql -q -d $DB -v ON_ERROR_STOP=1 -f $f 2>&1 >/dev/null | grep -m1 "ERROR:")
  if [ -n "$out" ]; then echo "FALLO(contin�a) $(basename $f): $out" | cut -c1-200; case "$f" in *practice_activity*) echo "LA MIGRACI�N A VALIDAR FALL�"; exit 1;; esac; fi
done
$PG/psql -q -d $DB -f supabase/seed.sql >/dev/null 2>&1   # logros y datos de ejemplo que usan las suites
echo "OK: schema + $(ls supabase/migrations/*.sql | wc -l) migraciones aplicadas"
