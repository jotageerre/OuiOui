# Motor de aprendizaje

Todo es determinista y se calcula en SQL (sin IA). La IA solo corrige producción libre (ver `docs/ai.md`).

## Evidencias

`learning_evidence`: una fila por cosa demostrada (respuesta, corrección de Écrire o Parler, conversación, repaso…):
competencia, concepto, resultado 0–1, peso, fuente (`path`, `practice`, `review`, `mission`, `diagnostic`, `delf`,
`shadowing`…), referencia. La rellenan triggers; `on conflict do nothing` evita duplicados.
- Escucha con ayuda: acierto sin ayuda 1 · con frase con huecos 0,85 · con transcripción 0,6; volver a escuchar no penaliza.
- Dictado fallado = proporción de palabras bien (máx. 0,79); acentos y letras también cuentan en Orthographe.
- Shadowing: escucha (peso 1) y expresión oral (peso 0,5) con la proporción de palabras reconocidas; **nunca** pronunciación.

## Dominio por concepto

`_concept_state` recorre los eventos del concepto: carga de errores activos A con decaimiento de 45 días, +1 por fallo,
crédito por acierto (más en rachas y en días distintos); estado nuevo · en curso · mejorando · dominado. El histórico
nunca se borra.

## Repaso y práctica

- `_practice_pool` (concepto estricto) para «Practicar», el repaso por concepto, el replay y «Corregir mis errores».
- **Replay**: tras un fallo en práctica o repaso, otro ejercicio del mismo concepto (otra frase, fuera de la ventana de
  20 h) al final de la sesión; máx. 2; opcional al cerrar.
- **Corregir mis errores**: 2–5 ejercicios de los conceptos fallados en una corrección de Écrire o Parler.

## Plan semanal y coach

`get_weekly_plan`: se crea la primera vez en la semana y se guarda solo la lista de objetivos; el avance sale siempre de
los datos (sesiones del concepto, repasos FSRS, grabaciones, textos corregidos, sesiones de escucha, misiones, DELF).
- **Sin tiempo disponible**: reglas de v9 (2 conceptos con errores activos, FSRS que vence, Parler, Écrire, escucha).
- **Con tiempo** (`study_minutes_week`): reparto por cuotas documentadas (conceptos 30 · FSRS 20 · escucha 15 · Parler 15 ·
  Écrire 15 · misión 5, ajustadas por objetivo y competencias débiles; FSRS no más de lo que vence; examen blanco si
  hay DELF a ≤ 12 semanas) → objetivos (5 min por sesión de concepto o escucha, 4 por Parler, 15 por Écrire y por misión).
- Si cambia el tiempo y el plan aún no tiene avance, se rehace; con avance, se mantiene.
- «Ajouter à mon plan» del DELF añade sus conceptos practicables al mismo plan.
- `get_weekly_coach`: plan + semana pasada (competencias que subieron o bajaron ≥ 3 puntos con datos fiables) +
  dificultades, en una sola llamada para Inicio. Sin datos, no se inventa ninguna mejora.

## Test de nivel

30 ítems (A2/B1/B2). Nivel = el más alto con ≥ 65 % y ≥ 55 % en los anteriores. Solo cambia el nivel si el alumno lo confirma.

## Préparer le DELF

Cuatro pruebas que reutilizan los motores (ejercicios, Écrire, Parler). **Entraînement**: feedback, pistas, reintentos.
**Examen blanc**: el servidor no devuelve el feedback ni acepta pistas, hay límite de tiempo (con 30 s de margen) y una
prueba no se repite; la corrección se ve al final (`get_delf_review`). Puntuación: CO y CE = 25 × aciertos / ítems;
PE = corrección real / 4; PO = media de tarea, gramática y vocabulario / 4. Sin las cuatro notas no hay total.
Estimación (no oficial; referencia DELF 50/100 y 5/25): sólida ≥ 70 y todas ≥ 12,5 · cerca ≥ 50 y todas ≥ 5 · aún no.

## Escenarios

Misiones largas con contexto persistente (`mission_progress.context`): decisiones, lo que el alumno dijo en Parler,
el resumen de la conversación, el vocabulario usado y los conceptos fallados. La conversación del escenario recibe un
resumen compacto (≤ 700 caracteres). El resultado solo muestra competencias con ≥ 2 evidencias, estructuras usadas,
«Mots utiles» y «À revoir».

## Analítica interna

`_exercise_difficulty` (≥ 20 intentos para clasificar; very easy … very hard frente a la dificultad esperada) y
`_exercise_health` (precisión extrema, distractor dominante, abandono, reintentos). Solo informan (`npm run health`).
