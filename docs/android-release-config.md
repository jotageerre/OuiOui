# Configuración Android de release — OuiOui

Fuente: `app.json` (+ `app.config.js`, que solo valida), `eas.json`, manifiesto final calculado con
`npx expo config --type introspect` (11/10/2026). Comprobación automática: `npm run check:release`.

| Elemento | Valor | Estado | Notas |
|---|---|---|---|
| Nombre | OuiOui | READY | `expo.name` |
| Package | `com.ouioui.app` | READY · **DEFINITIVO al subir el primer AAB** | Ya lo usan las 3 builds preview de EAS. No se ha cambiado. Una vez en Play no se puede cambiar nunca: confírmalo antes de subir |
| versionName | `1.0.0-beta.1` | READY | `expo.version`. Siguientes: `1.0.0-beta.2`, … y `1.0.0` para producción |
| versionCode | remoto en EAS (`appVersionSource: remote`) + `autoIncrement` en `production` | READY | Cada build `production` sube +1 automáticamente. Las builds preview anteriores tenían 1; la primera production tendrá ≥ 2. Nunca se reutiliza |
| Scheme | `ouiouiapp` | READY | `ouiouiapp://reset-password` está en Redirect URLs de Supabase (comprobado por el E2E de recuperación) |
| Icono | `assets/images/icon.png` 1024×1024 | READY | |
| Icono adaptativo | foreground 1024×1024 con transparencia + fondo `#032965` + **monocromo** (Android 13+, añadido ahora) | READY | El dibujo sobresale de la zona segura a propósito (el círculo recorta alas y bufanda, no ojos, pico ni boina); revisado con máscara circular. No se ha rediseñado |
| Splash | `splash-icon.png` 1024×1024, fondo `#032965`, ancho 220 | READY | |
| Icono de Play (ficha) | `store-assets/play-icon-512.png` 512×512 RGBA | READY | Generado redimensionando `icon.png` (sin rediseño) |
| Feature graphic 1024×500 | — | MANUAL | Lo pide la ficha de Play; no se ha generado (es diseño) |
| Orientación | vertical | READY | |
| Copia de seguridad Android | `allowBackup: false` | READY (cambiado) | Antes `true`: la sesión de Supabase (AsyncStorage) habría ido a la copia de Google |

## Permisos (manifiesto final)

| Permiso | Por qué | Origen |
|---|---|---|
| `INTERNET` | Supabase y funciones | Expo |
| `RECORD_AUDIO` | Parler, Shadowing, DELF oral, Conversation por voz. Se pide justo al grabar, con aviso previo | expo-audio |
| `MODIFY_AUDIO_SETTINGS` | Modo de audio para grabar/reproducir (permiso normal, sin diálogo) | expo-audio |
| `VIBRATE` | Vibración de feedback (permiso normal) | expo-haptics |

**Quitados en esta iteración** (`blockedPermissions` → `tools:node="remove"` en el manifiesto):
`READ/WRITE_EXTERNAL_STORAGE` (los añadía expo-file-system; la exportación usa la caché propia y el menú de compartir),
`SYSTEM_ALERT_WINDOW` (plantilla), `FOREGROUND_SERVICE` y `FOREGROUND_SERVICE_MEDIA_PLAYBACK` + el servicio
`AudioControlsService` (expo-audio con `enableBackgroundPlayback: false`: OuiOui no reproduce en segundo plano, y ese
servicio obliga a una declaración con vídeo en Play Console). Sin ubicación, contactos, cámara ni almacenamiento.

## Perfiles de build (`eas.json`)

| Perfil | Salida | Entorno EAS | Uso |
|---|---|---|---|
| `development` | APK con dev client | development | Requiere instalar antes `expo-dev-client` (no instalado; no hace falta para la beta) |
| `preview` | APK, distribución interna | preview | Probar en tu móvil: recuperación real, micrófono, deep links |
| `production` | **AAB** (app-bundle), versionCode +1 | production | La que se sube a Play (Internal testing) |

Variables de EAS: `preview` y `production` tienen `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`
(production creadas en esta iteración con los mismos valores públicos que preview; comprobado por hash, sin mostrarlos).
`app.config.js` **para la build** si faltan, si la URL no es la https de Supabase o (production) si falta `supportEmail`.
Firma: EAS ya guarda una keystore para `com.ouioui.app` (la usaron las builds preview). Con *Play App Signing*, esa
keystore será la **clave de subida**.

## Comandos (FUTUROS — no se han ejecutado)

```bash
npm run check:release -- --eas          # debe terminar sin BLOQUEOS
npx eas build --platform android --profile preview      # APK para probar en tu móvil
npx eas build --platform android --profile production   # AAB para Play (Internal testing)
npx eas submit --platform android --profile production  # opcional: requiere la clave JSON de una cuenta de servicio de Google Play
```
