# Anuncios recompensados (fase 3) — diseño, seguridad, privacidad y puesta en marcha

Estado (31-oct-2026): v17 y v18 aplicadas, `ads-prepare` / `ads-ssv` desplegadas y SSV validado de extremo a extremo con la unidad propia en un dispositivo de prueba
(callback `granted`, +1 crédito exacto, gastado en una evaluación). **Producción: `rewarded_ads_enabled = false`, `rewarded_ad_units = {}`; ningún anuncio comercial activo.**
Pendiente para activar: `docs/legal-publication-checklist.md`.

## Reglas

| Regla | Valor (configurable en `ai_settings`) |
|---|---|
| Usos gratuitos diarios | 5 (`daily_free_credits`), siempre, vean o no anuncios |
| Recompensa | 1 anuncio verificado = **exactamente 1** uso extra |
| Anuncios por usuario y día | 3 (`rewarded_ads_daily_cap`), contados por día de `credit_reset_tz` (Europe/Madrid) |
| Saldo máximo de usos extra | 5 (`extra_credit_max`) |
| Caducidad de los usos extra | 7 días (`extra_credit_ttl_days`); la app muestra «caducan el DD/MM» |
| Orden de gasto | gratuitos del día → extra (el que caduca antes primero); un fallo técnico devuelve el extra a su origen |
| Sesión de anuncio | válida 15 min para empezar (`ad_session_ttl_min`); tras caducar sigue **reservada** 10 min más (`ad_late_grace_min`); límite absoluto de un callback: 120 min (`ad_redeem_window_min`) |
| Quién ve anuncios | **solo personas adultas (18+)** con edad comprobada por el servidor; menores y edad desconocida: nunca |

**Nadie pierde una recompensa sin saberlo**: el tope diario y el saldo máximo se comprueban en `ads-prepare` *antes* de enseñar el anuncio. Cada sesión
vigente o recién caducada cuenta como ocupada, solo hay una sesión vigente por usuario y todo ocurre bajo el mismo candado por usuario: cuando se enseña un
anuncio su recompensa ya está **reservada** y `_ai_ad_redeem` la concede sin volver a discutir los topes (aunque el tope baje después). Tampoco se ofrece un anuncio
si la IA no puede atender (circuito apagado o presupuesto del día/mes agotado: el crédito no serviría). Probado en `rewarded_ads` (R9, R10). Si no se puede ganar un uso, el anuncio ni se ofrece y la app explica por qué
(«Has visto los 3 anuncios de hoy», «Ya tienes el máximo de 5 usos extra»). La caducidad se muestra junto al saldo.
Los límites de gasto, tokens, peticiones, función y usuario del Gateway **no cambian**: con un presupuesto de IA agotado una
petición se rechaza (`global_limit`) y no gasta el extra.

## Flujo y seguridad (el cliente nunca concede nada)

1. **`ads-prepare`** (Edge Function con sesión): el servidor comprueba interruptor, tope, saldo y ad unit y emite una **sesión** con un nonce
   (uuid) y un seudónimo aleatorio (`user_ref`). Ni el email ni el id real del usuario viajan a Google. Doble toque = misma sesión.
2. La app pide consentimiento (UMP), inicializa el SDK y carga el anuncio con `serverSideVerificationOptions { userId: user_ref, customData: nonce }`.
3. Google llama a **`ads-ssv`** (pública, `--no-verify-jwt`) con la firma **ECDSA P-256/SHA-256**. La función valida la firma con las claves
   públicas oficiales (`https://www.gstatic.com/admob/reward/verifier-keys.json`, con caché y descarga limitada) *antes* de crear el cliente
   privilegiado. Solo GET. Con firma válida llama a una única operación, `_ai_ad_redeem`.
4. **`_ai_ad_redeem`** (solo `service_role`, atómica): comprueba sesión, seudónimo, ad unit, recompensa ≥ 1, ventana de 24 h, tope diario y saldo máximo,
   y concede 1 crédito con `_ai_grant_credit` (idempotente por `transaction_id`, `unique(source, ref)`). Candado por usuario → sin carreras.
5. La app **no confía en el «recompensa ganada» del SDK**: muestra «Verificando tu recompensa…» y relee `get_my_ai_credits()` (1, 2, 3, 5, 8, 12, 20 s);
   si el servidor tarda, «pendiente de verificación» (el crédito aparece solo cuando llegue el callback; no hay que repetir el anuncio).

