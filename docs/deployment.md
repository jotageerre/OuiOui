# Despliegue

## Base de datos

El proyecto remoto no tiene historial de migraciones, así que **no** se usa `supabase db push` (intentaría
re-ejecutarlo todo) ni `supabase config push` (sobrescribiría la configuración de Auth) ni `db reset`.

### Pipeline seguro (obligatorio desde la iteración 11)

```bash
# 1. Comprobar (no aplica nada; todo con rollback)
SUPABASE_WORKDIR=<dir-enlazado> npm run db:check-migration -- supabase/migrations/<fichero>.sql
# 2. Aplicar solo si el paso 1 terminó en «OK»: repite TODAS las comprobaciones y después aplica + humo
SUPABASE_WORKDIR=<dir-enlazado> npm run db:check-migration -- supabase/migrations/<fichero>.sql --apply
```

Qué hace (`scripts/db-check-migration.mjs` + `scripts/migration-check/lib.mjs`):

1. **Foto previa** de todas las funciones públicas: firma, tipo devuelto, security definer/invoker,
   `search_path` y permisos de `anon` / `authenticated` / `service_role`.
2. **Detección**: si la migración crea, sustituye, renombra o borra una función de `CRITICAL_RPCS`
   (`submit_answer`, `finish_session`, `start_session`, `get_home`, `get_review_plan`, evidencia, `_concept_state`,
   `_practice_pool`, FSRS, plan semanal… y sus núcleos `_…_core`), o un trigger que la ejecuta, imprime
   **«⚠ CRITICAL RPC MODIFIED»** y exige las suites críticas (`learning_path`, `adaptive`, `learning_evidence`,
   `practice_progress_v8`, `learning_loop_v9`, `v10`, `srs_writing_rls`). Si no, solo la de humo (`learning_path`).
   `--suite nombre` añade suites.
3. **Dry-run**: una transacción por suite = migración (sin su `commit`) + suite + foto de firmas → `rollback` siempre.
4. **Firmas**: una función que desaparece, cambia de tipo devuelto, de security, de `search_path` o de permisos es
   un fallo, salvo que la migración lo declare con `-- @expect-change: nombre_funcion`. Una función nueva no puede
   ser ejecutable por `anon` ni security definer sin `search_path`.
5. **Al primer fallo se detiene**, sale con código 1 y **no aplica nada**. Con todo en verde y `--apply`, aplica la
   migración tal cual y ejecuta `learning_path` como humo.

Comprobado con `scripts/migration-check/fixtures/broken-submit-answer.sql` (un `submit_answer` que divide por cero en
sesiones DELF): se detecta como crítica, `learning_path` falla y la función de producción queda intacta (md5 igual).

Patrón para cambiar una RPC central: no se reescribe; se renombra el núcleo a `_<rpc>_core` (revocado) y se crea un
envoltorio con la misma firma, permisos y `search_path`; el pipeline lo valida antes de aplicarse.

Readiness (v12): `20261013100000_v12_readiness.sql` (estadísticas anónimas `track_events`, `export_my_data`,
retención en `_purge_old_records`) — aplicada con `--suite readiness --suite personal_v2`.

AI Gateway (v13): `20261014100000_v13_ai_gateway.sql` — aplicada con `--suite ai_gateway --suite readiness --suite personal_v2
--suite v10`. Desde esta iteración el pipeline exige `ai_gateway` si una migración toca `_ai_claim`, `_ai_finalize`,
`_ai_reject`, `_ai_reap_stale`, `_ai_cost` o `get_my_ai_allowance`. Cron `ouioui-ai-reap-stale` cada 5 minutos.

Créditos de IA (v15): `20261030100000_v15_ai_credits.sql` — aplicada con `--suite readiness --suite personal_v2 --suite v10`
(`ai_credits` se añade sola: el pipeline la exige con cualquier función `_ai_*`). Orden de salida: 1) migración (créditos
**apagados**), 2) `supabase functions deploy evaluate-writing evaluate-speaking conversation generate-practice
generate-vocabulary-deck suggest-topics generate-audio --use-api`, 3) `update public.ai_settings set credits_enabled = true;`,
4) `node scripts/e2e/ai-credits-concurrency-rest.mjs`. Rollback: `credits_enabled = false`. Detalle y cambio a Anthropic en
[ai-credits.md](ai-credits.md).

