> Historial de iteraciones (antiguo README). La documentación vigente está en [README.md](../README.md) y en `docs/`.
> Este fichero se conserva como registro de decisiones; puede describir estados anteriores del proyecto.

# OuiOui · App de francés (React Native + Expo + Supabase)

## 1. Configurar Supabase paso a paso

1. **Crear el proyecto**: en [supabase.com](https://supabase.com) → *New project*. Guarda la contraseña de la BD.
2. **Copiar las claves**: *Project Settings → API* → copia la *Project URL* y la *anon / publishable key*.
3. **Crear las tablas**: *SQL Editor → New query* → pega [supabase/schema.sql](../supabase/schema.sql) → *Run*. Crea:
   - **Usuarios**: `profiles` (se rellena sola con un trigger al registrarse en Auth).
   - **Contenido**: `lessons`, `vocabulary_items`, `audio_exercises`, `audio_questions`, `grammar_sections`.
   - **Logros**: `achievements` (catálogo), `user_achievements` (conseguidas), `lesson_progress`, `point_events`.
   - **Seguridad (RLS)**: el contenido lo lee cualquier usuario con sesión; el progreso, solo su dueño.
   - **Funciones**: `complete_section()` (suma puntos y desbloquea insignias) y `weekly_progress()`.
4. **Subir los audios**: *Storage → New bucket* → nombre `audio`, marcado como **Public**. Sube los mp3 y copia su URL pública.
5. **Datos de ejemplo**: en [supabase/seed.sql](../supabase/seed.sql) cambia `TU-PROYECTO` por el tuyo y ejecútalo en el SQL Editor.
6. **Auth**: *Authentication → Sign In / Providers → Email* activado. Para desarrollar más rápido, desactiva *Confirm email*.

## 2. Crear la app Expo

```bash
npx create-expo-app@latest ouioui
```

```bash
cd ouioui
```

```bash
npx expo install @supabase/supabase-js @react-native-async-storage/async-storage react-native-url-polyfill expo-audio
```

Después:

1. Borra la carpeta `src/` que trae la plantilla y copia la `src/` de este proyecto.
2. Copia `.env.example` como `.env` y pega tus claves de Supabase.
3. Guarda el logo de OuiOui como `assets/images/icon.png` (se usa como icono y en el login).
4. Arranca la app:

```bash
npx expo start
```

## 3. Esquema de componentes

```
src/
├─ app/                              Rutas (Expo Router)
│  ├─ _layout.tsx                    AuthProvider → GameProvider → Stack.Protected + BadgeModal
│  ├─ (auth)/login.tsx               Inicio de sesión
│  ├─ (auth)/register.tsx            Registro
│  └─ (app)/
│     ├─ _layout.tsx                 Cabecera azul + PointsChip
│     ├─ index.tsx                   Lecciones por nivel (SectionList) + WeeklyProgress
│     ├─ lesson/[id].tsx             Pestañas: VocabularyCards | AudioQuiz | GrammarSection
│     └─ progress.tsx                Puntos, WeeklyProgress, BadgeGrid, cerrar sesión
├─ components/
│  ├─ VocabularyCards.tsx            Tarjetas seleccionables (palabra ES → opción FR)
│  ├─ AudioPlayer.tsx                Play/pausa, reinicio y barra (expo-audio)
│  ├─ AudioQuiz.tsx                  AudioPlayer + preguntas de opción múltiple
│  ├─ GrammarSection.tsx             Explicación + ejemplos FR/ES
│  ├─ Badge.tsx                      Badge, BadgeGrid y BadgeModal (insignia nueva)
│  ├─ WeeklyProgress.tsx             Barras L→D + meta semanal
│  ├─ PointsChip.tsx                 ⭐ puntos en la cabecera
│  ├─ AuthScreen.tsx / ui.tsx        Marco de login y Button / Field / Card
├─ context/
│  ├─ AuthContext.tsx                Sesión de Supabase
│  └─ GameContext.tsx                Puntos, progreso, insignias, semana (useReducer)
├─ lib/
│  ├─ supabase.ts                    Cliente con sesión persistente
│  ├─ api.ts                         Todas las consultas
│  └─ types.ts                       Tipos de las tablas
└─ constants/theme.ts                Colores del logo y meta semanal
```

## 4. Funciones de `src/lib/api.ts`

| Función | Parámetros | Devuelve |
|---|---|---|
| `signUpUser(email, password, username)` | strings | `Session \| null` (null si hay que confirmar el email) |
| `loginUser(email, password)` | strings | `Session` |
| `logoutUser()` | — | `void` |
| `getProfile(userId)` | `string` | `{ id, username, total_points }` |
| `getLessonsByLevel()` | — | `{ A2: Lesson[], B1: Lesson[], B2: Lesson[] }` |
| `getLesson(lessonId)` | `number` | `Lesson` |
| `getVocabularyExercises(lessonId, optionsCount = 4)` | `number, number` | `{ id, prompt, options[], correctIndex, example }[]` |
| `getAudioExercises(lessonId)` | `number` | `{ id, title, audio_url, transcript, audio_questions[] }[]` |
| `getGrammarSections(lessonId)` | `number` | `{ id, title, explanation, examples[{fr, es}] }[]` |
| `getLessonProgress()` | — | `{ lesson_id, section, score }[]` |
| `completeSection(lessonId, section, correct, total)` | `number, 'vocabulary'\|'audio'\|'grammar', number, number` | `{ points_awarded, total_points, new_achievements[] }` |
| `getAchievements()` | — | `Achievement[]` |
| `getUnlockedAchievementIds()` | — | `string[]` |
| `getWeeklyProgress()` | — | `{ day: 'YYYY-MM-DD', points }[]` (7 días, lunes → domingo) |

## 5. Reglas de puntos

- 10 puntos por acierto, pero **solo cuenta la mejora** sobre tu mejor intento en esa sección (repetir no infla los puntos).
- Gramática: «He terminado de leer» = 10 puntos la primera vez.
- Las insignias se comprueban en el servidor cada vez que completas una sección; las nuevas aparecen en un modal.
- Para añadir insignias, inserta filas en `achievements` con `kind` = `points`, `sections` o `weekly_points`.

## 6. Ruta de aprendizaje y motor de ejercicios (v2)

### Base de datos
`supabase/schema.sql` + `supabase/seed.sql` son el esquema original. Encima se aplican, **en orden**, las migraciones de `supabase/migrations/` (todas idempotentes y sin borrar datos):

| Migración | Qué añade |
|---|---|
| `20261002120000_learning_path.sql` | `course_sections → course_units → lesson_nodes → exercises`, `grammar_topics`, progreso (`user_node_progress`, `practice_sessions`, `exercise_attempts`), RLS y RPC |
| `20261002120100_curriculum_seed.sql` | Currículo A2/B1/B2 (generado, no editar a mano) |
| `20261002120200_ai_generations.sql` | Registro de llamadas a IA (TTS/Grok) para controlar costes |

```bash
supabase db query --linked -f supabase/migrations/<archivo>.sql
```

### RPC que usa la app
`get_level_path(level)`, `get_home_summary()`, `start_session(node | topic)`, `submit_answer(session, exercise, answer)`, `finish_session(session)`.
La app **nunca** lee las respuestas correctas (la tabla `exercises` no es legible) ni escribe progreso o XP: corrige y puntúa el servidor.

XP: +2 por acierto la primera vez, +10 al completar un nodo, +5 la primera sesión perfecta; repetir da +1 por acierto y 0 si ya se ganó XP con esa actividad ese día. Se aprueba con un 60 %.

### Contenido
Edita `supabase/content/curriculum.mjs` y regenera el SQL:
```bash
npm run build:curriculum
```
Las unidades sin `nodes` aparecen en el mapa como «Próximamente».

### Tests
```bash
npm test                                                        # lógica pura (node --test)
supabase db query --linked -f supabase/tests/learning_path.test.sql   # flujo completo en BD, termina en ROLLBACK
```

### Audio (Edge Function `generate-audio`)
Si un MP3 no existe, la app pide a `generate-audio` que lo genere con la voz de xAI (`POST https://api.x.ai/v1/tts`, `language: "fr"`) y lo guarda en el bucket `audio`; después se reutiliza. Mientras no haya clave, la app usa la voz francesa del dispositivo y lo indica.

```bash
supabase secrets set XAI_API_KEY=... --project-ref YOUR-PROJECT-REF   # nunca en .env ni en EXPO_PUBLIC_*
supabase functions deploy generate-audio --project-ref YOUR-PROJECT-REF --use-api
```

## 7. OuiOui v3: Vocabulario + SRS, Écrire, Parler e IA (Grok)

### Navegación
Cinco pestañas (`src/app/(app)/(tabs)/`): **Ruta** (panel del día + mapa), **Vocabulario**, **Repasar**, **Practicar** (Écrire · Parler · Grammaire) y **Perfil**. Encima, a pantalla completa: `session`, `flashcards`, `grammar/[id]`, `deck/[id]`, `writing/[id]`, `writing/result/[id]`, `writing/history`, `speaking/[id]`, `errors`.
Las «lecciones clásicas» ya no aparecen en la interfaz: su contenido está integrado en la Ruta y sus archivos (`lessons.tsx`, `lesson/[id].tsx`) se conservan por compatibilidad.

### Migraciones (aplicar en este orden, todas idempotentes y sin borrar datos)
| Migración | Qué añade |
|---|---|
| `20261003100000_learning_core_v2.sql` | Preferencias, conceptos, capa común de errores (`user_errors`) y dominio, tipos AUXILIARY_CHOICE / TRANSFORM_SENTENCE / WRITING_SHORT, nodos Écrire y Parler |
| `20261003100100_fsrs_vocabulary.sql` | FSRS-6 en PL/pgSQL, mazos, tarjetas, estado por usuario, historial de repasos y sus RPC |
| `20261003100200_writing_speaking_ai.sql` | Écrire, Parler, racha en zona horaria local, Home, Perfil, Mis errores |
| `20261003100300_content_v2.sql` | Contenido curado v2 (generado): pasado A2/B1, consignas, mazos de OuiOui |
| `20261003100400_harden_privileges.sql` | Quita privilegios de escritura heredados en las tablas originales |
| `20261003100500_topic_suggestions.sql` | «Recomendado para ti» sin IA + caché de sugerencias |
| `20261003100600_review_queue_learn_ahead.sql` | Cola de repaso con aprendizaje adelantado |

### Repetición espaciada (FSRS)
El planificador es un port fiel de **ts-fsrs 5.4.2 (FSRS-6)** a PL/pgSQL: se ejecuta en el servidor (la app no puede tocar sus intervalos). Pasos de aprendizaje 1 min / 10 min, reaprendizaje 10 min, retención objetivo 0,9, sin fuzz.
`supabase/tests/fsrs_parity.test.sql` compara 600 repasos simulados con la librería de referencia (regenerar: `npm run build:fsrs-test`).

### Edge Functions (IA)
| Función | Qué hace | Sin `XAI_API_KEY` |
|---|---|---|
| `generate-vocabulary-deck` | Mazo temático con Grok (JSON validado, anti-duplicados, caché por tema y nivel) | 503 `not_configured` → mazos de OuiOui |
| `suggest-topics` | Sugerencias de temas por unidad (caché 14 días, compartida) | Solo sugerencias curadas |
| `evaluate-writing` | Corrección de Écrire (feedback pedagógico, no oficial) | El texto se guarda; autorrevisión |
| `evaluate-speaking` | Transcripción (xAI STT) + feedback de lengua. **No puntúa pronunciación** | Autoevaluación guiada |
| `generate-practice` | «Pratiquer plus»: lote nuevo cuando quedan < 4 ejercicios sin ver | Se practica con los existentes |
| `generate-audio` | Voz (xAI TTS) de ejercicios y tarjetas, una vez y cacheada | Voz del dispositivo |

Arquitectura: **Expo → Supabase Edge Function → xAI**. Texto: `POST https://api.x.ai/v1/responses` con *structured outputs* (`json_schema`, `strict`) y `store: false`. Todas las respuestas se validan otra vez en `supabase/functions/_shared/validation.ts` (un reintento si fallan) y cada llamada queda en `ai_generations` (modelo, tipo, nivel, tema, tokens, coste, estado, error). Límites diarios por usuario en `_shared/usage.ts`.

Secrets (Supabase → Edge Functions → Secrets; **nunca** en la app ni en el repositorio):
```
XAI_API_KEY            obligatorio para la IA
XAI_TEXT_MODEL         opcional (por defecto grok-4.3)
XAI_REASONING_EFFORT   opcional (por defecto low)
XAI_TTS_VOICE          opcional (por defecto ara)
```
Desplegar: `supabase functions deploy <nombre> --project-ref YOUR-PROJECT-REF --use-api`

### Contenido
Fuentes en `supabase/content/`: `curriculum.mjs`, `passe.mjs` (A2 «Parler du passé», B1 «Raconter et nuancer»), `prompts.mjs` (Écrire y Parler), `decks.mjs` (mazos de OuiOui). Regenerar SQL: `npm run build:curriculum`.
Los materiales de referencia (fichas de Les Zexperts FLE, Le Baobab Bleu y una ficha de conjugación del imparfait) se usaron como guía pedagógica: conceptos, progresión y **tipos** de ejercicio (complète, fais une phrase, transforme, corrige, être ou avoir, raconte). Los textos y ejercicios de OuiOui son propios; las fichas no se incrustan en la app.

### Tests
```bash
npm test                          # lógica pura: ruta, motor, SRS, validación de IA, normalización (node --test)
npm run typecheck:functions       # tipos de las Edge Functions (tsc con un shim de Deno)
supabase db query --linked -f supabase/tests/fsrs_parity.test.sql
supabase db query --linked -f supabase/tests/learning_path.test.sql
supabase db query --linked -f supabase/tests/srs_writing_rls.test.sql   # SRS, XP, errores, RLS entre dos usuarios
```
Los tests SQL se ejecutan dentro de una transacción con ROLLBACK: no dejan datos.

## 8. OuiOui v4: errores de IA, equivalencias, vidas, gemas, ligas, Conversation, B2 y seguridad

### Migraciones nuevas (en este orden; idempotentes, sin borrar datos)
| Migración | Qué añade |
|---|---|
| `20261004100000_answer_equivalence.sql` | `accent_policy` (ignore/warn/strict), pronombres sujeto opcionales y cifras = letras, `submit_answer` con `matched` / `equivalent` |
| `20261004110000_gamification.sql` | Vidas, gemas, protector de racha, «Recuperar vidas», `game_config`, `start_session`/`finish_session` envueltos |
| `20261004120000_review_limit.sql` | Límite diario de repasos (50/100/200/sin límite) sin tocar FSRS |
| `20261004130000_leagues.sql` | Ligas semanales Bronze → Diamant, cierre con `pg_cron` + cierre perezoso |
| `20261004140000_conversation.sql` | 8 escenarios curados, conversaciones, «Ajouter à mon vocabulaire» |
| `20261004150000_writing_text_types.sql` | Tipos de texto `essay` y `report` |
| `20261004160000_content_v3.sql` | Contenido curado v3 (GENERADO: `npm run build:curriculum`), incluye 10 unidades B2 nuevas |
| `20261004170000_privacy_security.sql` | Nombre de usuario validado, reportes, `security_events`, retención |
| `20261004180000_row_limits.sql` | Límites diarios por usuario en tablas de escritura |
| `20261004190000_perf_timezones.sql` | Zona horaria sin `pg_timezone_names` (get_game_status 524 → 7 ms) |

### Proveedor de IA
`supabase/functions/_shared/llm.ts`: usa **xAI** si existe `XAI_API_KEY` y, si no, **Groq** con `GROQ_API_KEY`
(texto: `openai/gpt-oss-120b`, structured outputs strict; transcripción: `whisper-large-v3`). Groq no tiene voz en francés:
el audio usa la voz del dispositivo. Los errores del proveedor se traducen a códigos estables
(`ai_timeout`, `ai_no_credit`, `ai_unavailable`, `ai_busy`…) y la app los convierte con `src/lib/ai-errors.ts`.

### Edge Functions nuevas
`conversation` (start / reply / reply_audio / finish) y `delete-account` (vuelve a pedir la contraseña).

### Configuración manual pendiente
- URLs de redirección del enlace «¿Olvidaste tu contraseña?»: ver la sección 10 (sustituye a la recomendación anterior
  de `exp://**`, demasiado amplia: cualquier proyecto de Expo Go podría recibir el token).
- Recomendado: activar la confirmación de email (evita revelar en el registro si un email ya existe).

### Auditoría de seguridad (resumen)
- **RLS** en todas las tablas de `public`; `anon` no tiene permisos; `authenticated` solo SELECT (las escrituras van por RPC
  `security definer` con `search_path=''`). Funciones internas (`_*`) no invocables desde la app.
- **Secretos**: solo como secrets de Edge Functions (`GROQ_API_KEY`, opcional `XAI_API_KEY`). Nada en `EXPO_PUBLIC_*`,
  repositorio ni APK (comprobado en el bundle exportado).
- **Prompt injection**: texto del alumno delimitado y neutralizado (`<` `>`), longitudes máximas, esquemas JSON estrictos
  validados otra vez; la IA no puede cambiar XP, vidas, gemas, progreso, SRS, roles ni RLS. Intentos sospechosos → `security_events`.
- **Límites**: cupos diarios de IA por usuario (incluidos TTS y Conversation), límites por tabla, reportes 20/día,
  borrado de cuenta 5 intentos fallidos/hora. Auth: límites propios de Supabase + mensajes que no revelan si un email existe.
- **No aplica**: CSRF y cookies (la app usa tokens Bearer, no cookies), XSS/clickjacking (no hay DOM ni web pública),
  inyección SQL (consultas parametrizadas/RPC, sin SQL dinámico con datos del usuario).
- **CORS**: se mantiene `*` en las Edge Functions: las apps nativas no usan CORS y el acceso exige un JWT válido;
  restringir orígenes no añadiría protección y rompería pruebas web.
- **Retención**: `security_events` 90 días, `ai_generations` anonimizado a los 180 días, mensajes de Conversation 12 meses.

### SDK de terceros en la app
supabase-js, Expo (router, audio, speech, file-system, constants, linking, splash, fonts), React Native y sus librerías de
navegación, AsyncStorage, vector-icons. Sin analítica, publicidad ni seguimiento. Eliminados por no usarse:
`@expo/ui`, `expo-glass-effect`, `expo-symbols`, `expo-image`, `expo-web-browser`, `expo-device`.

### Tests
```bash
npm test                                                         # 52 tests (errores de IA, auth, equivalencias, conversación…)
supabase db query --linked -f supabase/tests/answer_equivalence.test.sql
supabase db query --linked -f supabase/tests/leagues.test.sql
```

## 9. OuiOui v5: idioma de la interfaz (ES/EN), variedad adaptativa y sonido

**Idiomas.** Se aprende siempre francés; la lengua de apoyo es español de España o inglés.
- Primer arranque: pantalla en inglés para elegir idioma (se guarda en el dispositivo y en `profiles.interface_language`; tras iniciar sesión manda el servidor). Instalaciones anteriores = es-ES sin preguntar. Cambio inmediato en Perfil → Ajustes → Idioma.
- UI: catálogos tipados en `src/i18n/locales/<idioma>/` (si falta una clave en `en`, no compila). `npm run audit:i18n` debe dar 0 textos sin localizar.
- Contenido: el español sigue en las columnas base; cada tabla de contenido tiene `i18n jsonb` (`{"en": {...}}`). La memoria de traducción es `supabase/content/i18n/en.json`; `node scripts/build-curriculum-sql.mjs --check` falla si falta alguna traducción. Otro idioma (de, it, pt…) = otro JSON, sin copiar el currículo.
- El servidor localiza (`_support_lang`, `_tr`, `_localize_exercise`) y corrige FR→EN con reglas inglesas (contracciones, ortografía GB/US, números). ES y EN nunca se mezclan: los ejercicios sin la lengua del alumno no se eligen.
- IA: Écrire, Parler y Conversation responden en la lengua de apoyo; mazos, sugerencias y práctica se generan bilingües una sola vez (caché compartida, tema canónico).

**Variedad adaptativa** (`_select_exercises`): historial por variante (`user_exercise_stats`), firma de plantilla contra repeticiones disfrazadas, prioridad no vistos → fallados → poco vistos → antiguos, ventana de 20 h, «Practicar otra vez» ≥ 60 % nuevo, intercalado 70/20/10, dificultad según dominio, sesiones reanudables (3 h). Bancos curados por concepto en `supabase/content/banks.mjs` (318 variantes). Vocabulario: una tarjeta FSRS con 6 modos (recall, significado, producir, hueco, escucha, frase).

**Sonido.** Solo efectos (10 WAV originales, 205 KB, generados con `python scripts/generate-sfx.py`): `playSound('correct')` en `src/lib/sound.ts`. Ajustes en Perfil → Ajustes → Sonido y vibración. Sin efectos mientras se graba o suena audio de aprendizaje. Música de fondo: ninguna.

**Migraciones v5** (aplicar en orden con `supabase db query --linked -f`): `20261005100000_interface_language`, `…105000_content_i18n`, `…110000_content_v4` (generada), `…120000_ai_support_language`, `…130000_adaptive_variants`, `…140000_node_concepts_sync`, `…150000_vocab_sentence_mode`.
**Tests SQL nuevos:** `supabase/tests/content_i18n.test.sql`, `supabase/tests/adaptive.test.sql` (transacción con ROLLBACK).

## 10. OuiOui v6: recuperación de contraseña, evidencias de aprendizaje, repaso, misiones e historias

### Recuperar contraseña (configuración manual obligatoria en Supabase)
Causa del enlace a `localhost:3000`: **Site URL** = `http://localhost:3000` y las URLs de la app no están en la lista
**Redirect URLs**; Supabase descarta el `redirectTo` no permitido y usa la Site URL. Se arregla solo en el Dashboard:
1. Supabase → proyecto → **Authentication → URL Configuration**.
2. **Site URL**: `ouiouiapp://`
3. **Redirect URLs** → *Add URL*: `ouiouiapp://reset-password` (app instalada / development build).
4. Solo para probar con **Expo Go**: añadir la URL exacta que muestra Metro, p. ej. `exp://192.168.1.50:8081/--/reset-password`,
   y quitarla al terminar. No usar `exp://**`.
5. (Opcional) **Authentication → Emails → Templates → Reset password**: pegar `supabase/templates/recovery.html`
   (ES/EN según `interface_language`, usa `{{ .ConfirmationURL }}`).

App: `src/lib/recovery.ts` (análisis del enlace y validaciones, puro), `src/lib/recovery-session.ts` (abre la sesión de
recuperación con `setSession` / `exchangeCodeForSession` / `verifyOtp`, `updateUser`, cierra todas las sesiones),
`src/app/reset-password.tsx`. No se guarda ningún token: solo una marca `ouioui:recovery_pending` en AsyncStorage para
cerrar una recuperación abandonada al reabrir la app.
`src/app/+native-intent.tsx` lleva a `/reset-password` cualquier enlace de recuperación, aunque Supabase lo devuelva
sin la ruta (`ouiouiapp://#…&type=recovery`, cuando la URL pedida no está en Redirect URLs); la URL se guarda solo en
memoria (`src/lib/recovery-inbox.ts`). En desarrollo se registra en Metro qué trae el enlace (`[recovery]`, sin tokens).

### Modelo común de evidencias
`learning_evidence` (solo lectura para el alumno; la escriben triggers de `exercise_attempts`, `card_review_logs`,
`writing_evaluations`, `speaking_attempts`, `conversations` y las historias). Todo lo demás se calcula en SQL a partir de
ahí, sin segunda fuente de verdad:
- **Carnet d'erreurs** `get_mistakes`: agrupado por concepto; estado nuevo / en curso / mejorando / dominado; prioridad.
- **Mapa de habilidades** `get_skill_map`: ventana 180 días, peso `exp(-días/30)` × dificultad, prior 50 % con K=3;
  «datos insuficientes» con < 8 evidencias (< 3 en hablar/escribir/pronunciación) o un solo día.
- **Repaso** `get_review_plan` / `start_review_session`: FSRS existente → errores → escucha → pronunciación.
- **Informe semanal** `get_weekly_report`, **objetivo** `profiles.learning_goal` (`set_learning_goal`),
  **contexto del alumno** para Conversation `_learner_context` (solo `service_role`, ≤ 600 caracteres).

### Misiones, historias, Français réel y laboratorio de pronunciación
Declarativos (datos en `supabase/content/experiences.mjs` → migración generada `20261007130000_content_experiences.sql`):
4 misiones, 2 historias ramificadas, 4 textos reales, 20 frases de laboratorio. Las respuestas de las historias no salen
del servidor. El laboratorio usa solo lo que existe: transcripción + palabras coincidentes/faltantes (sin porcentajes por
fonema).

### Migraciones v6 (en orden, `supabase db query --linked -f`)
`20261007100000_learning_evidence`, `…110000_personalization`, `…120000_experiences`, `…125000_exercise_context`,
`…130000_content_experiences` (generada), `…140000_prompt_by_id`.

### Tests
`supabase/tests/learning_evidence.test.sql`, `supabase/tests/experiences.test.sql` (ROLLBACK, usuarios temporales, RLS
entre dos alumnos), `src/lib/__tests__/recovery.test.ts`.

## 11. OuiOui v7: unidades declarativas, estructuras, Matching/Transformation, Défi du jour y logros

### Añadir una unidad = añadir un fichero
`supabase/content/units/<nivel>-<tema>.mjs` exporta `defineUnit({...})` (kit: `supabase/content/units/_kit.mjs`):
unidad (`section` + `position`, o `fills: true` para ocupar un hueco «Próximamente»), nodos con ejercicios de ids estables,
microgramática (`topics`), conceptos, estructuras, consignas de Écrire/Parler, banco de repaso, retos, misiones y logros.
Todo texto de interfaz va en `L('es', 'en')`. Después:
```bash
npm run build:curriculum    # valida y regenera las migraciones de contenido
npm test                    # tests + `check:content` (solo lectura: falla si algo está mal o desactualizado)
```
El validador (`scripts/build-units.mjs`) detecta ids duplicados o reservados, opciones vacías/repetidas, respuestas fuera de
rango, referencias rotas (conceptos, temas, consignas, estructuras, secciones, unidades), competencias y niveles inválidos,
traducciones que faltan, audio inexistente, rutas incoherentes y patrones que no reconocen sus propios ejemplos.

### Motor (genérico)
- `learning_structures`: estructuras («tu dois + infinitif») y errores típicos («tu dois de + infinitif») como expresiones
  regulares sobre el texto normalizado, sin IA. Las usan la corrección, Écrire, Parler, misiones y logros.
- Respuestas con varias soluciones: `answer.flex` (estructura pedida + contenido, «raíz*»); un error de estructura anula la respuesta.
- MATCH_PAIRS: resultado por pareja (`pair_results`), evidencia parcial (3/4 = 0,75) y modo audio (`left_audio`).
- TRANSFORM_SENTENCE: `content.use` («Usa: devoir»); también cuenta como escritura (peso 0,5).
- Défi du jour: `speaking_prompts.category = 'defi'`, en `get_home`; XP una vez al día (fuente `challenge`) → racha.
- Logros por evidencias: `achievements.kind` `family_correct` / `family_structures` / `family_speaking` + `scope`.

### Migraciones v7 (en orden)
`20261008100000_content_engine_v7`, `20261008110000_content_units` (GENERADA), `20261008120000_engine_v7_fixes`.
Tras regenerar el currículo clásico, vuelve a aplicar `content_units` (coloca las unidades declarativas).

### Tests
`supabase/tests/conseils_v7.test.sql` (estructuras, corrección flexible, emparejar, evidencias, Carnet, repaso, misión,
Défi, logros, RLS entre dos alumnos) y `scripts/__tests__/build-units.test.mjs` (validador).

## 12. OuiOui v8: práctica estricta por concepto, errores activos ≠ historial, retos con estado «hecho»

### Práctica estricta
`_select_exercises` (práctica de un TEMA) ya no mezcla los «conceptos débiles» del alumno ni rellena con otros temas:
esa mezcla adaptativa queda solo para las sesiones de la ruta. «Practicar» un concepto (Carnet, repaso) usa
`_practice_pool` y solo devuelve ejercicios de ESE concepto (formatos variados; banco de cualquier nivel si ya lo
falló; nodos de niveles inferiores). El validador de contenido falla si un ejercicio no pertenece a los conceptos de
su lección (`concepts` del nodo o del tema).

### Modelo de dominio (una sola fuente: `_concept_state`, sobre `learning_evidence`)
Histórico (fallos de siempre, nunca se borra) ≠ errores activos (lo que queda por trabajar). Fórmula documentada en
la migración `20261009100000_practice_progress_v8.sql`: carga A con decaimiento de 45 días, +1 por fallo
(+0,25 si se repite), −0,35·(1+0,25·racha)·(×2 en un día nuevo) por acierto; activos = ⌈A−0,25⌉ (máx. fallos reales).
Los errores que detecta la IA en Écrire / Parler / Conversation también son evidencias con fecha (y su historial).
RPC: `get_mistake_dashboard(week|month|all)`, `get_concept_history(concepto)`, `get_concept_progress(concepto, periodo)`.

### Retos del día y repaso
`get_home.writing/speaking`: la misma consigna todo el día y `done` cuando hay un resultado válido guardado hoy
(corrección guardada / grabación transcrita o autoevaluada). `get_review_plan`: cada apartado lleva `done`; lo hecho
hoy no suma minutos. La app vuelve a pedir Inicio y Repaso al volver a la pantalla (useFocusEffect).

### Palabras
Regla común (DELF: lo que va entre espacios; «j'ai» y «c'est-à-dire» = 1; cifras sí, puntuación suelta no):
`src/lib/words.ts` y `public._count_words`. Parler: objetivo `speaking_prompts.min_words/max_words` (o por nivel:
A2 20–40 · B1 40–70 · B2 70–120); Écrire: `writing_prompts.min_words/max_words` con contador en vivo.

**Contador de palabras EN VIVO en Parler: no disponible en Expo Go.** Hoy se graba → se sube → Whisper (Groq)
transcribe el archivo completo; Expo Go no permite módulos nativos de reconocimiento de voz, así que durante la
grabación solo se muestra la duración real y el número de palabras aparece al terminar, contado sobre la
transcripción. Para un recuento en vivo real haría falta una development build con un reconocedor en el dispositivo
(p. ej. `expo-speech-recognition`, resultados parciales) o un STT en streaming por WebSocket (Groq no lo ofrece), y
mantener Whisper para la transcripción final que se evalúa.

### Tests
`supabase/tests/practice_progress_v8.test.sql` (A–K + RLS), `src/lib/__tests__/words.test.ts`,
`scripts/__tests__/build-units.test.mjs` (coherencia lección ↔ concepto).

## 13. OuiOui v9: test de nivel, plan semanal, escucha progresiva, dictado y refuerzo

Todo se calcula en SQL con reglas documentadas (sin IA) sobre las fuentes que ya existían: `learning_evidence` →
`_concept_events` → `_concept_state`, `_practice_pool`, `_skill_scores`, FSRS (`user_card_state` / `card_review_logs`).
Tablas nuevas solo donde no había dónde guardar el dato: `weekly_plans` (la lista de objetivos de la semana, para que
no cambie) y `vocab_suggestion_dismissals` (palabras descartadas). Ambas con RLS de solo lectura del dueño.

### Test de nivel (`start_diagnostic`, `get_diagnostic_result`, `apply_diagnostic_level`)
30 ítems (`exercises.context = 'diagnostic'`, fuente `supabase/content/units/diagnostic.mjs`): 10 por nivel A2 · B1 ·
B2 (gramática, vocabulario, comprensión escrita y oral con un dictado). Sesión normal del motor (sin vidas ni XP, se
reanuda durante 1 día). Nivel global = el más alto con ≥ 65 % en ese nivel y ≥ 55 % en los anteriores; por
competencia ≥ 67 % (≥ 4 ítems o «Datos insuficientes»); hacen falta ≥ 20 respuestas y ≥ 6 por nivel. Recomienda nivel
de inicio y los conceptos de gramática fallados por debajo. Expresión escrita y oral: no medidas. Solo «Usar X como mi
nivel» (con confirmación) cambia `profiles.current_level`; XP, nodos, FSRS y logros no se tocan. Perfil → «Volver a
evaluar mi nivel»; Inicio lo ofrece a quien empieza (XP < 200 y sin test).

### Plan semanal (`get_weekly_plan(0|1)`, pantalla `/plan`, tarjeta en Inicio)
Capa por encima del Review Engine (no lo duplica): se crea la primera vez que se pide en la semana y se guarda solo la
lista. Objetivos: 2 conceptos con más prioridad y errores activos (3 sesiones si prioridad ≥ 3), repasos FSRS que
vencen esta semana, Parler 2–3, Écrire 1–2 y escucha 2 si es débil. El avance sale siempre de los datos (sesiones del
concepto, `card_review_logs`, grabaciones, textos corregidos, sesiones con ≥ 3 ejercicios de escucha): pendiente /
en progreso / completado. Dominar un concepto lo completa; si todos los conceptos están completos entra la siguiente
debilidad (máx. 4). La semana anterior se lee para el resumen, nunca se crea.

### Escucha progresiva y dictado
Escuchar → responder → volver a escuchar (sin penalizar; se registra `replays` en la respuesta) → velocidad 0.8 / 1.0 /
1.2 → pista con huecos (`src/lib/listening.ts`) → transcripción (solo en comprensión, nunca en dictado). Evidencia de
un acierto: sin ayuda 1 · con huecos 0,85 · con transcripción 0,6. Dictado: `_dictation_diff` compara palabra a
palabra (ignora puntuación, mayúsculas y tipo de apóstrofo; distingue acento, ortografía, otra palabra, falta, sobra:
«fini» por «finisse» es otra palabra). Un dictado fallado vale la proporción de palabras bien (máx. 0,79) y los errores
de acento / letras son además evidencia de Orthographe (Carnet d'erreurs).

### Refuerzo
- **Replay**: tras un fallo en práctica o repaso, otro ejercicio del MISMO concepto (otra frase, fuera de la ventana de
  20 h, mismo pool estricto) al final de la sesión; máx. 2; nunca en la ruta. Son opcionales: `finish_session`
  (`20261010120000_replay_finish.sql`) quita los replays sin responder.
- **«Corregir mis errores»** tras Écrire / Parler: 2–5 ejercicios de los conceptos de ESA corrección que tienen
  ejercicios (`get_corrective_preview`, `start_corrective_session`). Nunca errores fonéticos (no se miden).
- **Resumen de sesión** (`get_session_summary`): has mejorado / à revoir / siguiente paso, con datos reales.
- **Hace 30 días → Ahora** en el mapa de competencias, solo si entonces había datos suficientes (±3 = estable).
- **Vocabulario desde los errores**: tarjetas falladas en ≥ 2 respuestas distintas (60 días); solo entran en FSRS si
  el alumno las añade (mazo «Mis errores de vocabulario»).
- **Écrire**: `writing_prompts.word_target_mode` = `recommended` (orienta, no bloquea) o `required` (`WORDS_REQUIRED`).

### Contenido nuevo
Conceptos que no tenían ejercicios: present, genre_accord, syntaxe, orthographe (A2), pronoms, connecteurs, registre
(B1): 6 ejercicios originales cada uno en 2–4 formatos, con su microgramática (`*-transversal.mjs`). 3 dictados de
subjuntivo (B2). 30 ítems del test de nivel.

### Parler: transcripción en vivo (futuro)
Sigue igual que en v8: grabación honesta (duración real), transcripción completa al terminar y palabras frente al
objetivo después. Un contador en vivo necesitaría un reconocedor en el dispositivo en una development build
(p. ej. `expo-speech-recognition` con resultados parciales) o STT en streaming; no se ha añadido ninguna dependencia
nativa para no romper Expo Go.

### Migraciones v9 (en orden)
`20261010100000_learning_loop_v9.sql`, `20261008110000_content_units.sql` (regenerada),
`20261010110000_content_diagnostic.sql`, `20261010120000_replay_finish.sql`.

### Tests
`supabase/tests/learning_loop_v9.test.sql` (1–20 + RLS con dos alumnos), `src/lib/__tests__/listening.test.ts`.

## 14. OuiOui v10 y v11 (resumen; detalle en `docs/`)

v10: DELF (entraînement / examen blanc), escenarios, shadowing, objetivo y tiempo, coach semanal, favoritos, Mon carnet,
Vocabulaire utile, Content Studio, calidad curricular, analítica de dificultad.

v11 (2026-10-09):
- **Pipeline de migraciones seguras** (`npm run db:check-migration`): toda migración se prueba con sus suites en la misma
  transacción y con rollback, compara firmas y permisos y no aplica nada si algo falla.
- **DELF V2**: reloj del servidor en la Production écrite (borrador en el servidor, bloqueo y entrega automática sin
  perder texto) y en la orale (preparación → producción); examen blanco no pausable; 2.º examen B1 y A2;
  «Mes examens» con comparación por nivel y modo y tendencias sin inventar.
- **Favoris V2 / Mon carnet V2**: guardar desde 8 sitios, deduplicación, búsqueda y filtros, repaso solo explícito;
  corrección del carnet con el motor de Écrire (Accepter / Garder / Ajouter l'erreur au repaso, sin falsa maestría).
- **B1**: auditoría y 4 unidades nuevas (plus-que-parfait, hipótesis, discurso indirecto, y / en).
- **Calidad**: de 43 a 7 avisos (los 7 restantes, a propósito: unidades con historial por posición).
- **Exercise Health accionable**: REVIEW / WATCH / OK / INSUFFICIENT DATA → `npm run studio -- --exercise=<id>`.
- **Scénarios V2**: variantes por intento, ramas por decisión, consecuencias y recuperación.
- **DELF → plan semanal** y «Prochaine étape» tras DELF, escenario, Écrire, Parler y shadowing.
- **Transcripción en vivo experimental** detrás de `EXPO_PUBLIC_ENABLE_LIVE_STT` (development build; Expo Go igual).

Migraciones v11 (en orden): `20261012100000_v11_delf_v2.sql`, `20261012110000_v11_personal_v2.sql`,
`20261012120000_v11_scenarios_v2.sql` (junto con `content_v10` regenerado, en una transacción),
`20261012130000_v11_plan_delf.sql`; contenido regenerado: `content_v4`, `content_units`, `content_experiences`,
`content_diagnostic`, `content_v10`. Tests nuevos: `delf_v2`, `personal_v2`, `scenarios_v2`, `plan_delf`.
