/// <reference types="jest" />
// Tests del consentimiento (Google UMP) con el módulo NATIVO simulado: ningún anuncio real, ninguna red.
// Cubren: aceptado / rechazado / modificado / retirado, efecto inmediato sin reiniciar, ninguna solicitud publicitaria sin consentimiento vigente,
// menores y edad sin confirmar (ni UMP ni SDK), y que el cliente solo LEE créditos (no concede ni modifica nada).
import { act, renderHook } from '@testing-library/react-native';
import { changePrivacyOptions, resetAdPhase, useAdPhase, watchRewardedAd } from '@/lib/ads';
import { _resetConsentStateForTests, initAds, loadRewarded, refreshConsent, showPrivacyOptions } from '@/lib/ads-native';
import { refreshAiCredits } from '@/lib/ai-credits';
import { supabase } from '@/lib/supabase';

type Info = { status: string; canRequestAds: boolean; isConsentFormAvailable: boolean; privacyOptionsRequirementStatus: string };
interface Ump {
  info: Info; gather: jest.Mock; getInfo: jest.Mock; form: jest.Mock; initialize: jest.Mock; setCfg: jest.Mock; createAd: jest.Mock; ads: { load: jest.Mock }[];
}
const U = global as unknown as { __ump: Ump; __rpc?: (name: string) => Promise<{ data: unknown; error: null }> };

jest.mock('expo-constants', () => ({ __esModule: true, default: { executionEnvironment: 'bare', expoConfig: { extra: { ads: { maxAdContentRating: 'PG', nonPersonalizedOnly: true } } } } }));
jest.mock('react-native-google-mobile-ads', () => {
  const G = (global as unknown as { __ump: Ump }).__ump;
  return {
    __esModule: true,
    default: () => ({ initialize: (...a: unknown[]) => G.initialize(...a), setRequestConfiguration: (...a: unknown[]) => G.setCfg(...a) }),
    AdsConsent: { gatherConsent: (...a: unknown[]) => G.gather(...a), getConsentInfo: () => G.getInfo(), showPrivacyOptionsForm: () => G.form() },
    RewardedAd: { createForAdRequest: (...a: unknown[]) => G.createAd(...a) },
    RewardedAdEventType: { LOADED: 'loaded', EARNED_REWARD: 'earned' },
    AdEventType: { CLOSED: 'closed', ERROR: 'error', OPENED: 'opened' },
    MaxAdContentRating: { PG: 'PG' },
    AgeRestrictedTreatment: { UNSPECIFIED: 'UNSPECIFIED' },
  };
});

const ACCEPTED: Info = { status: 'OBTAINED', canRequestAds: true, isConsentFormAvailable: true, privacyOptionsRequirementStatus: 'REQUIRED' };
const REJECTED: Info = { status: 'OBTAINED', canRequestAds: false, isConsentFormAvailable: true, privacyOptionsRequirementStatus: 'REQUIRED' };
const setInfo = (i: Info) => { U.__ump.info = i; };

beforeEach(() => {
  const G: Ump = {
    info: REJECTED, ads: [],
    gather: jest.fn(() => Promise.resolve()), form: jest.fn(() => Promise.resolve()), initialize: jest.fn(() => Promise.resolve()), setCfg: jest.fn(() => Promise.resolve()),
    getInfo: jest.fn(() => Promise.resolve(U.__ump.info)),
    createAd: jest.fn(() => {
      const handlers: Record<string, (() => void)[]> = {};
      const ad = {
        addAdEventListener: (ev: string, cb: () => void) => { (handlers[ev] ??= []).push(cb); return () => {}; },
        load: jest.fn(() => { queueMicrotask(() => (handlers.loaded ?? []).forEach((h) => h())); }),
        show: jest.fn(() => Promise.resolve()),
      };
      G.ads.push(ad);
      return ad;
    }),
  };
  // el mock del módulo nativo lee __ump al cargarse; conservamos la MISMA identidad de funciones entre tests
  if (!U.__ump) U.__ump = G; else Object.assign(U.__ump, G);
  _resetConsentStateForTests();
  resetAdPhase();
});

