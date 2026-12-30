# Autenticación

Supabase Auth con email y contraseña. La app usa solo la clave pública (`EXPO_PUBLIC_SUPABASE_ANON_KEY`); la sesión
se guarda con AsyncStorage (supabase-js). Nunca se guardan contraseñas ni tokens en tablas propias ni en logs.

## Registro y login

- `src/app/(auth)`: formularios; `src/lib/auth-errors.ts` traduce los errores de Supabase a mensajes claros (ES/EN).
- Al registrarse, un trigger crea el `profiles` del usuario (nombre, idioma de interfaz).
- `src/context/AuthContext.tsx` expone la sesión; `GameContext` carga el perfil y el progreso al iniciar sesión.

## Recuperación de contraseña

1. «¿Olvidaste la contraseña?» → `resetPasswordForEmail(email, { redirectTo })`. `redirectTo` lo calcula
   `src/lib/recovery-redirect.ts`: `Linking.createURL('/reset-password')` (en Expo Go `exp://IP:8081/--/reset-password`,
   en la app instalada `ouiouiapp://reset-password`).
2. Supabase envía el email (plantilla opcional `supabase/templates/recovery.html`).
3. El enlace abre la app: `src/app/+native-intent.tsx` lleva cualquier enlace de recuperación a `/reset-password`,
   también si Supabase lo devuelve sin ruta (`ouiouiapp://#…&type=recovery`); la URL se guarda solo en memoria
   (`src/lib/recovery-inbox.ts`).
4. `src/lib/recovery-session.ts` abre la sesión de recuperación (`setSession` / `exchangeCodeForSession` /
   `verifyOtp`), `src/app/reset-password.tsx` pide la nueva contraseña (`updateUser`) y se cierran todas las sesiones.
   Solo se guarda una marca `ouioui:recovery_pending` (sin token) para cerrar una recuperación abandonada.

### Configuración en Supabase (Dashboard, manual)

Authentication → URL Configuration:
- **Site URL**: `ouiouiapp://`
- **Redirect URLs**: `ouiouiapp://reset-password` (app instalada / development build) y, solo para probar con Expo Go,
  la URL exacta que use Metro, p. ej. `exp://192.168.0.10:8081/--/reset-password`. **No** usar `exp://**`.

Si la IP de Metro cambia (otra red Wi-Fi), hay que añadir la nueva URL exacta: si no está en la lista, Supabase ignora
`redirectTo` y usa la Site URL. Expo elige la IP de la interfaz con puerta de enlace (normalmente la Wi-Fi).

## Expo Go frente a app instalada

| | Expo Go | App instalada / development build |
|---|---|---|
| Esquema | `exp://IP:8081/--/…` | `ouiouiapp://…` |
| Redirect URL | la exacta de Metro (cambia con la IP) | `ouiouiapp://reset-password` |
| Grabación, TTS | sí (expo-audio, expo-speech) | sí |

## Prueba manual de recuperación

Forgot Password → email nuevo → abrir el enlace en el móvil con Expo Go → «Crear nueva contraseña» → cambiarla →
iniciar sesión con la nueva → comprobar que la antigua falla. No reutilizar enlaces antiguos (caducan y son de un solo uso).
La parte automatizable está en el E2E de recuperación (ver `docs/testing.md`); abrir el enlace en el móvil es manual.

## Recuperación de contraseña: diagnóstico y estrategia de prueba (iteración 11)

Sonda sin enviar emails (`generateLink` de tipo `recovery` con un usuario temporal, solo se miran los nombres de los
parámetros de la redirección, nunca los tokens), 2026-10-09:

| redirectTo | Supabase redirige a |
|---|---|
| `ouiouiapp://reset-password` | ✓ el mismo (entrada exacta de la lista) |
| `ouiouiapp://otra-ruta` | ✗ `ouiouiapp://` (Site URL): la entrada no tiene comodín |
| `exp://192.168.0.10:8081/--/reset-password` (y con `/` final, sin ruta, codificada o con la IP 192.168.56.1) | ✗ `ouiouiapp://` |
| `exp://127.0.0.1:<cualquier puerto>/<cualquier ruta>` | ✓ el mismo: excepción de Supabase Auth para direcciones de loopback (no es una entrada de la lista; `localhost` no pasa) |

Conclusión: el código manda la URL correcta; la URL de Expo Go con la IP de la red no está en Redirect URLs (o está
mal escrita / en otro proyecto). La configuración no se cambia desde código.

Formas de probar la recuperación de punta a punta sin tocar la configuración:
1. **Development build o APK**: redirectTo = `ouiouiapp://reset-password` (honrado).
2. **Expo Go por USB**: `adb reverse tcp:8081 tcp:8081` y `npx expo start --localhost`. Expo Go abre
   `exp://127.0.0.1:8081` y la app pide `exp://127.0.0.1:8081/--/reset-password`, que Supabase sí honra (loopback).
3. **Expo Go por Wi-Fi**: añadir en el Dashboard (Auth → URL Configuration → Redirect URLs) exactamente
   `exp://192.168.0.10:8081/--/reset-password` (o `exp://192.168.0.10:8081/**`). Si la IP de Metro cambia, hay que
   cambiarla también allí.
