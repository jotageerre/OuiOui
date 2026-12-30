<p align="center">
  <img src="docs/banner.png" alt="OuiOui: aprende francés de A2 a B2" width="100%">
</p>

# OuiOui

**App móvil para aprender francés (MCER A2 → B2, con C1 en preparación) para hispanohablantes y anglohablantes.**

[English](README.md) · [Español](README.es.md) · [Français](README.fr.md)

Expo SDK 57 · React Native · TypeScript · Supabase (Postgres, RLS, Edge Functions) · Repaso espaciado FSRS

> **Código visible, todos los derechos reservados.** Puedes leerlo como parte de mi portfolio. No es software libre:
> ver [Licencia](#licencia).

## Qué es

Quien estudia por su cuenta rara vez tiene la retroalimentación que da un profesor. OuiOui es un curso estructurado para
el móvil que asocia cada error a un concepto de gramática o vocabulario, lo sigue en el tiempo y lo devuelve a la
práctica y al repaso. Combina una ruta de lecciones guiada, repaso espaciado, escritura y expresión oral libres con
corrección por IA y preparación del DELF.

**Objetivos pedagógicos:** avanzar por los niveles del MCER con objetivos explícitos; practicar las cuatro destrezas;
hacer visibles y accionables los errores; programar el repaso a partir de la evidencia y no de un calendario fijo.

## Sobre esta edición pública

El currículo completo es privado. Este repositorio contiene la aplicación, los motores de aprendizaje, el esquema de base
de datos y su modelo de seguridad, las Edge Functions y los tests, más un **currículo de demostración** (30 nodos de
lección, 141 ejercicios). El currículo completo del producto tiene más de 3.500 ejercicios de A2 a B2. Las pantallas que
dependen de contenido privado (por ejemplo, exámenes DELF y misiones) muestran estados vacíos, y las suites SQL que
necesitan ese contenido no se ejecutan aquí.

## Funcionalidades

| Estado | Significado |
|---|---|
| ✅ Verificada | Implementada y cubierta por tests automáticos ejecutados para esta edición |
| 🟡 Pendiente de validar | Implementada; sin validar en dispositivos reales o contra servicios externos reales |
| 🧪 Experimental | Tras un interruptor o incompleta |
| ⏳ Planificada | No implementada |

| Área | Qué hace | Estado |
|---|---|---|
| Ruta y ejercicios | Ruta por niveles, muchos tipos de ejercicio con una sola vista, corrección determinista que tiene en cuenta los acentos | ✅ |
| Repaso espaciado | FSRS (`ts-fsrs`) con implementación SQL contrastada con la de referencia en 600 repasos | ✅ |
| Carnet d'erreurs | Errores vinculados a conceptos con carga de error activa decreciente | ✅ (con contenido privado) |
| Écrire, Parler, Conversation | Corrección y juego de rol por IA en funciones del servidor | 🟡 lógica probada con proveedores simulados |
| Límites y créditos de IA | Cupos, presupuestos y concurrencia en el servidor | ✅ |
| Gamificación | XP, vidas, gemas, rachas, ligas | ✅ |
| Misiones, escenarios, DELF | Tareas reales y práctica de examen | 🟡 contenido no incluido aquí |
| Voz | Grabación y transcripción con Whisper; voz del dispositivo para la escucha | 🟡 |
| Anuncios recompensados | Anuncios opcionales de AdMob que dan créditos de IA, con verificación en servidor | 🧪 |
| Transcripción en vivo | Texto provisional en el dispositivo (`EXPO_PUBLIC_ENABLE_LIVE_STT`) | 🧪 |
| Audio propio en francés | Audio grabado o sintetizado con licencia verificada | ⏳ |

## Capturas

| | | |
|:---:|:---:|:---:|
| **Inicio** | **Ruta** | **Niveles** |
| <img src="docs/screenshots/inicio.png" width="250" alt="Inicio"> | <img src="docs/screenshots/ruta.png" width="250" alt="Ruta"> | <img src="docs/screenshots/niveles.png" width="250" alt="Niveles"> |
| **Completar la frase** | **Comprensión oral** | **Dictado** |
| <img src="docs/screenshots/ejercicio-completar.png" width="250" alt="Completar la frase"> | <img src="docs/screenshots/ejercicio-escucha.png" width="250" alt="Comprensión oral"> | <img src="docs/screenshots/ejercicio-dictado.png" width="250" alt="Dictado"> |
| **Vocabulario** | **Gramática** | **Repaso** |
| <img src="docs/screenshots/vocabulario.png" width="250" alt="Vocabulario"> | <img src="docs/screenshots/gramatica.png" width="250" alt="Gramática"> | <img src="docs/screenshots/repaso.png" width="250" alt="Repaso"> |
| **Practicar** | **Mi progreso** | **Perfil** |
| <img src="docs/screenshots/practicar.png" width="250" alt="Practicar"> | <img src="docs/screenshots/progreso.png" width="250" alt="Mi progreso"> | <img src="docs/screenshots/perfil.png" width="250" alt="Perfil"> |

<sub>Capturas de la versión web de la app sobre una base de datos local de demostración y con datos ficticios (usuario «Alex»). No se muestran Conversation ni Parler porque necesitan servicios de IA y micrófono.</sub>

## Arquitectura

```mermaid
flowchart LR
  A["App móvil<br/>Expo Router · React Native"] -->|"supabase-js (RLS)"| B[("Postgres<br/>RLS + RPC SECURITY DEFINER")]
  A -->|"HTTPS + JWT de usuario"| C["Edge Functions (Deno)"]
  C -->|"service role, solo servidor"| B
  C -->|"claves en el servidor"| D["Proveedores de IA<br/>texto · voz a texto · TTS"]
```

- **App:** pantallas con Expo Router, contexto de React para sesión y juego, catálogos tipados en español e inglés.
- **Backend:** casi toda escritura pasa por RPC `SECURITY DEFINER` con `search_path` fijado; las tablas personales solo
  las lee su dueño gracias a Row Level Security.
- **Gateway de IA:** cada llamada reserva cupo de forma atómica en la base de datos antes de llegar al proveedor y
  registra el uso después. El modelo, el límite de salida y los tiempos los decide el servidor, nunca el cliente.
  Proveedores: Groq (texto, Whisper), Anthropic (adaptador de texto alternativo) y xAI (síntesis de voz).
- **La IA se usa solo donde hace falta.** Corrección de ejercicios, puntuación, plan y repaso son deterministas.

Más: [arquitectura](docs/architecture.md) · [base de datos](docs/database.md) · [autenticación](docs/auth.md) ·
[IA](docs/ai.md) · [motor de aprendizaje](docs/learning-engine.md).

## Seguridad

- La app no lleva ninguna clave privada. Todo lo que empieza por `EXPO_PUBLIC_` es público por diseño.
- La autorización se aplica en la base de datos y en las Edge Functions, no en el cliente.
- Los endpoints de IA exigen sesión y aplican límites por usuario y globales.
- Si despliegas tu copia, activa además la confirmación de correo, CAPTCHA y límites de registro en Supabase Auth, y pon
  topes de gasto en tus cuentas de IA: los cupos por usuario no impiden por sí solos crear cuentas en masa.
- Vulnerabilidades, en privado: [SECURITY.md](SECURITY.md).

## Internacionalización y accesibilidad

Interfaz en español e inglés; `npm run audit:i18n` falla si hay textos visibles sin traducir y `npm run check:a11y` si hay
botones de icono, campos o imágenes sin etiqueta.

## Puesta en marcha

**Requisitos:** Node.js 22, npm, un proyecto propio de [Supabase](https://supabase.com), la CLI de Supabase y Expo Go o
una development build.

```bash
git clone <url-del-repositorio> ouioui && cd ouioui
npm ci
cp .env.example .env      # tu URL y clave anon/publishable de Supabase
npx expo start
```

1. `supabase link --project-ref <tu-ref>` (usa un proyecto desechable).
2. Aplica esquema, migraciones y datos iniciales: [docs/deployment.md](docs/deployment.md).
3. IA opcional: `supabase secrets set GROQ_API_KEY=...` y despliega `supabase/functions/`.

Todas las variables están en [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Pruebas

| Comando | Qué ejecuta |
|---|---|
| `npm test` | Tests de lógica (`node --test`) y de interfaz (Jest, Testing Library) |
| `npx tsc --noEmit` · `npm run lint` · `npm run typecheck:functions` | Comprobaciones estáticas |
| `bash scripts/db-local/reset.sh && bash scripts/db-local/run-sql-tests.sh` | Suites SQL en una BD local desechable ([guía](docs/testing-local.md)) |

## Limitaciones conocidas

- Solo contenido de demostración (ver arriba).
- Las integraciones de IA se prueban aquí con proveedores simulados; el comportamiento real depende de tus claves.
- Sin validar en dispositivos físicos para audio, voz, notificaciones y anuncios.
- Un aviso en `expo-router` → `query-string` → `decode-uri-component` requiere Expo SDK 58; como mitigación, la app
  descarta los enlaces profundos desmesurados.

## Créditos de terceros

Las fotografías proceden de Wikimedia Commons y otras fuentes con licencias Creative Commons o de dominio público; cada
una se atribuye en la app y en [el manifiesto de imágenes](src/content/expression-images.manifest.json). Ver
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Licencia

Copyright © 2026 Joaquín González Rodríguez. Todos los derechos reservados sobre el código y el contenido originales: se
permite consultarlos y el fork estándar de GitHub; no se permite reutilizarlos, modificarlos, redistribuirlos ni usarlos
comercialmente. Los componentes de terceros conservan sus licencias. Texto completo: [LICENSE](LICENSE).
