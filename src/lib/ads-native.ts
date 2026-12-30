// ÚNICO fichero que toca react-native-google-mobile-ads (módulo NATIVO).
// · Se carga con require perezoso y dentro de try/catch: en Expo Go, en web o en una build sin el módulo, simplemente «no hay anuncios»
//   y el resto de la app funciona igual (el módulo nativo no existe y NO se intenta inicializar).
// · Orden obligatorio: consentimiento (Google UMP) → configuración de solicitud → inicialización → carga del anuncio. Sin
//   canRequestAds no se inicializa el SDK ni se pide ningún anuncio.
// · Las ad units NO están aquí: las decide el servidor (ads-prepare). Las app IDs viven en el plugin (app.config.js).
import Constants from 'expo-constants';
import { adsLog, describeAdError } from './ads-debug';
import { Platform } from 'react-native';

type Lib = typeof import('react-native-google-mobile-ads');
let cached: Lib | null | undefined;

function lib(): Lib | null {
  if (cached !== undefined) return cached;
  cached = null;
  // Expo Go y web no incluyen el módulo nativo
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return cached;
  if (Constants.executionEnvironment === 'storeClient') return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-google-mobile-ads') as Lib;
  } catch {
    cached = null;
  }
  return cached;
}

/** ¿Puede esta build mostrar anuncios? (Android/iOS con el módulo nativo; nunca Expo Go ni web). */
export const adsSupported = (): boolean => lib() !== null;
export const adsPlatform = (): 'android' | 'ios' | null => (Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : null);

interface AdsConfig { maxAdContentRating?: string; nonPersonalizedOnly?: boolean }
// Dispositivos de PRUEBA (ids hasheados que imprime el SDK en logcat; no son secretos). Solo para desarrollo: EXPO_PUBLIC_ADMOB_TEST_DEVICES=ID1,ID2
const testDevices = (): string[] => (process.env.EXPO_PUBLIC_ADMOB_TEST_DEVICES ?? '').split(',').map((x: string) => x.trim()).filter(Boolean);
const config = (): AdsConfig => ((Constants.expoConfig?.extra as { ads?: AdsConfig } | undefined)?.ads ?? {});

export interface ConsentState { canRequestAds: boolean; privacyOptionsRequired: boolean }
const NO_CONSENT: ConsentState = { canRequestAds: false, privacyOptionsRequired: false };
// El formulario de consentimiento se recoge una vez por sesión; el SDK se inicializa una vez. El ESTADO del consentimiento, en cambio, se vuelve a leer
// SIEMPRE antes de cada solicitud (es local y barato): si la persona rechaza o retira el consentimiento, no se pide ningún anuncio más, sin reiniciar la app.
let gathered: Promise<void> | null = null;
let sdkReady: Promise<void> | null = null;
let lastConsent: ConsentState = NO_CONSENT;

/** Solo para tests: olvida el estado de consentimiento/SDK de la sesión. */
export function _resetConsentStateForTests(): void { gathered = null; sdkReady = null; lastConsent = NO_CONSENT; }

/** Lee el estado actual de UMP (sin mostrar nada) y lo recuerda como último estado conocido. */
async function readConsent(m: Lib): Promise<ConsentState> {
  const info = await m.AdsConsent.getConsentInfo();
  adsLog('consent', `status=${String(info.status)} canRequestAds=${String(info.canRequestAds)} formAvailable=${String(info.isConsentFormAvailable)} privacyOptions=${String(info.privacyOptionsRequirementStatus)}`);
  lastConsent = { canRequestAds: info.canRequestAds === true, privacyOptionsRequired: String(info.privacyOptionsRequirementStatus) === 'REQUIRED' };
  return lastConsent;
}

/**
 * Consentimiento (UMP) y, SOLO si Google lo permite, inicialización del SDK.
 * SOLO LLEGAN AQUÍ PERSONAS ADULTAS: el servidor (ads-prepare) no emite sesión a menores ni a edad desconocida, así que a un menor ni se le pide
 * consentimiento ni se inicializa el SDK. Por eso el tratamiento por edad es «unspecified» (adulto) y no se usan los flags antiguos
 * tagForChildDirectedTreatment / tagForUnderAgeOfConsent (deprecados en favor de ageRestrictedTreatment). La edad NUNCA se deduce de UMP.
 * Se puede llamar antes de cada anuncio: re-lee el consentimiento actual (una decisión nueva en «Opciones de privacidad» se aplica al instante).
 */
