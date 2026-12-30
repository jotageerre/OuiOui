# Audio propio y simulacros DELF/DALF — investigación previa (2026-11-01)

Estado: **investigación; nada implementado ni generado.** Cada punto marcado «por verificar» debe confirmarse en la fuente oficial antes de implementarlo.

## DALF C1 (France Éducation international)
Fuente consultada (resumen de búsqueda; **la página oficial se debe leer directamente antes de implementar**): https://www.france-education-international.fr/article/dalf-c1 y el manuel du candidat / sujet démo del propio organismo.
- Cuatro competencias, cada una sobre 25 (total 100). Duración total de las pruebas colectivas ≈ 4 h.
- Compréhension de l'oral (~40 min, 2 ejercicios, documento largo de ~8 min escuchado dos veces; entrevista, conferencia o debate).
- Compréhension des écrits (50 min, 1 ejercicio).
- Production écrite (2 h 30, 2 ejercicios: síntesis de documentos y ensayo argumentativo; los límites de palabras difieren entre fuentes secundarias → **por verificar** en el manual oficial).
- Production orale: individual, 2 examinadores, 2 partes (exposé y entretien); duración y criterios **por verificar**.
- Umbral de aprobación citado por una fuente secundaria: 50/100 con mínimo 5/25 por prueba → **por verificar**.
Regla del proyecto: no se inventan puntuaciones oficiales; los simulacros serán «propios de OuiOui»; la producción escrita/oral solo se evaluará con la IA existente como orientación, nunca como nota oficial.

## Voz propia con licencia utilizable (Piper TTS u otra)
Hallazgos preliminares (búsqueda; **no verificados en las fichas originales**):
- El repositorio `rhasspy/piper-voices` se declara MIT, con voces francesas `siwis`, `upmc` y `mls`. La licencia del repositorio no equivale a la de los datos de cada voz.
- `siwis`: según una copia de terceros, CC BY 4.0 (uso comercial con atribución) → confirmar en la ficha original y en la base SIWIS.
- `upmc` y `mls`: sin licencia verificada (MLS suele ser CC BY 4.0; UPMC: **no asumir**).
- El motor `piper-tts` puede tener licencia distinta a las voces (algunas versiones GPL): como los audios generados no son el programa, hay que confirmar si la licencia del motor afecta a la salida (normalmente no) y no redistribuir el binario sin cumplirla.
Pasos antes de generar nada: (1) abrir cada ficha/MODEL_CARD y el dataset; (2) guardar los textos de licencia en `docs/licences/`; (3) generar 3–5 audios de prueba por nivel y comprobar la reproducción en Android; (4) subirlos al bucket `audio` con metadato de voz y licencia; (5) marcar «con audio real» solo los ejercicios cuyo archivo se haya reproducido de verdad.
Diferencias entre niveles: velocidad (A2 lenta y clara; C1 ritmo natural), varias voces solo si hay más de una voz con licencia verificada, pausas y ruido ambiente no simulados.
Hasta entonces: **voz del dispositivo** (única fuente actual); no hay archivos generados ni URLs.