const nothingRequested = () => {
  expect(U.__ump.initialize).not.toHaveBeenCalled();
  expect(U.__ump.setCfg).not.toHaveBeenCalled();
  expect(U.__ump.createAd).not.toHaveBeenCalled();
};

test('aceptado: se inicializa el SDK una sola vez y el formulario se recoge una sola vez por sesión', async () => {
  setInfo(ACCEPTED);
  expect((await initAds()).canRequestAds).toBe(true);
  expect((await initAds()).canRequestAds).toBe(true);
  expect(U.__ump.gather).toHaveBeenCalledTimes(1);
  expect(U.__ump.initialize).toHaveBeenCalledTimes(1);
  expect(U.__ump.setCfg).toHaveBeenCalledWith(expect.objectContaining({ ageRestrictedTreatment: 'UNSPECIFIED', maxAdContentRating: 'PG' }));
  await expect(loadRewarded('ca-app-pub-1111111111111111/2222222222', 'nonce-1234', 'ref')).resolves.toBeTruthy();
  expect(U.__ump.createAd).toHaveBeenCalledTimes(1);
});

test('rechazado: ni se inicializa el SDK ni se pide NINGÚN anuncio, y la carga directa también se bloquea', async () => {
  setInfo(REJECTED);
  const st = await initAds();
  expect(st).toEqual({ canRequestAds: false, privacyOptionsRequired: true });
  await expect(loadRewarded('ca-app-pub-1111111111111111/2222222222', 'nonce-1234', 'ref')).rejects.toThrow('consent_required');
  nothingRequested();
});

test('modificado (rechazado → aceptado): se aplica AL INSTANTE, sin reiniciar y sin volver a mostrar el formulario inicial', async () => {
  setInfo(REJECTED);
  expect((await initAds()).canRequestAds).toBe(false);
  U.__ump.form.mockImplementationOnce(() => { setInfo(ACCEPTED); return Promise.resolve(); });
  const after = await showPrivacyOptions();
  expect(after).toEqual({ canRequestAds: true, privacyOptionsRequired: true });
  expect((await initAds()).canRequestAds).toBe(true);
  expect(U.__ump.gather).toHaveBeenCalledTimes(1);
  expect(U.__ump.initialize).toHaveBeenCalledTimes(1);
  await expect(loadRewarded('ca-app-pub-1111111111111111/2222222222', 'nonce-1234', 'ref')).resolves.toBeTruthy();
});

test('modificado (aceptado → retirado): la siguiente solicitud se detiene al momento, aunque el SDK ya estuviera inicializado', async () => {
  setInfo(ACCEPTED);
  expect((await initAds()).canRequestAds).toBe(true);
  U.__ump.form.mockImplementationOnce(() => { setInfo(REJECTED); return Promise.resolve(); });
  expect((await showPrivacyOptions()).canRequestAds).toBe(false);
  expect((await initAds()).canRequestAds).toBe(false);
  await expect(loadRewarded('ca-app-pub-1111111111111111/2222222222', 'nonce-1234', 'ref')).rejects.toThrow('consent_required');
  expect(U.__ump.createAd).not.toHaveBeenCalled();
  expect(U.__ump.initialize).toHaveBeenCalledTimes(1);   // no se vuelve a inicializar ni se pide nada más
});

test('refreshConsent solo lee: no muestra formularios ni inicializa nada', async () => {
  setInfo(ACCEPTED);
  expect((await refreshConsent()).canRequestAds).toBe(true);
  expect(U.__ump.gather).not.toHaveBeenCalled();
  expect(U.__ump.form).not.toHaveBeenCalled();
  nothingRequested();
});

test('si falla el formulario de consentimiento se reintenta la próxima vez y, mientras tanto, rige el estado guardado', async () => {
  setInfo(REJECTED);
  U.__ump.gather.mockRejectedValueOnce(new Error('network'));
  expect((await initAds()).canRequestAds).toBe(false);
  expect((await initAds()).canRequestAds).toBe(false);
  expect(U.__ump.gather).toHaveBeenCalledTimes(2);
  nothingRequested();
});

