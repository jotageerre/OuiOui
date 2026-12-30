# Build de desarrollo local en Android y pruebas con ADB

**Estado (25-nov-2026):** el SDK **ya está instalado** en `C:\Android\sdk` y se ha compilado un APK de desarrollo
(`assembleDebug`, 37 min). Falta instalarlo en un móvil: no hay dispositivo conectado y el emulador no cabe en el disco de este equipo
(pide 7,3 GB libres). Resultados completos en `docs/beta-readiness-report.md`.

Notas aprendidas al compilar en Windows:
- Si hay interceptación TLS (antivirus/proxy), Java no confía en el certificado: `set JAVA_TOOL_OPTIONS=-Djavax.net.ssl.trustStoreType=WINDOWS-ROOT`
  antes de `sdkmanager` y `gradlew`.
- Las licencias hay que aceptarlas antes de instalar paquetes (`yes | sdkmanager --licenses`); sin eso `sdkmanager` falla en silencio.
- Versiones que pide RN 0.86 / Expo 57: platform 36, build-tools 36.0.0, NDK 27.1.12297006, CMake 3.22.1 (Gradle instala además build-tools 35).
- Comandos usados: `npx expo prebuild --platform android --no-install`, luego `android\gradlew.bat assembleDebug --no-daemon -PreactNativeArchitectures=arm64-v8a,x86_64`
  con `ANDROID_HOME=C:\Android\sdk` y `android\local.properties` (`sdk.dir=C\:/Android/sdk`).
- Instalar: `adb install -r androidppuild\outputspk\debugpp-debug.apk`, y `npx expo start --dev-client` + `adb reverse tcp:8081 tcp:8081`.

## 1. Requisitos (una vez)

- Android Studio (incluye SDK y `adb`) o las *command-line tools*; SDK Platform y Build-Tools que pida Expo SDK 57.
- JDK 17 (el de Android Studio sirve). Variables: `ANDROID_HOME`, `JAVA_HOME`; `platform-tools` en el `PATH`.
- Un móvil con **Depuración USB** activada, o un emulador (AVD) con Google Play Services.
- `npm install` en la raíz del repo. `.env` con **solo** las variables públicas `EXPO_PUBLIC_*` de un proyecto de pruebas
  (nunca claves de servicio ni secretos; el repo no los contiene).

## 2. Comprobaciones previas (no necesitan el SDK)

```bash
npx tsc --noEmit
npx expo lint
npm run typecheck:functions
npm run audit:i18n && npm run check:a11y && npm run check:content
npm test                         # node --test + jest + check:content
npx expo-doctor
npx expo export --platform android --output-dir /tmp/ouioui-export   # compila el bundle JS de Android
```

## 3. Build de desarrollo local (sin EAS, sin cuota)

`ios/` y `android/` no existen en el repo (Continuous Native Generation): se generan al compilar y **no se editan a mano**.

```bash
npx expo run:android            # genera android/, compila el APK de desarrollo e instala en el dispositivo/emulador
npx expo start --dev-client     # servidor de Metro para el cliente de desarrollo
```

Si falla el *prebuild*, `npx expo prebuild --clean --platform android` muestra qué *config plugin* da el error.
(Alternativa en la nube, **de pago/cuota y no autorizada en esta tarea:** `eas build --profile development --platform android`.)

## 4. Pruebas con ADB

```bash
adb devices                                           # el dispositivo debe aparecer como "device"
adb shell getprop ro.product.model && adb shell getprop ro.build.version.release
adb logcat -c && adb logcat *:E ReactNativeJS:V | tee logcat.txt        # errores mientras pruebas
adb shell am start -a android.intent.action.VIEW -d "ouiouiapp://" com.ouioui.app   # abre la app por esquema
adb shell dumpsys meminfo com.ouioui.app | head -30   # memoria (comprobar que las imágenes no la disparan)
adb shell dumpsys gfxinfo com.ouioui.app reset && adb shell dumpsys gfxinfo com.ouioui.app   # fluidez del scroll
adb shell cmd notification list | head                # recordatorios programados
adb shell screencap -p /sdcard/s.png && adb pull /sdcard/s.png        # capturas para el informe
```

## 5. Qué probar en el móvil (lo que solo se ve en el dispositivo)

1. **Décris l'image:** las 62 imágenes cargan (A2 18, B1 15, B2 15, C1 14), no hay parpadeo ni consumo de memoria excesivo;
   *Créditos de las imágenes* abre las páginas de Commons.
2. **Escuchas:** hay voz francesa instalada (Ajustes → Idioma → Salida de texto a voz); «Escuchar» y «Más despacio» suenan;
   si no hay voz francesa, el aviso del texto es comprensible.
3. **Dictado (STT)** y permiso de micrófono en *Expresión libre* (permitir, denegar, denegar con «no volver a preguntar»).
4. **Recordatorios:** programar, comprobar con `adb shell cmd notification list`, cumplir el objetivo del día y confirmar que
   el recordatorio de hoy se cancela; privacidad en pantalla bloqueada (el texto de la notificación no revela datos personales).
5. **Cartes express:** sesión completa, repasos pendientes, cierre de la app a mitad y reanudación.
6. Latencia real de `evaluate-expression` (solo contra el **proyecto de pruebas**, ver `docs/pre-beta.md`).
7. Rotación, modo oscuro, fuente grande, TalkBack sobre Cartes, Ressources y À la une.

Anota modelo, versión de Android, resultado (PASS/FAIL) y capturas en `docs/device-test-matrix.md`.

## 6 · Lo que se validó sin dispositivo

- `npx expo prebuild --platform android --no-install` termina sin errores: los *config plugins* (expo-router, splash, audio,
  speech-recognition, sharing, notifications) son válidos. `android/` está en `.gitignore` y se borró después.
- El `AndroidManifest.xml` generado declara: INTERNET, RECORD_AUDIO, VIBRATE, MODIFY_AUDIO_SETTINGS, FOREGROUND_SERVICE(+MEDIA_PLAYBACK),
  READ/WRITE_EXTERNAL_STORAGE y SYSTEM_ALERT_WINDOW; esquemas `ouiouiapp` y `exp+ouiouiapp`.
- `POST_NOTIFICATIONS`: **ya figura** en el manifiesto de prebuild (declarado en `app.json`) y en el APK (`aapt2 dump permissions`). A comprobar en un móvil Android 13+ que se muestra el diálogo; antes se comprobaba con:
  `adb shell dumpsys package com.ouioui.app | grep -i POST_NOTIFICATIONS`. Si no aparece, los recordatorios no se podrían
  mostrar en Android 13+ y habría que añadir el permiso en `app.json` (`android.permissions`). Conviene también revisar si
  `SYSTEM_ALERT_WINDOW` y `READ/WRITE_EXTERNAL_STORAGE` son necesarios (los añade el modo de desarrollo / dependencias); para
  la beta interesa el manifiesto de la build `preview`, no el de desarrollo.
