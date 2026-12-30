# Auditoría de accesibilidad — OuiOui (app móvil Expo)

Fecha: 10/10/2026 · Alcance: todas las pantallas de `src/app` y los componentes de `src/components`.
Método: revisión del código, comprobación estática automática (`npm run check:a11y`, también dentro de `npm test`) y
tests de interfaz (Jest + Testing Library, `npm run test:ui`). **No** se ha probado con TalkBack/VoiceOver en un
dispositivo real: eso queda como acción manual (ver al final).

## Resumen

| Área | Estado | Evidencia |
|---|---|---|
| Botones solo con icono con etiqueta | COMPLETE | `scripts/check-a11y.mjs` recorre todo `src/`: 0 pulsables sin texto ni `accessibilityLabel`. Test `scripts/__tests__/check-a11y.test.mjs` (falla si aparece uno nuevo) y test UI 20 (`src/__ui__/screens.test.tsx`). |
| Campos de formulario con etiqueta | COMPLETE | `Field`/`PasswordField` (ui.tsx) llevan `label` visible + `accessibilityLabel`; el resto de `TextInput` tienen `accessibilityLabel` (0 hallazgos del check). Test UI 3 busca los campos por su etiqueta. |
| Errores de formulario anunciados | COMPLETE | `Field` muestra el error debajo del campo; `Banner` de error usa `accessibilityRole="alert"`; el mensaje del objetivo semanal usa `accessibilityLiveRegion="polite"`. |
| Imágenes | COMPLETE | Las 4 imágenes (logo) son decorativas junto al nombre de la app: marcadas `accessible={false}` + `importantForAccessibility="no"`. |
| Títulos (headers) | COMPLETE | 26 títulos con `accessibilityRole="header"` (pantallas propias, legales, 404, fallback de error). |
| Contraste | COMPLETE (por diseño) | Tokens de `src/constants/theme.ts` calculados para WCAG AA ≥ 4,5:1 (comentados uno a uno). No hay medición automática en pantalla. |
| Tamaño de los objetivos táctiles | PARTIAL | Botones ≥ 50–52 px (`Button`), filas de menú `TOUCH_MIN`, 24 `hitSlop` en iconos pequeños. Algunos indicadores de 30–36 px están dentro de filas más grandes (pulsables enteras). No medido en dispositivo. |
| Texto escalable (tamaño de fuente del sistema) | PARTIAL | Ningún `allowFontScaling={false}`: el texto crece con el sistema. Sin probar con fuente al 200 %: algunas tarjetas con `numberOfLines` pueden recortar. |
| Reducir movimiento | COMPLETE (implementado ahora) | `src/lib/motion.ts` (`useReduceMotion`): los dos pulsos en bucle (botón de grabar y nodo recomendado del camino) se quedan fijos si el sistema pide reducir movimiento. Las animaciones cortas de feedback no se repiten. |
| Estados (seleccionado/desactivado) | PARTIAL | 16 usos de `accessibilityState`; los `Chip` y botones desactivados lo anuncian. No revisado pantalla por pantalla en lector de pantalla. |
| Cambios dinámicos | PARTIAL | 10 `accessibilityLiveRegion` + 6 `alert` (errores, micrófono denegado, fallback). No todos los resultados de ejercicios se anuncian solos. |
| Idioma del contenido francés | NOT APPLICABLE en RN | React Native no permite marcar el idioma de un fragmento para el lector; el audio francés se ofrece con `SpeakButton`/TTS. |

## Cambios hechos en esta iteración (los de mayor impacto)

1. **Reducir movimiento** en los pulsos infinitos (`speaking/[id].tsx` RecordButton y `components/path/PathRows.tsx`).
2. **Etiqueta** del chevron «Ver todos mis errores» en Progreso (`a11y.seeAllMistakes`), el único botón-icono sin texto que quedaba.
3. **Logo decorativo** oculto al lector en Inicio, Acerca de, pantallas de acceso y selector de idioma (antes el lector podía leer «imagen»).
4. **Micrófono denegado** con bloque `alert` legible (título, explicación, botón «Abrir ajustes» con texto y alternativa).
5. **Errores de carga** con texto según el tipo (sin conexión / servidor / tiempo) en lugar de un estado vacío falso (carnet, favoritos, shadowing, historial de Écrire): un usuario de lector de pantalla ya no oye «no tienes nada» cuando en realidad ha fallado la carga.
6. **Comprobación automática** permanente (`npm run check:a11y`, incluida en `npm test`).

## Pendiente (manual, no se puede verificar desde el código)

- Recorrido completo con **TalkBack** (Android) y **VoiceOver** (iOS): orden de foco, lectura de ejercicios (opciones, emparejar, ordenar palabras) y del camino.
- **Fuente del sistema al máximo** y **pantalla de tablet**: buscar recortes y solapes.
- Medir el contraste real en pantallas con imágenes o colores de nivel (A2/B1/B2) sobre fondos claros.
- Ejercicios de emparejar y ordenar con lector de pantalla: confirmar que se pueden completar sin ver.
