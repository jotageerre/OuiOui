// Configuración del plugin nativo de AdMob (react-native-google-mobile-ads) según el perfil de build. Lógica pura (se prueba con node --test).
//   · Desarrollo / Expo Go / perfiles development y preview: IDs de PRUEBA de Google (nunca generan ingresos ni impresiones reales).
//   · production: SOLO con IDs reales (ADMOB_ANDROID_APP_ID y ADMOB_IOS_APP_ID en el entorno de EAS). Sin ellos la build sale SIN módulo de
//     anuncios (la app funciona igual y simplemente no ofrece anuncios). Con IDs de prueba la build de producción se rechaza.
//   · El interruptor real está en el servidor (ai_settings.rewarded_ads_enabled = false por defecto): una build con anuncios no los muestra
//     hasta que se active allí.
const fs = require('node:fs');
const path = require('node:path');

const TEST_APP_IDS = { android: 'ca-app-pub-3940256099942544~3347511713', ios: 'ca-app-pub-3940256099942544~1458002511' };
const APP_ID = /^ca-app-pub-\d{16}~\d{10}$/;

// Textos de la app que hoy afirman «sin publicidad». Una build de producción CON anuncios no puede salir mientras sigan diciéndolo:
// hay que actualizar antes la política de privacidad, los términos, la ficha de Play y la sección «Seguridad de los datos» (docs/ads.md).
const NO_ADS_CLAIMS = [
  ['src/i18n/content/legal.ts', /OuiOui no muestra publicidad|OuiOui shows no ads/],
  ['src/i18n/locales/es-ES/profile.ts', /Sin publicidad ni/],
  ['src/i18n/locales/en/profile.ts', /No ads (and|or) /],
];
function assertNoAdsClaimsRemoved(root) {
  const offenders = NO_ADS_CLAIMS.filter(([file, re]) => {
    try { return re.test(fs.readFileSync(path.join(root, file), 'utf8')); } catch { return false; }
  }).map(([file]) => file);
  if (offenders.length) {
    throw new Error(`[OuiOui] La build de producción incluye anuncios pero estos textos aún dicen «sin publicidad»: ${offenders.join(', ')}. ` +
      'Actualiza la política de privacidad (app y legal-site), la ficha de Play y Seguridad de los datos (docs/ads.md) antes de publicar.');
  }
}

function admobPlugin(profile, env = process.env, root = path.join(__dirname, '..')) {
  const android = env.ADMOB_ANDROID_APP_ID || '';
  const ios = env.ADMOB_IOS_APP_ID || '';
  if (profile === 'production') {
    const test = [android, ios].filter((id) => id && Object.values(TEST_APP_IDS).includes(id));
    if (test.length) throw new Error('[OuiOui] ADMOB_*_APP_ID es un ID de PRUEBA de Google: una build de producción no puede llevarlo.');
    for (const [name, id] of [['ADMOB_ANDROID_APP_ID', android], ['ADMOB_IOS_APP_ID', ios]]) {
      if (id && !APP_ID.test(id)) throw new Error(`[OuiOui] ${name} no tiene el formato ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY.`);
    }
    if (!android || !ios) return null;   // sin IDs reales: build sin anuncios
    assertNoAdsClaimsRemoved(root);
  }
  return [
    'react-native-google-mobile-ads',
    {
      androidAppId: android || TEST_APP_IDS.android,
      iosAppId: ios || TEST_APP_IDS.ios,
      // No arrancar la medición de AdMob hasta tener el consentimiento (UMP)
      delayAppMeasurementInit: true,
      userTrackingUsageDescription: 'OuiOui usa este permiso solo si decides ver anuncios opcionales, para que sean más relevantes. Puedes decir que no.',
    },
  ];
}

module.exports = { admobPlugin, TEST_APP_IDS };