Rechazos cubiertos por tests: firma falsa/manipulada, `key_id` desconocido, query mal formado, usuario incorrecto, ad unit incorrecta, sesión
inexistente, segunda transacción sobre una sesión ya cobrada, transacción reutilizada en otra sesión, recompensa 0, callback fuera de plazo,
tope diario, saldo máximo, callbacks desordenados/tardíos/repetidos. RLS activada en `ai_ad_sessions` / `ai_ad_callbacks` (sin permisos para la app).

## Interfaz

`AiCreditsIndicator` (Écrire, Parler, Conversation, Carnet, Vocabulario…): «Usos gratuitos de IA hoy: 3/5 · +2 usos extra (caducan el 06/11)».
Al agotarse todo: «Has utilizado tus 5 usos gratuitos de hoy» + renovación + **oferta opcional** «Ver anuncio para conseguir +1 uso de IA»
(anuncios restantes, regla, «es opcional…»). Estados: preparando · cargando · verificando · pendiente · confirmado · sin anuncios · sin consentimiento ·
tope · «no disponible en esta versión». Nunca bloquea Ruta, repasos ni ejercicios. En **Expo Go y web** el módulo nativo no existe: se carga de forma
perezosa y solo se muestra el aviso (el resto de la app no cambia). Ayuda y contacto → «Opciones de privacidad de anuncios» (solo si la región lo exige).

## Privacidad y publicidad (lo que hay que decidir/hacer antes de activar)

- **UMP (Google)**: el consentimiento se recoge *antes* de inicializar el SDK (`gatherConsent` → `canRequestAds`); sin él no se pide ningún anuncio.
  `delayAppMeasurementInit: true` retrasa la medición hasta entonces. Anuncios no personalizados por defecto (`extra.ads.nonPersonalizedOnly`).
- **Menores — decisión adoptada: anuncios SOLO para personas adultas (18+)**. Se aplica en el SERVIDOR (`_ai_ad_prepare`), no solo en la interfaz: menor o edad
  desconocida → no se emite sesión → ni consentimiento ni SDK ni anuncios. Los 5 usos gratuitos y todo el aprendizaje son iguales para todos. La edad **no se deduce de UMP**.
  Comprobación de edad **neutral** (`ads-age`): sin valor por defecto, pide el año de nacimiento, el servidor guarda SOLO la banda (`adult`/`not_adult`) y cuándo se comprobó
  (nunca el año ni la fecha); «adulto» = nació hasta 19 años antes del año actual (quien cumple 18 este año cuenta como no adulto: prudencia); una respuesta de menor se
  conserva 365 días y no se puede reintentar para cambiarla; la app no guarda el año. Al adulto, el SDK se configura con `ageRestrictedTreatment: UNSPECIFIED`
  (los flags `tagForChildDirectedTreatment`/`tagForUnderAgeOfConsent` están deprecados en favor de este ajuste y ya no se usan; Google aplica el tratamiento más conservador si
  coexisten). `TEEN` y `CHILD` no se usan porque esas personas no llegan a pedir anuncios.
  **Política de Google Play (Familias, apps de público mixto)**: exige una *neutral age screen* y que los menores solo vean anuncios no personalizados de SDKs autocertificados.
  OuiOui evita el problema de raíz al no mostrar anuncios a menores ni a edad desconocida, pero eso no cambia la **declaración de público objetivo**: **no declares «solo 18+»**
  si el público real incluye menores; decláralo con exactitud (Play puede revisarlo) y, si incluye menores de 13, asesórate sobre Families antes de publicar. **Pendiente de tu decisión**.
- **Hoy los textos dicen «sin publicidad»** (política de privacidad en app y `legal-site/`, pantalla Privacidad, `docs/play-store-listing.md`,
  `docs/google-play-data-safety.md`). Antes de activar hay que actualizarlos. Para que no se olvide, `app.config.js` **rechaza** una build `production` con
  IDs reales de AdMob mientras `src/i18n/content/legal.ts` y los `profile.ts` sigan afirmando «sin publicidad» (probado).
- **Qué cambia en la política de privacidad**: terceros (Google AdMob / User Messaging Platform), datos que Google puede tratar (identificador de publicidad,
  IP, información del dispositivo, interacciones con anuncios), finalidad (anuncios opcionales para conseguir usos extra), base legal (consentimiento donde aplique),
  cómo cambiar/retirar el consentimiento (Ayuda → Opciones de privacidad de anuncios), que el anuncio es opcional, y el seudónimo enviado como `user_id` (no es el email ni el id de cuenta).
