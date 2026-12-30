# Transcripción en vivo (experimental, iteración 11)

Parler y el shadowing graban el audio completo y Whisper (Groq) lo transcribe al terminar. Esa transcripción es la
única que cuenta: corrección, palabras, evidencias. La transcripción en vivo es un EXPERIMENTO opcional que solo
muestra un texto **provisional** mientras se graba.

## Estado

| | |
|---|---|
| Paquete | `expo-speech-recognition` 57.1.1 (MIT, versión alineada con el SDK 57), plugin en `app.json` con textos de permiso |
| Flag | `EXPO_PUBLIC_ENABLE_LIVE_STT=1` (apagado por defecto; ver `.env.example`) |
| Expo Go | sin cambios: el módulo nativo no existe y la función queda en `unavailable` / `off` |
| Development build | necesaria para probarlo (`expo-dev-client` + build local o EAS **cuando se pida**; no se ha hecho ninguna) |
| Medición en dispositivo | PENDIENTE (latencia, consumo, convivencia micrófono grabación + reconocedor en Android) |

## Cómo funciona

```
micrófono ─┬─▶ reconocedor del dispositivo (resultados parciales) ─▶ «≈ N palabras (provisional)» + texto en gris
           └─▶ grabación completa (expo-audio) ─▶ Whisper ─▶ «Transcription finale» ─▶ corrección y evidencias
```

- `src/lib/live-stt-core.ts` (lógica pura, con tests): flag, estado `off / unavailable / on`, unión de fragmentos,
  recuento de palabras con la misma regla que el final.
- `src/lib/live-stt.ts`: hook `useLiveTranscript(active)`. **Nunca** importa `expo-speech-recognition` (su entrada
  exige el módulo nativo y rompería Expo Go): pide el módulo con `requireOptionalNativeModule('ExpoSpeechRecognition')`,
  que en Expo Go devuelve `null`. Solo importa tipos (se borran al compilar).
- `src/components/LiveTranscript.tsx`: caja provisional durante la grabación (Parler y Shadowing) y la etiqueta
  «Transcription finale» sobre el texto de Whisper cuando el experimento está activo.
- Si el dispositivo no puede (permiso denegado, servicio no disponible, micrófono ocupado por la grabación en algunos
  Android), se muestra «no disponible en este dispositivo» y la grabación sigue igual.

## Para probarlo

1. `EXPO_PUBLIC_ENABLE_LIVE_STT=1` en `.env`.
2. Una development build (`npx expo install expo-dev-client` y `npx expo run:android`, o un perfil de desarrollo de EAS
   cuando se decida). No es automático.
3. Parler o Shadowing → grabar: aparece «≈ N palabras (provisional)»; al terminar, la transcripción final de Whisper.

## Privacidad

El reconocedor del dispositivo puede usar servicios del sistema (Google en Android, Apple en iOS). Por eso es
opcional, va detrás de un flag y nunca sustituye a Whisper. No se guarda nada del texto provisional.