// ------------------------------------------------------------------ flujo completo (ads.ts) con servidor simulado
const PREP = { ok: true, nonce: '3f2b8c1e-9d4a-4a4e-8d77-1f0c2b7a9e11', user_ref: 'a1b2c3d4e5f60718', ad_unit: 'ca-app-pub-1111111111111111/2222222222', ads_left: 3 };
const credits = { enabled: true, daily_limit: 5, free_used: 5, free_remaining: 0, extra_remaining: 0, total_remaining: 0, resets_at: new Date(Date.now() + 3600_000).toISOString(),
  ads_enabled: true, ads_daily_cap: 3, ads_watched_today: 0, ads_left: 3, ads_pending: 0, extra_max: 5, extra_ttl_days: 7, extra_expires_at: null,
  can_watch_ad: true, ad_block_reason: null, ads_age: 'adult' };
const rpcCalls: string[] = [];
const invoke = jest.spyOn(supabase.functions, 'invoke');

describe('flujo con ads-prepare simulado', () => {
  beforeEach(async () => {
    rpcCalls.length = 0;
    U.__rpc = (name) => { rpcCalls.push(name); return Promise.resolve({ data: name === 'get_my_ai_credits' ? credits : null, error: null }); };
    invoke.mockReset().mockResolvedValue({ data: PREP, error: null } as never);
    await act(async () => { await refreshAiCredits(); });
    rpcCalls.length = 0;
  });
  afterEach(() => { U.__rpc = undefined; });

  test('sin consentimiento: fase «consent», ningún anuncio; tras aceptarlo en Opciones de privacidad la fase se limpia sin reiniciar', async () => {
    setInfo(REJECTED);
    const phase = renderHook(() => useAdPhase());
    await act(async () => { await watchRewardedAd(); });
    expect(phase.result.current).toBe('consent');
    nothingRequested();
    U.__ump.form.mockImplementationOnce(() => { setInfo(ACCEPTED); return Promise.resolve(); });
    await act(async () => { await changePrivacyOptions(); });
    expect(phase.result.current).toBe('idle');
    nothingRequested();                                  // cambiar opciones de privacidad no pide ni carga ningún anuncio
  });

  test('retirar el consentimiento no deja una fase falsa: la siguiente solicitud vuelve a «consent» y no pide anuncios', async () => {
    setInfo(ACCEPTED);
    const phase = renderHook(() => useAdPhase());
    U.__ump.form.mockImplementationOnce(() => { setInfo(REJECTED); return Promise.resolve(); });
    await act(async () => { await changePrivacyOptions(); });
    await act(async () => { await watchRewardedAd(); });
    expect(phase.result.current).toBe('consent');
    nothingRequested();
  });

  test.each(['age_not_adult', 'age_unknown'])('menores y edad sin confirmar (%s): ni UMP, ni SDK, ni anuncio', async (reason) => {
    invoke.mockResolvedValue({ data: { ok: false, reason }, error: null } as never);
    setInfo(ACCEPTED);
    const phase = renderHook(() => useAdPhase());
    await act(async () => { await watchRewardedAd(); });
    expect(phase.result.current).toBe('blocked');
    expect(U.__ump.gather).not.toHaveBeenCalled();
    expect(U.__ump.getInfo).not.toHaveBeenCalled();
    nothingRequested();
  });

  test('el cliente solo LEE el saldo: no concede ni modifica créditos, y el anuncio local no cambia el saldo', async () => {
    setInfo(ACCEPTED);
    jest.useFakeTimers();
    const run = act(async () => { void watchRewardedAd(); await Promise.resolve(); });
    await run;
    jest.useRealTimers();
    expect(invoke.mock.calls.every(([name]) => name === 'ads-prepare')).toBe(true);
    expect(rpcCalls.every((name) => name === 'get_my_ai_credits')).toBe(true);   // ningún RPC de escritura desde el cliente
  });
});
