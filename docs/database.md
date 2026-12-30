# Base de datos

Proyecto Supabase enlazado (`supabase/.temp`, no se versiona). Postgres con RLS en todas las tablas.

## Reglas

- **Lectura**: tablas personales con política `select` del dueño (`auth.uid() = user_id`); contenido global legible
  por usuarios autenticados (o solo por RPC cuando contiene soluciones, como `stories`).
- **Escritura**: solo por RPC `security definer` con `search_path = ''`, que validan entradas y propiedad.
  `revoke all … from anon, authenticated` en tablas; `grant execute` solo en las RPC públicas.
- **Funciones internas** (`_nombre`): revocadas para la app; algunas concedidas solo a `service_role` (Edge Functions).
- **Límites por usuario y día** con `_row_rate_limit` (triggers) en tablas que reciben escrituras.
- Ninguna migración borra datos de usuario.

## Migraciones

`supabase/migrations/*.sql`, en orden de nombre. Las `content_*` son **generadas** (no se editan a mano):
`20261005110000_content_v4.sql` (currículo clásico), `20261007130000_content_experiences.sql`,
`20261008110000_content_units.sql` (unidades declarativas), `20261010110000_content_diagnostic.sql` y
`20261011190000_content_v10.sql` (glosario, DELF, escenarios, shadowing).

Iteración 10: `20261011100000_v10_personal.sql` (vocabulario útil, favoritos, Mon carnet, tarjetas personales),
`…110000_v10_delf.sql`, `…120000_v10_scenarios.sql`, `…130000_v10_shadowing.sql`, `…140000_v10_personalization.sql`
(objetivo, tiempo, plan con minutos, coach), `…150000_v10_analytics.sql` (dificultad y salud, internas).

## Tablas principales (por dominio)

| Dominio | Tablas |
|---|---|
| Perfil | `profiles` (nivel, idioma, objetivo, `goal_level`, `goal_target_date`, `study_minutes_week`) |
| Ruta | `course_sections`, `course_units`, `lesson_nodes`, `user_node_progress` |
| Ejercicios | `exercises` (`context`: null = ruta/banco · mission · content · diagnostic · delf), `practice_sessions`, `exercise_attempts`, `user_exercise_stats` |
| Aprendizaje | `learning_evidence`, `learning_concepts`, `learning_structures`, `user_errors`, `grammar_topics` |
| Vocabulario | `vocabulary_cards` (`owner_id` solo en tarjetas personales), `vocabulary_decks`, `deck_cards`, `user_card_state`, `card_review_logs`, `vocab_suggestion_dismissals` |
| Producción | `writing_prompts`, `writing_submissions`, `writing_evaluations`, `speaking_prompts` (kind repeat · answer · situation · shadowing), `speaking_attempts` |
| Conversación | `conversation_scenarios`, `conversations` (`mission_id` en escenarios), `conversation_messages` |
| Experiencias | `missions` (`kind` mission · scenario), `mission_progress` (`context` del escenario), `stories`, `story_progress` |
| Plan y DELF | `weekly_plans` (`budget`), `delf_exams`, `delf_attempts` |
| Personal | `favorites`, `notebook_entries` |
| Gamificación | `user_game_state`, `gem_transactions`, `point_events`, `achievements`, `user_achievements`, ligas |

## Aplicar cambios

No hay historial remoto de migraciones: cada fichero se aplica con
`supabase db query --linked --workdir <dir enlazado> -f <ruta absoluta>` (ver `docs/deployment.md`).
**Toda migración pasa por el pipeline seguro** (`npm run db:check-migration -- <fichero> [--apply]`, detalle en
`docs/deployment.md`): nunca se aplica una RPC central sin haber ejecutado antes sus suites en la misma transacción
que la migración, con `rollback`.
