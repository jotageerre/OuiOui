# Repetición espaciada (FSRS)

- Tarjetas: `vocabulary_cards` (catálogo curado y generado; las **personales** tienen `owner_id` y solo las ve su dueño).
- Mazos: `vocabulary_decks` (de OuiOui, generados por IA, «Mis errores de vocabulario» y «Mis palabras guardadas»)
  y `deck_cards`. Una tarjeta entra en el repaso del alumno cuando está en un mazo suyo.
- Estado: `user_card_state` (estabilidad, dificultad, vencimiento); historial: `card_review_logs`.
- RPC: `get_review_queue`, `review_card`, `get_review_counts` (con límite diario de nuevas y de repasos).
- Modos (`_review_mode`): recordar, elegir significado, producir, hueco, escuchar, frase (los dos últimos usan el ejemplo).
- La implementación SQL es idéntica a la de referencia: `supabase/tests/fsrs_parity.test.sql` compara 600 repasos.

## Cómo entra vocabulario nuevo

| Origen | Acción |
|---|---|
| Mazos de OuiOui / IA | añadir el mazo |
| Vocabulario desde errores (v9) | `accept_vocab_suggestions` → «Mis errores de vocabulario» |
| Vocabulaire utile, favoritos (v10) | `add_cards_to_review` → «Mis palabras guardadas» |
| Mon carnet, frase favorita (v10) | `add_phrase_to_review` / `notebook_to_review` → tarjeta personal |

**Guardar (⭐ favoritos) no añade al repaso**: son acciones distintas.
