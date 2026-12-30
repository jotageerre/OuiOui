// Configuración de Expo = app.json + comprobaciones de build. Una build instalable (EAS preview / production) NUNCA
// debe salir sin backend, y la de tienda (production) tampoco sin email de soporte: se para aquí, antes de compilar.
// En desarrollo (Expo Go, expo start) no se comprueba nada.
const { admobPlugin } = require('./scripts/admob-config');
const REQUIRED_ENV = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];

module.exports = ({ config }) => {
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile === 'development' || profile === 'preview' || profile === 'production') {
    const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
    if (missing.length) {
      throw new Error(`[OuiOui] Faltan variables en el entorno de EAS «${profile}»: ${missing.join(', ')}. ` +
        `Créalas con: eas env:create --environment ${profile} --name <NOMBRE> --value <valor> --visibility plaintext`);
    }
    if (profile !== 'development' && !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL)) {
      throw new Error('[OuiOui] EXPO_PUBLIC_SUPABASE_URL no es la URL https de producción de Supabase.');
    }
  }
  if (profile === 'production') {
    const email = config.extra?.supportEmail;
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      throw new Error('[OuiOui] app.json → expo.extra.supportEmail está vacío o no es válido: obligatorio para publicar.');
    }
  }
  // La development build es OTRA app para Android (com.ouioui.app.dev, «OuiOui Dev»): se instala al lado de la tuya sin sobrescribirla ni
  // compartir datos con ella. Solo con APP_VARIANT=development: preview y production conservan el identificador definitivo (com.ouioui.app).
  // APP_VARIANT sale de eas.json (perfil development → env): EAS CLI lo aplica también al leer la configuración en tu PC para elegir credenciales,
  // algo que EAS_BUILD_PROFILE no hace.
  if (process.env.APP_VARIANT === 'development') {
    config.android = { ...(config.android ?? {}), package: `${config.android?.package ?? 'com.ouioui.app'}.dev` };
    config.name = `${config.name ?? 'OuiOui'} Dev`;
  }
  // Anuncios recompensados (fase 3): plugin nativo con IDs de prueba salvo en producción (ver scripts/admob-config.js). No afecta a Expo Go.
  const ads = admobPlugin(profile);
  if (ads) config.plugins = [...(config.plugins ?? []), ads];
  return config;
};
