# Uso de IA generativa en OuiOui — qué es IA y qué no

Para la ficha de Google Play, la sección de contenido de la app y la revisión de la política de **contenido generado
por IA** de Google Play. Basado en el registro del AI Gateway (`supabase/functions/_shared/ai/registry.ts`).

## Qué GENERA la IA (texto nuevo)

| Función | Qué genera | Dónde se ve | Reporte en la app |
|---|---|---|---|
| Conversation y Escenarios | Respuestas de un personaje en francés, una ayuda en tu idioma y un «petit conseil» | Practicar → Conversation; misiones de escenario | Sí (⋯ → Reportar problema, tipo `conversation`) |
| Resumen de conversación | Qué hiciste bien, qué mejorar, vocabulario | Al terminar una conversación | Sí |
| Mazos de vocabulario IA | Tarjetas (palabra, traducción, ejemplo) sobre un tema que pides | Vocabulario → Crear con IA | Sí (tipo `card`) |
| Pratiquer plus | Ejercicios extra de un tema de gramática (validados antes de guardarse) | Práctica de un tema | Sí (tipo `exercise`) |
| Sugerencias de temas | Ideas de temas de vocabulario | Vocabulario | — |

## Qué EVALÚA la IA (feedback sobre lo que tú produces)

| Función | Qué evalúa | Notas |
|---|---|---|
| Écrire | Tu texto: puntuaciones, errores, versión corregida y consejos | Orientativo; reportable (tipo `writing_eval`) |
| Carnet | Una nota tuya: sugerencia y explicación | Tú decides si aceptas la corrección |
| Parler | La TRANSCRIPCIÓN de lo que dijiste (gramática, vocabulario, tarea) | **No evalúa la pronunciación** (no hay análisis fonético); reportable |
| DELF (Production écrite / orale) | Igual que Écrire / Parler | Estimación de preparación, **no es una nota oficial DELF** ni la emite ningún organismo oficial |

La **transcripción** de la voz la hace un modelo de reconocimiento (Whisper en Groq). El audio no se guarda.

## Qué es DETERMINISTA (sin IA)

Ruta y lecciones, corrección de ejercicios (opción, ordenar, emparejar, transformación, dictado, traducción con
respuestas aceptadas), repetición espaciada FSRS, repaso, gramática, plan semanal, coach, progreso y dominio, notas
del DELF de comprensión (oral y escrita), XP, vidas, gemas, liga, logros y la comparación palabra a palabra de
«repetir» y Shadowing. Si toda la IA se apaga, todo esto sigue funcionando (probado en la iteración 13).

## Garantías que se pueden afirmar (y las que NO)

- Sí: «el feedback de IA es orientativo y puede contener errores»; «la preparación DELF es una simulación, no oficial»;
  «puedes reportar cualquier respuesta de la IA»; «tus datos no se usan para entrenar modelos de OuiOui» (OuiOui no
  entrena modelos).
- No: «aprueba el DELF garantizado», «IA perfecta», «pronunciación certificada», «nota oficial», «profesor nativo».
- Sobre el proveedor: Groq recibe el texto/audio necesario y un identificador seudónimo. Si quieres afirmar algo sobre
  si Groq conserva o entrena con esos datos, compruébalo en sus condiciones vigentes antes de escribirlo.
