# Tests

## Unitarios (`npm test`)

`node --test` sobre `src/**/__tests__`, `supabase/functions/_shared/__tests__`, `scripts/__tests__` y
`tools/**/__tests__` (módulos puros: palabras, escucha, layout del mapa, errores, recuperación, generadores de contenido,
calidad, Content Studio, analítica anónima, formularios, micrófono, clasificación de errores, enlaces pendientes,
versión) + **tests de interfaz** (`npm run test:ui`: Jest + jest-expo + Testing Library sobre `src/**/__ui__/*.test.tsx`)
+ `npm run check:content`. `npm run check:a11y` (también dentro de `npm test`) falla si aparece un botón solo con
icono, un campo o una imagen sin etiqueta accesible.

### Tests de interfaz (`src/__ui__`)

Supabase está simulado (`jest.setup.js`: `global.__rpc`, `__signIn`, `__signUp`), sin red. Las rutas se montan con
`renderRouter` de `expo-router/testing-library`.

| Fichero | Cubre |
|---|---|
| `routing.test.tsx` | 1 ruta inexistente → 404 propia · 2 404 → Inicio · 10 `/legal?doc=privacy` · 11 `/legal?doc=terms` · 15 fallback global de error (y registro saneado) · 17 deep link inválido |
| `screens.test.tsx` | 3 formularios obligatorios (registro, carnet) · 4 error del servidor → mensaje + Reintentar · 16 sin conexión · 5 límite de intentos en login · 6 cargando · 7/12 favoritos vacío · 13 carnet vacío · 18 aviso de voz una vez + micrófono denegado + «Ahora no» · 19 versión visible · 20 etiqueta en botón-icono |

## SQL (`supabase/tests/*.test.sql`)

Cada suite crea usuarios temporales (`*@ouioui.invalid`), simula al alumno con
`set local role authenticated` + `request.jwt.claims` y termina en `rollback` (no deja datos). Se ejecutan con
`supabase db query --linked -f <suite>`; cada una termina con `… TESTS PASSED`.

| Suite | Cubre |
|---|---|
| `fsrs_parity` | FSRS: 600 repasos idénticos a la referencia |
| `learning_path`, `adaptive`, `answer_equivalence`, `content_i18n` | Ruta, selección adaptativa, equivalencias, idiomas |
| `learning_evidence`, `experiences`, `conseils_v7` | Evidencias, misiones/historias, unidades declarativas |
| `practice_progress_v8`, `learning_loop_v9` | Concepto estricto, dominio, plan, diagnóstico, dictado, replay, RLS |
| `srs_writing_rls`, `leagues` | RLS de repaso y Écrire, ligas |
| `v10` | DELF (puntuaciones A2/B1/B2, insuficiente, PE/PO, sin feedback, feedback final, tiempo, plan), escenarios, shadowing, objetivo/tiempo/plan/coach, favoritos, carnet, RLS |
| `analytics_v10` | Dificultad observada (insuficiente, fácil, equilibrado, difícil, esperada vs observada) y salud |
| `delf_v2` | Production écrite / orale con reloj del servidor, borrador y bloqueo sin perder texto, 2.º examen, «Mes examens», tendencias, RLS |
| `personal_v2` | Favoris V2 (deduplicación, búsqueda, repaso explícito) y Mon carnet V2 (corrección, decisiones, sin evidencias falsas, RLS) |
| `scenarios_v2` | Variantes, ramas, consecuencias, recuperación, final sin pasos que no aplican, RLS |
| `plan_delf` | DELF → plan semanal (prueba más floja, prueba que mejora, fecha cercana) |
| `ai_gateway` | AI Gateway (G1–G21): registro y allowlist de modelos, reserva atómica, uso real y coste, idempotencia, límites por minuto/día/tokens/audio, presupuesto global y por modelo (peticiones, tokens, audio, coste opcional y coste NULL), umbrales, circuito NORMAL/DEGRADED/DISABLED y automático, interruptor por función y por política, entrada demasiado grande, concurrencia, abuso → bloqueo temporal, reservas colgadas, RLS de uso/configuración/precios, `get_my_ai_allowance`, exportación y borrado |
| `readiness` | Estadísticas anónimas (sin identidad, lista cerrada, campos sensibles descartados, cuota, tabla ilegible), exportar mis datos (solo lo propio, sin secretos, sin anon), borrado de cuenta en cascada sin tocar a otro usuario |

Las mismas suites son las que ejecuta el pipeline de migraciones (`npm run db:check-migration`) **dentro** de la
transacción de cada migración, antes de aplicarla. Los tests del propio pipeline
(`scripts/__tests__/migration-check.test.mjs`) cubren: detección de RPC críticas, dry-run siempre con rollback, una
suite que falla detiene y no aplica, firmas/permisos/security conservados.

Exercise Health: `scripts/__tests__/health.test.mjs` (estados) y `tools/content-studio/__tests__` (abrir por id).

## E2E (scripts con usuario temporal contra la API real)

Recuperación de contraseña, núcleo, gamificación, i18n, conversación, funciones v7, Inicio v8, bucle v9 y v10
(DELF, escenarios, shadowing, favoritos, coach). Los que usan IA hacen pausas por el límite de Groq.
AI Gateway (v13): `ai-gateway.mjs` contra las Edge Functions desplegadas (humo mínimo con Groq: 2 correcciones, 1 grabación,
3 turnos) — doble toque = un cobro, tokens y audio reales, nada de contenido en el registro, interruptor/cupo/IA apagada
con una POLÍTICA solo del usuario temporal (nunca se toca la configuración global), app determinista sin IA, RLS por la
API, exportación y borrado. `ai-concurrency-rest.mjs`: concurrencia REAL por PostgREST (sesiones paralelas de alumnos)
sobre una función de prueba temporal: ráfaga del mismo alumno, presupuesto con 20 alumnos a la vez, 10/25 alumnos,
reconciliación. La CLI de Supabase no sirve para concurrencia (no aguanta varias sesiones a la vez).
Sin proveedor real en las pruebas de fallos: `supabase/functions/_shared/__tests__/ai-gateway.test.ts` (proveedor
falso: timeout, 429 con y sin Retry-After, 500, reintentos máximos, salida inválida, sin reintento por cuota, sin clave,
STT en segundos, presupuesto de contexto, «llamadas directas fuera del gateway = 0», sin claves en la app).
Previsión: `npm run ai:forecast` (tests en `scripts/__tests__/ai-forecast.test.mjs`).
Readiness (v12): usuarios temporales A y B; borrado sin sesión → 401, A con la contraseña o el id de B no borra a B,
A borra solo su cuenta; `export_my_data` solo devuelve lo de A; `track_events` por la API descarta email/texto.

## Validación completa de una iteración

`npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run check:quality`, `npm run audit:i18n`, `npx expo-doctor`,
todas las suites SQL, los E2E, `npx expo export --platform android` + búsqueda de secretos en el bundle, y una foto de
los datos reales (usuarios, progreso, XP, FSRS, gemas, vidas, logros) antes y después.
