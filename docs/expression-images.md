# Décris l'image · imágenes, procedencia y cómo añadir más

OuiOui **no distribuye ninguna imagen cuya procedencia y licencia no estén comprobadas**.

## Estado real (25-nov-2026)

| Nivel | Imágenes reales y funcionales | Objetivo | Faltan |
|---|---|---|---|
| A2 | **20** | 20 | 0 |
| B1 | **19** | 20 | 1 |
| B2 | **18** | 20 | 2 |
| C1 | **17** | 20 | 3 |
| **Total** | **74** | 80 | **6** |

**El objetivo de 80 NO se ha alcanzado:** hay 74 imágenes reales (62 de Wikimedia Commons + 12 de Openverse). Una actividad solo se
ofrece y se cuenta si tiene imagen, procedencia, licencia, texto alternativo y descripción verificada (`isAvailable()` en
`src/lib/expression/core.ts`); no hay actividades «a medias» ni imágenes de relleno. Las 8 preguntas de opinión (sin imagen) siguen disponibles.

Escenas sin imagen adecuada y libre (no se ha usado nada dudoso en su lugar):
B1 — café d'étudiants · B2 — agriculture, marché bio · C1 — école numérique, usine robotisée, presse.
(Hay 80 escenas previstas; algunas escenas finales se sustituyeron por otras equivalentes —p. ej. «rame de métro» por «métro bondé»— porque
la imagen disponible era distinta de la prevista.)

**Descartadas por procedencia no verificable (tercera pasada):** 5 fotografías de la cuenta de Flickr «EU-Ukraine cooperation»
(aspecto de stock; no consta que quien las sube sea la autora, así que su licencia CC BY-SA no es fiable), varias ilustraciones generadas por
IA para «école numérique», una candidata con texto/crédito incrustado y los dibujos o grabados que no eran fotografías.

## Procedencia y licencias

- **Wikimedia Commons** (API oficial) y **Openverse** (API pública, filtrada a CC0, dominio público, CC BY y CC BY-SA; sus fuentes son
  Flickr, Rawpixel/Library of Congress, StockSnap…). Nunca Google Imágenes ni otros buscadores.
- Solo se aceptan dominio público, CC0, CC BY y CC BY-SA (`OK_LICENSE` en `scripts/build-expression-images.py`).
- Cada imagen se **revisó visualmente** (hojas de contactos y revisión a tamaño completo) y solo entran las listadas en
  `scripts/expression-images-accepted.json` (con la escena que muestra). Las descripciones de `src/content/expression-scenes.ts` se
  redactaron mirando esa imagen.
- Autor, licencia, URL de la página de origen, fuente, fecha de obtención y **sha256** de cada fichero final están en
  `src/content/expression-images.manifest.json`. La app muestra la atribución en *Expresión libre → Créditos de las imágenes*
  (`src/app/(app)/expression/credits.tsx`), que enlaza a cada página de origen (cumple CC BY / CC BY-SA).
- Ninguna imagen se carga desde una URL externa: todas van dentro de la app (`assets/expression/*.jpg`, ≤ 1000 px, JPEG progresivo).
- **Límite de la revisión:** la hizo un modelo, no una persona experta en licencias. Un humano debería repasar los créditos antes de la beta,
  sobre todo las imágenes de Flickr: Openverse refleja la licencia que declara la cuenta que las subió, y no podemos comprobar que esa cuenta
  sea la titular de los derechos (se ha descartado lo que daba indicios de lo contrario, pero no es una garantía jurídica).

## Tests

`src/lib/expression/__tests__/images.test.ts` comprueba, para las 74: fichero existente, sha256 y tamaño coincidentes con el
manifiesto, ancho ≤ 1000 px, peso < 400 KB, licencia admitida, autor presente, fuente https de Commons u Openverse, y reparto por
nivel (20/19/18/17). `core.test.ts` comprueba que una ficha sin fichero/licencia/procedencia no cuenta.

## Cómo añadir más imágenes (reproducible)

1. `node scripts/fetch-expression-images.mjs search` y `download` (Commons) o `node scripts/fetch-openverse-images.mjs <dir>` + `accept-openverse-images.mjs` (Openverse); usan `scripts/expression-scenes.mjs` y respetan el límite de la
   API con pausas y reintentos) → deja candidatos y `chosen.json` en un directorio temporal.
2. Revisar visualmente cada candidata y añadir el `id` aprobado a `scripts/expression-images-accepted.json`.
3. `python scripts/build-expression-images.py --tmp <dir>` → genera `assets/expression/<id>.jpg`, el manifiesto,
   `expression-images.ts` (registro) y `expression-images-info.ts` (créditos). **No se editan a mano.**
4. Añadir la escena (descripción verificada mirando esa imagen, observables, vocabulario, pregunta y ejemplo) en
   `src/content/expression-scenes.ts`.
5. `node scripts/sync-expression-content.mjs` (copia para la Edge Function) y `npm test`.
