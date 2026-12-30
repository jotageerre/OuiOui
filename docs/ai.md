# IA

Proveedor: **Groq** (modelo de texto y Whisper para transcribir), solo desde las Edge Functions con el secreto
`GROQ_API_KEY` en Supabase (si existiera `XAI_API_KEY`, `_shared/llm.ts` lo preferiría). Ninguna clave en la app,
en `EXPO_PUBLIC_*` ni en el repositorio.

## Dónde se usa

| Función | Uso |
|---|---|
| `evaluate-writing` | Corrección de Écrire (criterios, errores con concepto, versión corregida) |
| `evaluate-speaking` | Transcripción (Whisper) + corrección de respuestas libres; en `repeat` y `shadowing` solo transcribe y compara sin IA |
| `conversation` | Personaje de la escena, ayuda y resumen; en escenarios recibe un contexto compacto |
| `generate-practice`, `generate-vocabulary-deck`, `suggest-topics` | Contenido generado bajo demanda (validado) |
| `generate-audio` | Audio de ejercicios y tarjetas |

## Dónde NO se usa

Corrección de ejercicios, puntuación DELF (salvo la corrección de PE/PO, que es la de Écrire/Parler), analítica,
dificultad, salud de ejercicios, plan semanal, reparto del tiempo, favoritos, validación del currículo, recuento de
palabras, test de nivel. La pronunciación no se puntúa (la transcripción no lo permite).

## Seguridad y coste

- Límites diarios por usuario y tipo (`ai_generations`), registro de cada llamada (modelo, uso, error), detección de
  inyección de prompts (`looksLikeInjection`), salidas validadas con esquema.
- Conversation envía como máximo los 16 últimos mensajes + una nota de contexto acotada; los escenarios añaden ≤ 700
  caracteres (decisiones, lo ya dicho, resumen previo), nunca el historial completo.
- Plan gratuito de Groq: ~8000 tokens/min; los E2E que encadenan IA hacen pausas.