export async function initAds(): Promise<ConsentState> {
  const m = lib();
  if (!m) return NO_CONSENT;
  try {
    gathered ??= m.AdsConsent.gatherConsent({ testDeviceIdentifiers: testDevices() }).then(() => undefined, () => {
      gathered = null;   // si falla el formulario, Google indica que se siga con el estado de la sesión anterior; se reintentará la próxima vez
    });
    await gathered;
    const state = await readConsent(m);
    if (!state.canRequestAds) return state;                          // rechazado o retirado: ni se inicializa ni se pide nada
    sdkReady ??= (async () => {
      await m.default().setRequestConfiguration({
        maxAdContentRating: (config().maxAdContentRating as never) ?? m.MaxAdContentRating.PG,
        ageRestrictedTreatment: m.AgeRestrictedTreatment.UNSPECIFIED,
        testDeviceIdentifiers: testDevices(),
      });
      await m.default().initialize();
      adsLog('sdk_initialized');
    })().catch((e) => { sdkReady = null; throw e; });                // se podrá reintentar
    await sdkReady;
    return state;
  } catch {
    return NO_CONSENT;
  }
}

/** Vuelve a leer el estado de UMP sin mostrar nada (p. ej. tras cerrar el formulario de opciones de privacidad). */
export async function refreshConsent(): Promise<ConsentState> {
  const m = lib();
  if (!m) return NO_CONSENT;
  try { return await readConsent(m); } catch { return NO_CONSENT; }
}

/** Formulario de opciones de privacidad (UMP). Al cerrarse devuelve el estado ACTUALIZADO. No hace nada si no procede o no hay módulo. */
export async function showPrivacyOptions(): Promise<ConsentState> {
  const m = lib();
  if (!m) return NO_CONSENT;
  await m.AdsConsent.showPrivacyOptionsForm();
  return refreshConsent();
}

/** ¿Hay que ofrecer «Opciones de privacidad de anuncios»? (regiones con UMP). */
export async function privacyOptionsRequired(): Promise<boolean> {
  const m = lib();
  if (!m) return false;
  try { return String((await m.AdsConsent.getConsentInfo()).privacyOptionsRequirementStatus) === 'REQUIRED'; } catch { return false; }
}

export type ShowResult = 'earned' | 'dismissed';
const LOAD_TIMEOUT_MS = 15000;

/**
 * Carga un anuncio recompensado con la verificación del servidor activada: AdMob enviará `userId` (seudónimo) y `customData` (nonce)
 * en el callback firmado. Rechaza si no hay anuncio (sin relleno) o tarda demasiado. `earned` es solo una pista local: NO concede nada.
 * Cada evento del SDK queda en el registro de desarrollo (ads-debug.ts), que no existe en las builds de producción.
 */
export function loadRewarded(adUnit: string, nonce: string, userRef: string): Promise<{ show: () => Promise<ShowResult> }> {
  const m = lib();
  if (!m) return Promise.reject(new Error('ads_unsupported'));
  if (!lastConsent.canRequestAds) return Promise.reject(new Error('consent_required'));   // defensa en profundidad: nunca una solicitud sin consentimiento vigente
  adsLog('load_request', `unit=${adUnit} nonce=${nonce.slice(0, 8)}…`);
  const ad = m.RewardedAd.createForAdRequest(adUnit, {
    requestNonPersonalizedAdsOnly: config().nonPersonalizedOnly !== false,
    serverSideVerificationOptions: { userId: userRef, customData: nonce },
  });
  return new Promise((resolve, reject) => {
    const subs: (() => void)[] = [];
    const cleanup = () => subs.forEach((u) => u());
    const timer = setTimeout(() => { cleanup(); adsLog('load_timeout'); reject(new Error('timeout')); }, LOAD_TIMEOUT_MS);
    subs.push(ad.addAdEventListener(m.RewardedAdEventType.LOADED, () => {
      adsLog('LOADED');
      clearTimeout(timer);
      cleanup();
      resolve({
        show: () => new Promise<ShowResult>((res, rej) => {
          let earned = false;
          const done = () => { u1(); u2(); u3(); u4(); };
          const u1 = ad.addAdEventListener(m.RewardedAdEventType.EARNED_REWARD, (r: unknown) => { earned = true; adsLog('EARNED_REWARD (local, sin valor hasta el servidor)', JSON.stringify(r ?? {})); });
          const u2 = ad.addAdEventListener(m.AdEventType.CLOSED, () => { adsLog('CLOSED', `earned=${String(earned)}`); done(); res(earned ? 'earned' : 'dismissed'); });
          const u3 = ad.addAdEventListener(m.AdEventType.ERROR, (e: unknown) => { adsLog('ERROR (show)', describeAdError(e)); done(); rej(new Error('show_error')); });
          const u4 = ad.addAdEventListener(m.AdEventType.OPENED, () => adsLog('OPENED'));
          adsLog('show_called');
          ad.show().catch((e) => { adsLog('show_rejected', describeAdError(e)); done(); rej(e); });
        }),
      });
    }));
    subs.push(ad.addAdEventListener(m.AdEventType.ERROR, (e: unknown) => { adsLog('ERROR (load)', describeAdError(e)); clearTimeout(timer); cleanup(); reject(new Error('no_fill')); }));
    ad.load();
  });
}
