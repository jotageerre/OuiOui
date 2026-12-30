# Audios propios en francés — licencias verificadas y prototipo local (2026-11-01)

Estado: **investigación + prototipo local. No se ha subido ningún audio, voz ni modelo a producción ni al repositorio.** La app sigue usando la voz del dispositivo.
Este documento no es asesoramiento legal: antes de distribuir audios comerciales, un profesional debe confirmar los puntos marcados «a revisar».

## Motor
- `piper-tts` 1.8.0 (instalado solo en la carpeta temporal de trabajo): licencia **GPL-3.0-or-later** (repositorio `OHF-Voice/piper1-gpl`). El repositorio anterior `rhasspy/piper` (MIT) está **archivado** desde el 6-oct-2025 y remite al nuevo.
- Se usa solo como **herramienta local de generación**. No se incorpora a la app ni se redistribuye. La GPL se aplica al programa; la salida (los WAV/MP3) normalmente no es obra derivada del programa, pero **a revisar** si se quisiera distribuir el motor o un modelo con él.

## Voces francesas del repositorio `rhasspy/piper-voices` (fichas MODEL_CARD leídas)
| Voz | Datos de entrenamiento y licencia | Entrenamiento | Uso comercial de los audios |
|---|---|---|---|
| **`fr_FR-mls-medium`** (125 hablantes) | OpenSLR 94 (Multilingual LibriSpeech), **CC BY 4.0** | **desde cero** | **Candidata viable**: CC BY 4.0 permite uso comercial con atribución |
| `fr_FR-siwis-medium` | SIWIS (Univ. de Edimburgo), CC BY 4.0 | *fine-tuning* de la voz inglesa «lessac» | **Descartada**: la base «lessac» (Blizzard 2013) tiene licencia **solo para investigación y excluye el uso comercial**, incluido el desarrollo de síntesis de voz |
| `fr_FR-upmc-medium` | UPMC Pierre, CC BY-SA 4.0 | *fine-tuning* de «lessac» | **Descartada** (misma base) y con SA |
| `fr_FR-gilles-low` | Kaggle French Single Speaker, CC0 | *fine-tuning* de la voz inglesa «Ryan» (low) | A revisar: la licencia de la voz base «Ryan» no se ha verificado; calidad «low» |
| `fr_FR-mls_1840-low` | OpenSLR 94, CC BY 4.0 | *fine-tuning* de «Ryan» (low) | A revisar (base no verificada); calidad «low» |
| `fr_FR-tom-medium` | repositorio de terceros, **AGPLv3** | no indica | **Descartada** (AGPL) |
El README de `piper-voices` solo declara «License: mit» para el repositorio; **la licencia efectiva de cada voz es la de su ficha y sus datos**.

## Decisión
- Solo `fr_FR-mls-medium` pasa el filtro legal de este estudio (datos CC BY 4.0, entrenada desde cero, 125 voces para diálogos con varias voces).
- **Atribución obligatoria** (CC BY 4.0): «Voces sintetizadas con un modelo Piper entrenado con Multilingual LibriSpeech (OpenSLR 94), CC BY 4.0» en «Acerca de» y en la política/créditos.
- A revisar con un profesional: (1) voces derivadas de voluntarios de LibriVox (derechos de la personalidad de la voz), (2) conformidad de la salida con la GPL del motor, (3) condiciones de redistribución del modelo si se alojara en la app.

## Prototipo local (verificación técnica)
Generado en la carpeta temporal de trabajo, no en el repositorio: entrevista de 4 intervenciones con dos hablantes (ids 3 y 41), texto original de OuiOui.
- Resultado: **32,58 s** de audio en total (22.050 Hz, mono, 16 bits, ≈ 2,8 MB), 4 clips de 5,3 a 9,5 s, ritmo entre 12 y 22 caracteres/s según el hablante (el 3.º, 21,7, sale rápido).
- Comprobaciones automáticas: sin silencios anómalos (relación de silencio 14–29 %), nivel RMS ≈ 5.200–6.100, pico = 32767 en todos los clips (**posible saturación: normalizar a −1 dBFS al producir los archivos definitivos**).
- **Pronunciación y calidad percibida: NO verificadas.** No puedo escuchar los audios ni usar reconocimiento de voz de pago. Hace falta que una persona los escuche (y mejor un hablante nativo) antes de marcar ningún ejercicio como «con audio real».
- Pipeline previsto para producción (sin ejecutar): generar WAV → normalizar → MP3/AAC → subir al bucket `audio` con metadato `voice=fr_FR-mls-medium, license=CC BY 4.0` → enlazar `audio_url` en el ejercicio solo cuando el archivo se haya reproducido en un Android real.

## Actualización 2026-11-01 (sesión de los lotes 23–26): qué se pudo y qué no se pudo verificar
- **Motor:** verificado en el paquete real de PyPI: `piper-tts` 1.8.0, `License: GPL-3.0-or-later` (repositorio `OHF-voice/piper1-gpl`). El wheel **no incluye ninguna voz francesa** (solo modelos hebreo y tashkeel). El repositorio anterior `rhasspy/piper` (licencia MIT, archivado) sigue accesible.
- **Voces:** los modelos y sus fichas (`MODEL_CARD`) están en `huggingface.co/rhasspy/piper-voices`, **bloqueado por la política de red de esta sesión** (el listado `VOICES.md` de GitHub solo enlaza a Hugging Face). Por tanto **no se ha podido descargar ninguna voz ni generar ningún audio**, y no se ha vuelto a leer ninguna ficha en esta sesión. Las conclusiones de licencias de arriba (solo `fr_FR-mls-medium`, CC BY 4.0, entrenada desde cero) proceden de la lectura de fichas hecha antes y **siguen pendientes de re-verificación** cuando el host esté permitido.
- **Prototipo de comprensión oral con audio real:** NO creado. No hay transcripción + audio + preguntas con archivo reproducible. Tampoco se han verificado pronunciación ni calidad (requieren escuchar el audio).
- **Impedimento concreto:** permitir `huggingface.co` (y su CDN de descargas) en *Network access → Allowed domains* del entorno. Con eso: (1) releer la ficha de `fr_FR-mls-medium` y de cualquier otra voz, (2) generar un clip de prueba local con `piper-tts`, (3) comprobarlo con una persona nativa, (4) solo entonces valorar subirlo, con la atribución CC BY 4.0 y revisión legal de la redistribución.
- **Mientras tanto:** las unidades de comprensión oral siguen con la **voz del dispositivo**; ningún simulacro DELF/DALF puede marcarse como completo en comprensión oral.
