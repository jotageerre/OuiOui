# Usos diarios de IA, proveedor Anthropic y hoja de ruta 2026 (iteración 15 · fase 1)

## Qué es un «uso»

Un **uso** es una acción explícita del alumno que se evalúa o se genera con IA. Cada alumno tiene **5 usos gratuitos
al día EN TOTAL** (no por función). Está en `ai_settings.daily_free_credits`; `ai_features.credit_cost` dice qué funciones lo gastan.

| Cuesta 1 uso | Cuesta 0 (interna, solo límites de seguridad) |
|---|---|
| `evaluate_writing`, `delf_writing` (Écrire / DELF escrito) | `speech_transcription` (STT: Parler, shadowing, voz de Conversation) |
| `evaluate_speaking`, `delf_speaking` (Parler respuesta libre / DELF oral) | `conversation_summary` (resumen final) |
| `carnet_correction` (Mon carnet) | `topic_suggestion` (caché compartida) |
| `conversation_turn`, `scenario_conversation` — **una conversación entera = 1 uso**, cobrado en su primer turno | `tts_generation` |
| `practice_generation`, `deck_generation` | |

Repetir / shadowing se comparan sin IA y no gastan nada. Ruta, FSRS, repasos y ejercicios deterministas no usan IA.

## Cómo funciona (todo en el servidor)

- **Reserva**: dentro de `_ai_claim` (mismo candado por usuario que la v13 → las ráfagas no superan el cupo). Orden de gasto:
  gratuitos del día y después créditos extra (`ai_credit_grants`). Un rechazo (límite global, de función, tamaño, concurrencia,
  circuito) **nunca cobra**.
- **Idempotencia por operación** (`op_key`, por defecto el `request_id`): repetir una operación ya cobrada no vuelve a cobrar.
  Conversation usa `conv:<id>` para que sus turnos 2..n y su resumen sean gratis.
- **Devolución**: `_ai_finalize` (envoltorio sobre `_ai_finalize_core`) devuelve el uso si la llamada que lo cobró termina en
  cualquier estado distinto de `ok` (proveedor caído/ocupado/timeout, salida inválida, liberada, reserva colgada cerrada por el
  cron). El consumo real del proveedor (tokens, audio) se reconcilia igual que antes.
- **Reinicio**: medianoche de `ai_settings.credit_reset_tz` (por defecto `Europe/Madrid`; validada por trigger). La app recibe
  `resets_at` y muestra la hora **local del dispositivo**.
- **Interruptor** `ai_settings.credits_enabled` (nace `false`): activar = `update public.ai_settings set credits_enabled = true;`
  **después de desplegar las Edge Functions** (las antiguas no mandan `op_key` y cobrarían cada turno de Conversation).
  Poner `false` es el rollback inmediato.
- **Siguen mandando** (independientes de los 5 usos): por minuto y por día por función, tokens/audio por usuario y día,
  concurrencia, presupuesto global y por modelo, circuito, anti-abuso, tamaños máximos.
- **App**: `get_my_ai_credits()` → `{enabled, daily_limit, free_used, free_remaining, extra_remaining, total_remaining, resets_at,
  ads_enabled}`. Componente `AiCreditsIndicator` («Usos gratuitos de IA hoy: 3/5» / «Has utilizado tus 5 usos gratuitos de hoy.»);
  se relee tras cada llamada de IA (`lib/ai.ts`). El botón «Ver anuncio para conseguir +1 uso» solo existe si `ads_enabled` y está
  deshabilitado hasta la fase 3.
- Tablas nuevas (RLS sin políticas, sin permisos para la app): `ai_credit_days`, `ai_credit_grants`, `ai_credit_spends`.
  Se borran en cascada con la cuenta.

## Proveedor de texto: Anthropic (Claude Haiku 5.5)

- Adaptador `anthropicLlm` en `_shared/ai/providers.ts` (API oficial Messages, `anthropic-version: 2026-10-21`, salida JSON con
  `output_config.format`, `effort` configurable con el secret opcional `ANTHROPIC_EFFORT`, por defecto `medium`; sin
  `temperature/top_p/top_k` ni prefill). Los esquemas se limpian de los límites que Anthropic no admite y `validation.ts` sigue
  validando todo.
- **Estado**: los 12 usos de texto siguen en **Groq `openai/gpt-oss-120b`**; STT en Groq `whisper-large-v3`; TTS (xAI) sin clave.
  Anthropic está en la allowlist con su tarifa pero **ninguna función lo usa** y **no existe `ANTHROPIC_API_KEY`**.
- **Cambiar**: `supabase secrets set ANTHROPIC_API_KEY=... --project-ref YOUR-PROJECT-REF`, desplegar funciones, validar UNA
  petición real y ejecutar `supabase/ops/ai-provider-anthropic-switch.sql` (escalonado: primero las evaluaciones).
  **Rollback**: `supabase/ops/ai-provider-anthropic-rollback.sql` (efecto en la siguiente petición, sin build).