- **Play Console**: Contenido de la app → Anuncios = **«Sí, contiene anuncios»**; Seguridad de los datos → *Device or other IDs* (advertising ID) y *App activity /
  App info and performance* compartidos con Google para *Advertising*; declaración del **ID de publicidad** (permiso `com.google.android.gms.permission.AD_ID`, que añade la librería);
  ficha: quitar «No ads».
- **iOS** (si algún día se publica): `userTrackingUsageDescription` ya está en el plugin; hace falta el aviso ATT y la ficha «Privacy nutrition label».

## Acciones manuales en AdMob / Google

1. Cuenta de AdMob (no se ha creado nada). Añadir la app **Android** (`com.ouioui.app`) y, si procede, iOS → copiar los **App IDs** (`ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY`).
2. Crear un bloque de anuncios **Recompensado** por plataforma → **Ad unit IDs** (`ca-app-pub-…/…`). Recompensa: elemento `uso_ia`, cantidad `1`.
3. En el bloque: **Verificación del lado del servidor → Activar** → URL `https://YOUR-PROJECT-REF.supabase.co/functions/v1/ads-ssv`.
4. Mensajes de consentimiento: AdMob → Privacidad y mensajes → crear el formulario **GDPR** (EEE/Reino Unido/Suiza) y las **opciones de privacidad**; publicar.
5. Revisar la política de AdMob/Play sobre apps educativas y público infantil; completar `app-ads.txt` si tienes web.
6. Pagos/impuestos de AdMob (no afectan al código).

## Puesta en marcha segura (requiere tu autorización en cada paso)

1. **Migración v17**: `npm run db:check-migration -- supabase/migrations/20261031100000_v17_rewarded_ads.sql --apply --suite readiness --suite personal_v2`
   (dry-run ya verde con `learning_path`, `ai_gateway`, `ai_credits`, `rewarded_ads`, `readiness`, `personal_v2`). Es aditiva; con `rewarded_ads_enabled=false` nada cambia
   (la app antigua y el saldo siguen igual: `get_my_ai_credits` solo añade campos). La v17 también crea `user_ad_eligibility` y `set_my_age_band`.
2. **Edge Functions**: `supabase functions deploy ads-prepare --project-ref YOUR-PROJECT-REF --use-api` y
   `supabase functions deploy ads-ssv --project-ref YOUR-PROJECT-REF --use-api --no-verify-jwt` (la pública es solo `ads-ssv`).
3. **Pruebas con anuncios de PRUEBA**: development build (abajo) + `update public.ai_settings set rewarded_ads_test_mode = true, rewarded_ads_enabled = true;` en una ventana
   de prueba (usa las ad units de prueba de Google; **nunca en producción abierta**) y `node scripts/e2e/ai-ads-concurrency-rest.mjs`.
4. **Producción**: ad units reales: `update public.ai_settings set rewarded_ads_test_mode = false, rewarded_ad_units = '{"android":"ca-app-pub-…/…"}', rewarded_ads_enabled = true;`
   (tras actualizar política, Play Console y publicar la build con IDs reales). **Apagar al instante**: `update public.ai_settings set rewarded_ads_enabled = false;`
   (las recompensas ya ganadas se siguen honrando; no se ofrecen más).

### Development build (no creada)

Ver «Actualización · edad, SSV oficial y development build» al final: `expo-dev-client` ya está instalado, `npm start` conserva Expo Go (`--go`) y el comando exacto de EAS está preparado (no ejecutado).

## Pruebas

SQL `rewarded_ads` (R1–R8), `admob-ssv.test.ts` (S1–S8, firmas ECDSA reales con claves propias), `ads-core.test.ts`, `admob-config.test.mjs`, UI `rewarded-ads.test.tsx` (SDK y servidor simulados)
y `scripts/e2e/ai-ads-concurrency-rest.mjs` (concurrencia real por API; pendiente de ejecutar en la ventana autorizada). **Pendiente de validar con un anuncio real de prueba**: el
callback SSV de Google (no se puede simular la firma oficial) y el formato exacto de `verifier-keys.json`.


## Actualización · edad, SSV oficial y development build

### Comprobación SSV contra la documentación oficial de Google (revisada el 31-oct-2026)
- Claves: `https://www.gstatic.com/admob/reward/verifier-keys.json` → `{"keys":[{"keyId","pem","base64"}]}`; se usa `base64` (SPKI DER, P-256). **No cachear más de 24 h** (se cumple) y rotan con
  aviso por email; un `key_id` desconocido provoca una nueva descarga (limitada a 1 cada 5 min).
