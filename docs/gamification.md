# Gamificación

- **XP**: por respuesta correcta según la sesión (`xp_per_correct`), bonus de nodo la primera vez, Écrire/Parler/
  Conversation/misiones con topes diarios (`_add_daily_xp`). El test de nivel y el DELF no dan XP por respuesta.
- **Vidas**: solo se pierden en la ruta «competitiva» (nodo aún no completado); se regeneran con el tiempo, con
  «Recuperar vidas» o con gemas. Replays, repaso, misiones, diagnóstico y DELF no quitan vidas.
- **Gemas**: sesión perfecta (máx. diario), logros, unidades; tienda (protector de racha, vidas).
- **Racha** con zona horaria del usuario y protectores; **ligas** semanales por XP.
- **Logros** (`achievements`): incluye logros de aprendizaje por familia (aciertos, estructuras, expresión oral).
- **Sonido**: solo efectos (nunca música), desactivables; con vibración opcional.

Funciones: `get_game_status`, `finish_session` (núcleo `_finish_session_core` + reglas de juego), `_settle_game`.