- Subir antes los presupuestos: los de la v13 son los del plan gratuito de Groq (el switch trae cifras por coste que debes revisar).

## Validar Anthropic (una sola petición)

Con la clave puesta y la función `topic_suggestion` o `carnet_correction` de un usuario de prueba: una llamada, comprobar en
`ai_usage_events` (`provider='anthropic'`, tokens y `estimated_cost` rellenos, `status='ok'`) y que la corrección conserva el esquema
(`overall_score`, `errors[]`, …). No repetir en bucle.

## Hoja de ruta (cada fase independiente y verificable)

| Fase | Contenido | Archivos / dependencias |
|---|---|---|
| **1 (hecha)** | Créditos compartidos + adaptador Anthropic + indicador | `20261030100000_v15_ai_credits.sql`, `_shared/ai/*`, `AiCreditsIndicator`, suites `ai_credits` |
| **2** | Parler: grabar → STT → **previsualizar y editar la transcripción** → confirmar → evaluar → guardar (texto, nota, correcciones) en un historial «Mis voces» como Mis Textos | `evaluate-speaking` se parte en `transcribe` (STT, coste 0) y `evaluate` (1 uso, `op_key` = id del intento); tabla `speaking_attempts` ya guarda `transcript`/`evaluation` (añadir estado `draft` y `edited_transcript`); pantalla `speaking/[id].tsx` + lista nueva. Sin perder el audio ni la transcripción si falla la evaluación (ya se guardan antes) |
| **3** | AdMob recompensado: 1 anuncio verificado = 1 crédito | Requiere development build (no Expo Go). Edge Function SSV que verifica la firma de Google y llama a `_ai_grant_credit(user,'ad_reward', transaction_id, 1, expira_hoy)` (anti-replay por `unique(source, ref)`); límite diario configurable (nueva columna en `ai_settings`); `ai_settings.rewarded_ads_enabled` y el botón ya preparados |
| **4** | A2 y B2 hasta 195 actividades | Contador real = `lesson_nodes` por nivel (A2 85 · B1 195 · B2 70). Pipeline de contenido (`supabase/content`, `build-curriculum-sql`), IDs y orden congelados, append-only |
| **5** | C1 (195 actividades originales, con Écrire y Parler) | Los CHECK `level in ('A2','B1','B2')` (secciones, ejercicios, prompts, perfiles…) y los tipos TS `Level` deben ampliarse con migración; diagnóstico/test de nivel y DELF |
| **6** | Insignias nuevas; correo de soporte | `achievements` + `_grant_new_achievements` (v7); soporte: ver `docs/support-email.md` |
| **7** | Validación y preparación para publicación | `npm run check:release`, suites, auditorías |

## Fase 2 · Parler con transcripción editable y «Mis audios» (migración `20261030110000_v16_speaking_review.sql`)

Flujo (solo respuesta libre `answer`/`situation`): grabar → **transcribir** (STT, 0 usos) → revisar/editar → **confirmar** → evaluar (1 uso) → guardar.
Repetir/shadowing y el examen DELF cronometrado siguen en el flujo de una sola llamada (sin `mode`), igual que las versiones antiguas de la app.

- `evaluate-speaking` ahora tiene tres modos: sin `mode` (legacy), multipart `mode=transcribe` (crea un borrador en `speaking_drafts`) y JSON
  `{mode:'evaluate', draft_id, text}` (evalúa el texto confirmado). Lógica pura en `_shared/speaking-review.ts`; cableado en `evaluate-speaking/review.ts`.
- **Borradores aparte** (`speaking_drafts`, RLS dueño-solo, solo texto, se limpian a los 14 días): un borrador sin confirmar no genera XP, rachas,
  estadísticas ni evidencias. Al evaluar se crea el intento (`speaking_attempts`: `transcript` = texto evaluado, `stt_transcript` = lo que reconoció el STT)
  y se borra el borrador. Los intentos antiguos se leen igual (original = `transcript`). No se guarda audio.
- **Un solo cobro**: el intento usa la clave estable `draft:<id>` → `requestId('speak', …)`; reintentos, doble toque y confirmaciones repetidas no vuelven a cobrar,
  y un fallo técnico devuelve el uso (reglas de la fase 1). Si la evaluación falla, la última versión del alumno se guarda en el borrador (`edited_text`).
- El evaluador recibe solo texto y se le indica que no puede juzgar pronunciación ni fluidez; la nota global es la media de tarea, gramática y léxico.
- **Mis audios**: `get_my_audios()` / `get_my_audio(id)` / `discard_speaking_draft(id)` (solo del usuario); pantallas `audios/index` y `audios/[id]`
  (acceso desde Practicar → Parler). Un borrador sin enviar se puede revisar y mandar a corregir desde el detalle.
- Despliegue: migración v16 con el pipeline (`--suite speaking_review`) y `supabase functions deploy evaluate-speaking`. La app nueva requiere ambas;
  la app antigua sigue funcionando porque el flujo legacy no cambia.

## Soporte (guía para crear el buzón)

Ver `docs/support-email.md`.