- Contenido firmado = el query string EXACTO antes de `&signature=` (sin decodificar ni reordenar) → `splitQuery` + ECDSA/SHA-256 con la firma en DER y base64 web-safe (convertida a r‖s para WebCrypto). `signature` y `key_id` van los dos últimos.
- Reintentos: Google reintenta **hasta 5 veces a 1 s** si no recibe 200 → los callbacks legítimos llegan en segundos; por eso el plazo de canje es corto y se añadió una comprobación de frescura del
  `timestamp` (±15 min). Con la base de datos caída, `ads-ssv` responde 503 (Google reintenta; si la caída dura más de unos segundos la recompensa de ese anuncio se pierde: riesgo asumido y documentado).
- Parámetros: `ad_network`, `ad_unit`, `custom_data` (nonce, percent-escaped), `reward_amount`, `reward_item`, `timestamp` (ms), `transaction_id` (hex), `user_id` (seudónimo); todos firmados.
- Identificación: sesión por nonce + seudónimo + ad unit. Replays: `transaction_id` único (`ai_credit_grants(source, ref)`) y sesión de un solo uso. Duplicados → éxito idempotente sin crédito extra.
- Presupuesto de IA agotado: el anuncio ni se ofrece si la IA no puede atender; si se agota después de verlo, el callback sigue concediendo (el usuario vio el anuncio) y el extra se gasta cuando haya presupuesto.

### Herramienta oficial para probar el callback
En AdMob → *Aplicaciones* → tu app → *Bloques de anuncios* → bloque recompensado → **Verificación del lado del servidor** (activada y con la URL de `ads-ssv`) hay un botón de **prueba**
(«Test»/«Probar») que envía a esa URL un callback firmado de muestra. `ads-ssv` debe devolver **200** (`granted:false`, porque el `custom_data` de la muestra no es una sesión de OuiOui) y NO conceder
nada; un 403 indicaría firma/clave mal tratada. La prueba completa de recompensa se hace con la development build y el modo de pruebas (abajo). No se conceden créditos con callbacks fabricados.

### Preparación Android (sin EAS Build todavía)
1. Hecho en el repo: `expo-dev-client ~57.0.20` (versión que `expo install` fija para SDK 57), `react-native-google-mobile-ads ^17.4.0`, plugin con **IDs de prueba** (perfiles dev/preview/Expo Go) y barrera para `production`.
   **Expo Go se conserva**: `npm start` ahora es `expo start --go`; `npm run start:dev` abre la development build.
2. Variables de EAS (el entorno `development` está **vacío**: sin ellas la build no conectaría con Supabase). Son públicas (URL y clave anónima):
   ```
   npx eas-cli@latest env:create --environment development --name EXPO_PUBLIC_SUPABASE_URL --value "$(grep ^EXPO_PUBLIC_SUPABASE_URL= .env | cut -d= -f2-)" --visibility plaintext --force
   npx eas-cli@latest env:create --environment development --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "$(grep ^EXPO_PUBLIC_SUPABASE_ANON_KEY= .env | cut -d= -f2-)" --visibility plaintext --force
   ```
   Opcional, tu móvil como dispositivo de prueba (id hasheado que imprime el SDK en logcat): `--name EXPO_PUBLIC_ADMOB_TEST_DEVICES --value <ID>`.
3. Comando exacto (NO ejecutado): `npx eas-cli@latest build --profile development --platform android` → al terminar, EAS da un enlace/QR para instalar el APK (permite «instalar apps de origen desconocido»);
   luego `npm run start:dev` y abre la app desde el cliente de desarrollo.
4. En la build de desarrollo se usan los **IDs de prueba de Google** y, con `rewarded_ads_test_mode = true`, las ad units de prueba: no se genera ni un anuncio comercial.
5. Sin secretos en el APK: solo `EXPO_PUBLIC_*` (URL y clave anónima), App IDs de prueba (públicos) y ninguna ad unit real (las entrega el servidor). Vigilado por `scripts/__tests__/apk-secrets.test.mjs`.

