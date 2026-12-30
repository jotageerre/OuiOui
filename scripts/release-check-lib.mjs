// Comprobaciones de release (lógica pura: recibe el contenido y devuelve { status, detail }). La usa check-release.mjs.
// status: PASS · FAIL (bloquea la publicación) · MANUAL (requiere una acción o verificación fuera del repo).

export const PASS = 'PASS', FAIL = 'FAIL', MANUAL = 'MANUAL';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PLACEHOLDER_RE = /PENDIENTE|PENDING|TODO|CHANGE_ME|FIXME|BORRADOR|DRAFT/;

/** Paquete Android: formato válido y no de ejemplo. */
export function checkPackage(expo) {
  const pkg = expo?.android?.package;
  if (!pkg) return { status: FAIL, detail: 'android.package sin definir' };
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg) || /^com\.example\b|anonymous|expo\.app/.test(pkg)) {
    return { status: FAIL, detail: `android.package no válido o de ejemplo: ${pkg}` };
  }
  return { status: PASS, detail: `${pkg} (definitivo: una vez subido a Play no se puede cambiar)` };
}

/** Versión (versionName) y estrategia de versionCode. */
export function checkVersion(expo, eas) {
  const v = expo?.version;
  if (!v || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(v)) return { status: FAIL, detail: `version no válida: ${v}` };
  const prod = eas?.build?.production;
  if (eas?.cli?.appVersionSource !== 'remote' || prod?.autoIncrement !== true) {
    if (!Number.isInteger(expo?.android?.versionCode)) {
      return { status: FAIL, detail: 'sin versionCode: usa appVersionSource remote + autoIncrement o android.versionCode' };
    }
  }
  return { status: PASS, detail: `versionName ${v} · versionCode: ${eas?.cli?.appVersionSource === 'remote' ? 'remoto en EAS, +1 en cada build production' : expo.android.versionCode}` };
}

export function checkSupportEmail(expo) {
  const e = expo?.extra?.supportEmail;
  return typeof e === 'string' && EMAIL.test(e.trim())
    ? { status: PASS, detail: e.trim() }
    : { status: FAIL, detail: 'supportEmail missing: rellena app.json → expo.extra.supportEmail' };
}

export function checkScheme(expo, hasResetRoute) {
  if (expo?.scheme !== 'ouiouiapp') return { status: FAIL, detail: `scheme inesperado: ${expo?.scheme}` };
  if (!hasResetRoute) return { status: FAIL, detail: 'falta la ruta /reset-password' };
  return { status: PASS, detail: 'ouiouiapp:// · /reset-password' };
}

/** Datos legales del responsable (src/config/legal.ts). */
export function checkLegalConfig(missing) {
  return missing.length ? { status: FAIL, detail: `faltan en src/config/legal.ts: ${missing.join(', ')}` } : { status: PASS, detail: 'completo' };
}

/** Ningún marcador PENDIENTE/TODO/BORRADOR… en los textos legales VISIBLES (app y web). */
export function checkLegalTexts(texts) {
  const hits = texts.filter((t) => PLACEHOLDER_RE.test(t));
  return hits.length
    ? { status: FAIL, detail: `${hits.length} textos legales con marcadores (p. ej. «${hits[0].slice(0, 70)}…»)` }
    : { status: PASS, detail: 'sin marcadores' };
}

export function checkPublicUrls(urls) {
  const bad = ['privacy', 'accountDeletion'].filter((k) => !urls?.[k] || !/^https:\/\/\S+$/.test(urls[k]));
  if (bad.length) return { status: FAIL, detail: `URLs públicas sin configurar (Play las exige): ${bad.join(', ')} → despliega legal-site/ y rellena publicUrls` };
  return { status: PASS, detail: `privacy ${urls.privacy} · deletion ${urls.accountDeletion}${urls.terms ? ` · terms ${urls.terms}` : ''}` };
}