### Recuperación de lotes de contenido

La recuperación de un lote (`supabase/ops/rollback/batch-NN.sql`) es **conservadora**: aborta ante cualquier dato de alumno o dependencia desconocida y no se ejecuta sin autorización.
Distingue rollback del lote, corrección hacia delante y restauración de la base de datos: documentada de forma interna (no incluida en la edición pública).

### Operar la IA sin nueva APK (SQL con acceso de servicio)

```sql
-- apagar / encender una función (respuesta controlada «desactivada temporalmente» en la app)
update public.ai_features set enabled = false where feature = 'conversation_turn';
-- cambiar de modelo (solo modelos de la allowlist; si no, la FK lo impide)
update public.ai_features set model = 'openai/gpt-oss-20b' where feature = 'conversation_turn';
-- cupos, timeout, reintentos, tamaño máximo, contexto
update public.ai_features set per_day = 12, per_minute = 3, timeout_ms = 30000, max_retries = 1 where feature = 'evaluate_writing';
-- circuito global: normal | degraded (solo lo esencial) | disabled (ninguna llamada nueva)
update public.ai_settings set circuit_state = 'degraded';
-- presupuesto global y por modelo (al pasar a un plan de pago del proveedor)
update public.ai_settings set max_tokens_day = 5000000, max_requests_day = 20000, max_cost_day = 5, max_cost_month = 100;
update public.ai_model_allowlist set max_tokens_day = null, max_requests_day = null where model = 'openai/gpt-oss-120b';
-- nueva tarifa (con fecha: las anteriores se conservan)
insert into public.ai_pricing (provider, model, input_per_m, output_per_m, effective_from, source) values ('groq', 'openai/gpt-oss-120b', 0.15, 0.60, now(), 'consola Groq');
```
Informe interno: `SUPABASE_WORKDIR=<dir-enlazado> npm run ai:report [-- --days=30]`.

Orden: las migraciones de esquema de una iteración y después las de contenido generadas
(`npm run build:curriculum` antes).

## Edge Functions

```bash
supabase functions deploy <nombre> --project-ref <ref> --use-api
```
Secretos (solo en Supabase): `GROQ_API_KEY` (texto y transcripción) y, si algún día se usa la voz de xAI, `XAI_API_KEY`.
Nunca en `.env` de la app. El proveedor y el modelo de cada función ya no dependen de variables de entorno: están en
`ai_features` (AI Gateway). Al cambiar algo de `_shared/ai` hay que desplegar las 7 funciones con IA.

## App

- Desarrollo: `npx expo start` + Expo Go.
- Comprobación de bundle: `npx expo export --platform android` y buscar claves (`gsk_`, `xai-`, `service_role`,
  `sb_secret_`…) en la salida (el prefijo `sb_secret_` aparece como texto en `@supabase/functions-js`: no es una clave).
- Builds instalables (EAS): solo cuando se decida explícitamente. Antes: `npm run check:release -- --eas` sin bloqueos
  (ver `docs/release-checklist.md`, `docs/android-release-config.md` y `docs/play-console-steps.md`).
- Páginas legales públicas: `npm run build:legal-site` genera `legal-site/` desde los mismos textos de la app
  (`src/i18n/content/legal.ts`, `account-deletion.ts` y `src/config/legal.ts`); se despliega tal cual en un hosting estático.
- Antes de publicar: rellenar `app.json → expo.extra.supportEmail` (Ayuda muestra «pendiente» mientras esté vacío),
  completar los datos marcados «PENDIENTE» en `src/i18n/content/legal.ts` y hacer revisar los textos legales.

## Configuración manual en el Dashboard

Auth → URL Configuration (Site URL y Redirect URLs, ver `docs/auth.md`).
