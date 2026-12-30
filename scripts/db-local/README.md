# Base de datos de pruebas LOCAL (sin Docker, sin Supabase en la nube)

PostgreSQL portable (`scoop install postgresql`) en el puerto **54329**, base `ouioui_test`. Nunca apunta a producción.

- `shim.sql`: imita lo mínimo de Supabase (roles `anon`/`authenticated`/`service_role`, esquema `auth` con `users`, `uid()`, `jwt()`).
- `prepatch.sql`: parches de entorno para el historial previo desordenado (p. ej. `missions.variants` se usa en `content_v10`
  antes de añadirse en `v11`). No forman parte de ninguna migración.
- `reset.sh`: recrea la base, aplica `shim.sql`, `supabase/schema.sql` y todas las migraciones. Las migraciones de contenido
  que ya fallan en una base nueva por restricciones previas se registran y se saltan; **la migración a validar nunca se salta**.
- `concurrency.sh`: llamadas paralelas reales a `record_practice_activity` (idempotencia y tope diario bajo carrera).
- `credits.sh`: concurrencia real sobre `_ai_claim` (el gateway de créditos que comparten `evaluate_writing` y `evaluate-expression`).
- Test: `psql -p 54329 -U postgres -h 127.0.0.1 -d ouioui_test -f supabase/tests/practice_activity.test.sql`.

Limitaciones: PostgreSQL 19 local frente a la versión de Supabase; el esquema `auth` es simulado (no hay GoTrue ni `storage`).
El cliente de PostgreSQL se localiza con `psql` en el PATH, o con la variable `PG_BIN` (directorio de los binarios).