### Orden de la prueba real (cada paso con tu autorización)
1. Revisar v17 (dry-run verde: `learning_path`, `ai_gateway`, `ai_credits`, `rewarded_ads`, más `readiness` y `personal_v2`).
2. `npm run db:check-migration -- supabase/migrations/20261031100000_v17_rewarded_ads.sql --apply --suite readiness --suite personal_v2`
3. `supabase functions deploy ads-prepare --project-ref YOUR-PROJECT-REF --use-api`
4. `supabase functions deploy ads-ssv --project-ref YOUR-PROJECT-REF --use-api --no-verify-jwt` (**JWT desactivado solo aquí**: Google no envía JWT; la firma ECDSA es la autenticación).
5. En AdMob: App + bloque recompensado (de prueba al principio) + SSV con `https://YOUR-PROJECT-REF.supabase.co/functions/v1/ads-ssv` y botón de prueba.
6. Variables de EAS (arriba) y development build de Android.
7. Ventana de prueba: `update public.ai_settings set rewarded_ads_test_mode = true, rewarded_ads_enabled = true;` → en la app: confirmar edad (adulto), agotar los 5 usos, ver un anuncio de PRUEBA y comprobar que
   el saldo sube solo tras el callback; después `node scripts/e2e/ai-ads-concurrency-rest.mjs` y volver a `rewarded_ads_enabled = false, rewarded_ads_test_mode = false`.
8. La publicidad comercial sigue **apagada** hasta completar textos legales, Play Console y la decisión sobre público objetivo (la barrera de `app.config.js` impide publicar una build de producción con anuncios mientras los textos digan «sin publicidad»).

### Qué está probado y qué no
Probado en local: v17 (`rewarded_ads`), verificador SSV con firmas reales de claves propias, edad (servidor y pantalla), UI con el SDK simulado, secretos del APK, configuración por perfil.
**Sigue sin probarse (necesita un anuncio de prueba real)**: firma real de Google y su `verifier-keys.json`, el comportamiento del SDK 17.4.0 en un móvil, UMP real y el botón de prueba de AdMob.

### Prueba en Android · estado (31-oct-2026)
- **IDs reales de AdMob** (públicos, no son secretos): App ID `ca-app-pub-2668384320776602~XXXXXXXXXX`. Está en el entorno `development` de EAS (`ADMOB_ANDROID_APP_ID`), **no en el repositorio**.
  El Ad Unit real `…/XXXXXXXXXX` **no se ha usado en ningún sitio**: irá solo al servidor (`ai_settings.rewarded_ad_units`) al activar anuncios comerciales.
- **Primera prueba = unidad de demostración de Google**: con `rewarded_ads_test_mode = true` el servidor entrega `ca-app-pub-3940256099942544/5224354917` (anuncios de prueba; no cuentan ni facturan).
  Con el App ID real y la unidad de demostración no se generan impresiones comerciales.
- **Variables EAS `development`** (todas públicas): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (clave *publishable*, protegida por RLS), `ADMOB_ANDROID_APP_ID`.
- **Comprobado con `expo prebuild` en una copia temporal** (sin build): el manifiesto lleva `com.google.android.gms.ads.APPLICATION_ID` = el App ID real y `DELAY_APP_MEASUREMENT_INIT=true`; `newArchEnabled=true`.
  El permiso `AD_ID` lo fusiona Gradle desde el SDK de Google (no está bloqueado en `app.json`); se declara en Play Console → Seguridad de los datos.
- **Comando para el APK de desarrollo** (NO ejecutado; la primera vez pregunta si genera el keystore de Android → responde que sí):
  `npx eas-cli@latest build --profile development --platform android`
  Al terminar EAS da un enlace/QR: ábrelo en el móvil e instala el APK. Luego `npm run start:dev` en el PC (misma wifi) y abre la app «OuiOui» (cliente de desarrollo). **Expo Go se conserva** con `npm start`.
- **Antes de probar el anuncio**: v17 ya aplicada, `ads-prepare` y `ads-ssv` desplegadas; falta (ventana de prueba, con tu OK) `update public.ai_settings set rewarded_ads_test_mode = true, rewarded_ads_enabled = true;` y volver a `false` al terminar.


## v18 · formato del `ad_unit` del callback SSV
Prueba real del 2026-10-31: Google SÍ envía callbacks SSV con una unidad propia en un dispositivo de prueba. Su parámetro `ad_unit` es el ID **numérico** (`6890358234`), no el completo `ca-app-pub-…/XXXXXXXXXX`; v17 comparaba cadenas completas y rechazaba el canje (`ad_unit_mismatch`). La v18 (`20261031120000_v18_ssv_ad_unit_format.sql`) acepta el ID completo idéntico o el numérico idéntico a la parte posterior a «/» de la unidad de la sesión; todo lo demás sigue rechazándose. Tests: R11 en `rewarded_ads.test.sql`.
