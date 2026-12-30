# Arquitectura

## Visión general

```
App (Expo Router, TypeScript)  ──supabase-js──▶  Postgres (RLS + RPC security definer)
        │                                              ▲
        └──fetch──▶ Edge Functions (Deno) ──service role┘──▶ Groq (texto, Whisper), TTS
```

- La app **no escribe tablas directamente**: casi todo pasa por RPC (`security definer`, `search_path = ''`) que
  validan al usuario (`auth.uid()`), y las tablas personales solo tienen política de **lectura del dueño**.
- Las funciones internas empiezan por `_` y están revocadas para `anon` y `authenticated`.
- La IA solo se llama desde las Edge Functions con secretos de Supabase; la app nunca ve claves.

## App (`src/`)

| Carpeta | Contenido |
|---|---|
| `src/app/(auth)` | Login, registro, olvido de contraseña |
| `src/app/(app)/(tabs)` | Ruta (Inicio), Práctica, Vocabulario, Repaso, Perfil |
| `src/app/(app)/session.tsx` | Motor de sesiones de ejercicios (ruta, práctica, repaso, misión, diagnóstico, corrección, DELF) |
| `src/app/(app)/…` | Écrire (`writing`), Parler (`speaking`), Conversation, misiones y escenarios (`missions`), DELF (`delf`), `shadowing`, `favorites`, `carnet`, `plan`, `diagnostic`, `errors`, `progress`… |
| `src/components/exercises` | Un único `ExerciseView` para todos los tipos + entradas reutilizables + `FeedbackPanel` |
| `src/lib` | Clientes de RPC por dominio (`learning`, `progress`, `study`, `experiences`, `personal`, `delf-api`…) y utilidades puras testeadas (`words`, `listening`, `path-layout`, `exercise-utils`, `recovery`…) |
| `src/context` | `AuthContext` (sesión) y `GameContext` (perfil, XP, vidas, preferencias) |
| `src/i18n` | Catálogos tipados ES (base) / EN; la paridad la impone TypeScript y `npm run audit:i18n` |

## Fuentes de verdad (una sola por dato)

| Dato | Fuente | Lo usan |
|---|---|---|
| Lo que el alumno ha demostrado | `learning_evidence` (una fila por respuesta / corrección / grabación) | todo el análisis |
| Dominio por concepto | `_concept_state` sobre `_concept_events` (carga de errores activos con decaimiento) | Carnet d'erreurs, repaso, plan, resumen de sesión |
| Competencias | `_skill_scores` | mapa de competencias, «hace 30 días», coach |
| Ejercicios practicables | `_practice_pool` / `_practice_counts` (concepto estricto) | práctica, repaso, replay, corrección, plan |
| Vocabulario | FSRS (`user_card_state`, `card_review_logs`) sobre `vocabulary_cards` y mazos | repaso de palabras |
| Plan de la semana | `weekly_plans` (solo la lista) + `_plan_progress` (avance desde datos reales) | Inicio (coach), `/plan` |

Nada de esto se recalcula en la app: las pantallas piden el resultado al servidor.

## Flujos principales

- **Sesión de ejercicios**: `start_*` crea una `practice_session` → `submit_answer` corrige (sin IA), guarda la respuesta
  (dispara la evidencia) y devuelve el feedback (o lo oculta en el examen blanco del DELF) → `finish_session` calcula XP
  y progreso.
- **Écrire / Parler / Conversation**: guardado por RPC → corrección en la Edge Function → evidencias por trigger.
- **Misiones y escenarios**: `open_mission` detecta los pasos hechos con datos reales (`_sync_mission`) y mantiene el
  contexto del escenario (`_sync_scenario_context`).
- **Contenido**: `supabase/content/**/*.mjs` → `scripts/build-*.mjs` (validación) → migraciones generadas idempotentes.

## Herramientas internas (no forman parte de la app)

- `tools/content-studio`: editor local de ejercicios con vista previa y la validación del build.
- `scripts/check-quality.mjs`: calidad pedagógica del currículo.
- `scripts/exercise-health.mjs`: dificultad observada y señales de ejercicios sospechosos.