const LOCAL = /\blocalhost\b|127\.0\.0\.1|\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|\b192\.168\.\d{1,3}\.\d{1,3}\b|\b172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b|:8081\b/;
const SECRET = /gsk_[A-Za-z0-9]{20,}|xai-[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{30,}|sb_secret_[A-Za-z0-9]{10,}|service_role|SUPABASE_SERVICE_ROLE_KEY|GROQ_API_KEY|XAI_API_KEY|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

/** Código de la app (sin comentarios): sin servidores locales, IPs de desarrollo ni secretos. files = [[ruta, contenido]] */
export function scanAppCode(files) {
  const local = [], secret = [];
  for (const [path, raw] of files) {
    const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    if (LOCAL.test(code)) local.push(path);
    if (SECRET.test(code)) secret.push(path);
  }
  return {
    local: local.length ? { status: FAIL, detail: `localhost / IP de desarrollo en: ${local.join(', ')}` } : { status: PASS, detail: 'ninguna' },
    secret: secret.length ? { status: FAIL, detail: `posible secreto en: ${secret.join(', ')}` } : { status: PASS, detail: 'ninguno' },
  };
}

/** console.* fuera de __DEV__ (ruido o datos del error en los logs de release). */
export function scanDebugCode(files) {
  const hits = [];
  for (const [path, raw] of files) {
    const lines = raw.split('\n');
    lines.forEach((l, i) => {
      if (/^\s*\/\//.test(l)) return;
      if (/\bconsole\.(log|debug|info|warn|error)\(|\bdebugger;/.test(l) && !/__DEV__/.test(l) && !/__DEV__/.test(lines[i - 1] ?? '')) hits.push(`${path}:${i + 1}`);
    });
  }
  return hits.length ? { status: FAIL, detail: `logs de depuración en release: ${hits.slice(0, 5).join(', ')}` } : { status: PASS, detail: 'sin console.log fuera de __DEV__' };
}

/** .env de la app: solo variables públicas y URL de producción de Supabase. */
export function checkEnv(envText) {
  const vars = Object.fromEntries(envText.split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
  const nonPublic = Object.keys(vars).filter((k) => !k.startsWith('EXPO_PUBLIC_'));
  if (nonPublic.length) return { status: FAIL, detail: `variables no públicas en .env de la app: ${nonPublic.join(', ')}` };
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(vars.EXPO_PUBLIC_SUPABASE_URL ?? '')) return { status: FAIL, detail: 'EXPO_PUBLIC_SUPABASE_URL no es la URL https de Supabase' };
  if (!vars.EXPO_PUBLIC_SUPABASE_ANON_KEY) return { status: FAIL, detail: 'falta EXPO_PUBLIC_SUPABASE_ANON_KEY' };
  return { status: PASS, detail: `${vars.EXPO_PUBLIC_SUPABASE_URL} (local; la build usa el entorno «production» de EAS)` };
}

/** Permisos Android: solo los necesarios; sin almacenamiento, overlay ni servicio en segundo plano; sin copia en la nube. */
export function checkPermissions(expo) {
  const allowed = new Set(['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS']);
  const extra = (expo?.android?.permissions ?? []).filter((p) => !allowed.has(p));
  const mustBlock = ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'];
  const notBlocked = mustBlock.filter((p) => !(expo?.android?.blockedPermissions ?? []).includes(p));
  const audio = (expo?.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-audio');
  const problems = [
    ...extra.map((p) => `permiso extra ${p}`),
    ...notBlocked.map((p) => `sin bloquear ${p}`),
    ...(expo?.android?.allowBackup !== false ? ['allowBackup no es false (la sesión iría a la copia de Google)'] : []),
    ...(audio?.[1]?.enableBackgroundPlayback !== false ? ['expo-audio con reproducción en segundo plano (servicio en primer plano)'] : []),
  ];
  return problems.length ? { status: FAIL, detail: problems.join('; ') } : { status: PASS, detail: 'INTERNET, VIBRATE, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS' };
}

/** Perfiles de EAS: production = AAB, entorno production, autoIncrement. */
export function checkEasProfiles(eas) {
  const p = eas?.build?.production;
  const problems = [];
  if (!p) problems.push('sin perfil production');
  else {
    if ((p.android?.buildType ?? 'app-bundle') !== 'app-bundle') problems.push('production no genera AAB');
    if (p.environment !== 'production') problems.push('production sin environment «production»');
    if (p.autoIncrement !== true) problems.push('production sin autoIncrement');
  }
  if (!eas?.build?.preview) problems.push('sin perfil preview');
  return problems.length ? { status: FAIL, detail: problems.join('; ') } : { status: PASS, detail: 'development · preview (APK interna) · production (AAB, versionCode +1)' };
}

/** PNG: ancho, alto y si tiene canal alfa (sin dependencias). */
export function pngInfo(buf) {
  if (!buf || buf.length < 26 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: buf[25] === 6 || buf[25] === 4 };
}

export function checkIcons(icons) {
  const p = [];
  const sq = (i, min) => i && i.width === i.height && i.width >= min;
  if (!sq(icons.icon, 1024)) p.push('icon.png debe ser cuadrado ≥ 1024');
  if (!sq(icons.adaptiveForeground, 512) || !icons.adaptiveForeground?.alpha) p.push('foreground adaptativo: cuadrado ≥ 512 con transparencia');
  if (!icons.monochrome) p.push('falta el icono monocromo');
  if (!sq(icons.splash, 512)) p.push('splash-icon.png cuadrado ≥ 512');
  if (!sq(icons.playIcon, 512) || icons.playIcon.width !== 512) p.push('store-assets/play-icon-512.png (512×512) para la ficha');
  return p.length ? { status: FAIL, detail: p.join('; ') } : { status: PASS, detail: 'icono 1024, adaptativo con alfa + monocromo, splash, icono de Play 512' };
}

/** Resumen: exit code 1 si hay algún FAIL. */
export function summarize(results) {
  const fails = results.filter((r) => r.status === FAIL).length;
  const manual = results.filter((r) => r.status === MANUAL).length;
  return { fails, manual, ok: fails === 0 };
}
