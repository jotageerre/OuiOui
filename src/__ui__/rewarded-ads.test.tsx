/// <reference types="jest" />
// Tests de interfaz · anuncios recompensados con el SDK y el servidor SIMULADOS (ningún anuncio real, ninguna red):
// la oferta es opcional, el anuncio local no concede nada, la recompensa solo cuenta cuando el servidor la confirma,
// consentimiento antes de pedir anuncios, estados (verificando / pendiente / sin anuncios / tope) y plataformas sin anuncios.
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import AdsAgeScreen from '@/app/(app)/ads-age';
import type { ReactNode } from 'react';
import { AdsPrivacyRow } from '@/components/AdsPrivacyRow';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';
import { resetAdPhase } from '@/lib/ads';
import * as native from '@/lib/ads-native';
import { refreshAiCredits } from '@/lib/ai-credits';
import { supabase } from '@/lib/supabase';

// Arranque en frío (CI, caché de transformación vacía): el primer render compila las rutas dentro del presupuesto del test y
// supera los 5 s por defecto. Límite ampliado solo en este archivo; con la caché caliente tarda unos pocos segundos.
jest.setTimeout(30_000);

jest.mock('@/lib/ads-native', () => ({
  adsSupported: jest.fn(() => true), adsPlatform: jest.fn(() => 'android'), initAds: jest.fn(), loadRewarded: jest.fn(),
  privacyOptionsRequired: jest.fn(), showPrivacyOptions: jest.fn(), refreshConsent: jest.fn(),
}));
const n = native as jest.Mocked<typeof native>;

type Rpc = (name: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const g = global as unknown as { __rpc?: Rpc };
const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const ok = (data: unknown) => Promise.resolve({ data, error: null });

const base = { enabled: true, daily_limit: 5, free_used: 5, free_remaining: 0, extra_remaining: 0, total_remaining: 0,
  resets_at: new Date(Date.now() + 3600_000).toISOString(), ads_enabled: true, ads_daily_cap: 3, ads_watched_today: 0, ads_left: 3, ads_pending: 0,
  extra_max: 5, extra_ttl_days: 7, extra_expires_at: null, can_watch_ad: true, ad_block_reason: null, ads_age: 'adult' };
let server: Record<string, unknown>;
const setServer = (over: Record<string, unknown> = {}) => { server = { ...base, ...over }; };
const load = async () => { g.__rpc = (name) => (name === 'get_my_ai_credits' ? ok(server) : ok(null)); await act(async () => { await refreshAiCredits(); }); };
const prepare = jest.spyOn(supabase.functions, 'invoke');
const PREP = { ok: true, nonce: '3f2b8c1e-9d4a-4a4e-8d77-1f0c2b7a9e11', user_ref: 'a1b2c3d4e5f60718', ad_unit: 'ca-app-pub-1111111111111111/2222222222', ads_left: 3 };
const shown = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  resetAdPhase();
  prepare.mockReset().mockResolvedValue({ data: PREP, error: null } as never);
  n.adsSupported.mockReturnValue(true);
  n.initAds.mockReset().mockResolvedValue({ canRequestAds: true, privacyOptionsRequired: false });
  n.showPrivacyOptions.mockReset().mockResolvedValue({ canRequestAds: true, privacyOptionsRequired: true });
  shown.mockReset().mockResolvedValue('earned');
  n.loadRewarded.mockReset().mockResolvedValue({ show: shown });
  setServer();
});


afterEach(async () => { await settle(); jest.useRealTimers(); g.__rpc = undefined; });   // deja terminar cualquier verificación en curso
const flush = async (ms: number) => { await act(async () => { jest.advanceTimersByTime(ms); }); };
const settle = async () => { for (let i = 0; i < 10; i++) await flush(10_000); for (let i = 0; i < 5; i++) await flush(0); };
const press = async (r: ReturnType<typeof render>) => {
  await act(async () => { fireEvent.press(r.getByTestId('ai-credits-ad-button')); });
  for (let i = 0; i < 5; i++) await flush(0);
};

test('con los usos gratuitos agotados se OFRECE (sin obligar) un anuncio, con los anuncios restantes, la regla y la caducidad', async () => {
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText(t('errors.ai.credits.watchAd'))).toBeTruthy();
  expect(r.getByText('Te quedan 3 anuncios hoy')).toBeTruthy();
  expect(r.getByText(t('errors.ai.credits.ads.rule', { days: 7, max: 5 }))).toBeTruthy();
  expect(r.getByText(t('errors.ai.credits.ads.optional'))).toBeTruthy();
  expect(r.getByText('Has utilizado tus 5 usos gratuitos de hoy.')).toBeTruthy();
});

test('mientras quedan usos NO se ofrece anuncio; con anuncios apagados en el servidor tampoco', async () => {
  setServer({ free_used: 2, free_remaining: 3, total_remaining: 3 });
  await load();
  expect(render(<AiCreditsIndicator />, { wrapper }).queryByText(t('errors.ai.credits.watchAd'))).toBeNull();
  setServer({ ads_enabled: false, can_watch_ad: false, ad_block_reason: 'ads_disabled' });
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.queryByTestId('ai-credits-ad-button')).toBeNull();
  expect(r.getByText('Has utilizado tus 5 usos gratuitos de hoy.')).toBeTruthy();
});

test('plataforma sin anuncios (Expo Go, web): mensaje claro, ningún botón y nunca se toca el SDK', async () => {
  n.adsSupported.mockReturnValue(false);
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText(t('errors.ai.credits.ads.unsupported'))).toBeTruthy();
  expect(r.queryByTestId('ai-credits-ad-button')).toBeNull();
  expect(n.initAds).not.toHaveBeenCalled();
});

test('tope diario y saldo máximo: se explica y no se ofrece anuncio', async () => {
  setServer({ can_watch_ad: false, ad_block_reason: 'daily_cap', ads_left: 0, ads_watched_today: 3 });
  await load();
  let r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText('Has visto los 3 anuncios de hoy. Mañana podrás ver más.')).toBeTruthy();
  expect(r.queryByTestId('ai-credits-ad-button')).toBeNull();
  setServer({ can_watch_ad: false, ad_block_reason: 'extra_cap', extra_remaining: 5, total_remaining: 5, free_remaining: 0 });
  await load();
  r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.queryByTestId('ai-credits-ad-button')).toBeNull();
  expect(r.getByText(/\+5 usos extra/)).toBeTruthy();
});

test('flujo completo: el servidor emite la sesión → consentimiento → anuncio → «verificando» → el saldo sube SOLO cuando el servidor confirma', async () => {
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  await press(r);
  expect(prepare).toHaveBeenCalledWith('ads-prepare', { body: { platform: 'android' } });
  expect(n.initAds).toHaveBeenCalledTimes(1);
  // el SDK recibe el nonce y el seudónimo del SERVIDOR (verificación SSV), no inventados por el cliente
  expect(n.loadRewarded).toHaveBeenCalledWith(PREP.ad_unit, PREP.nonce, PREP.user_ref);
  expect(n.initAds.mock.invocationCallOrder[0]).toBeLessThan(n.loadRewarded.mock.invocationCallOrder[0]);   // consentimiento antes de pedir el anuncio
  expect(shown).toHaveBeenCalledTimes(1);
  // «ganado» en el dispositivo: pero el servidor aún no ha confirmado → no hay crédito
  expect(r.getByText(t('errors.ai.credits.ads.verifying'))).toBeTruthy();
  await flush(1000); await flush(2000);
  expect(r.getByText('Has utilizado tus 5 usos gratuitos de hoy.')).toBeTruthy();
  expect(r.queryByText(/Tienes \+1 uso/)).toBeNull();
  // el servidor confirma (callback SSV firmado → crédito extra)
  setServer({ extra_remaining: 1, total_remaining: 1, ads_watched_today: 1, ads_left: 2, extra_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString() });
  await settle();
  await waitFor(() => expect(r.getByText(/Usos gratuitos de IA hoy: 0\/5 · \+1 uso extra/)).toBeTruthy());
});

test('si el servidor tarda: «pendiente de verificación» y NINGÚN crédito concedido por el cliente', async () => {
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  await press(r);
  await settle();
  expect(r.getByText(t('errors.ai.credits.ads.delayed'))).toBeTruthy();
  expect(r.getByText('Has utilizado tus 5 usos gratuitos de hoy.')).toBeTruthy();
  expect(r.getByTestId('ai-credits-ad-button').props.accessibilityState?.disabled).toBe(true);   // no se puede repetir mientras haya una pendiente
  // más tarde llega el callback: al releer el saldo aparece solo
  setServer({ extra_remaining: 1, total_remaining: 1, ads_watched_today: 1 });
  await act(async () => { await refreshAiCredits(); });
  expect(r.getByText(/\+1 uso extra/)).toBeTruthy();
});

test('doble toque = una sola sesión de anuncio', async () => {
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  await act(async () => { fireEvent.press(r.getByTestId('ai-credits-ad-button')); fireEvent.press(r.getByTestId('ai-credits-ad-button')); });
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(n.loadRewarded).toHaveBeenCalledTimes(1);
});

test('sin consentimiento NO se pide ningún anuncio; sin anuncios disponibles se dice claramente; cerrar antes de tiempo no da nada', async () => {
  await load();
  n.initAds.mockResolvedValue({ canRequestAds: false, privacyOptionsRequired: true });
  let r = render(<AiCreditsIndicator />, { wrapper });
  await press(r);
  expect(n.loadRewarded).not.toHaveBeenCalled();
  expect(r.getByText(t('errors.ai.credits.ads.consent'))).toBeTruthy();

  resetAdPhase(); n.initAds.mockResolvedValue({ canRequestAds: true, privacyOptionsRequired: false });
  n.loadRewarded.mockRejectedValue(new Error('no_fill'));
  r = render(<AiCreditsIndicator />, { wrapper });
  await press(r);
  expect(r.getAllByText(t('errors.ai.credits.ads.noFill')).length).toBeGreaterThan(0);

  resetAdPhase(); n.loadRewarded.mockResolvedValue({ show: shown }); shown.mockResolvedValue('dismissed');
  r = render(<AiCreditsIndicator />, { wrapper });
  await press(r);
  await settle();
  expect(r.queryByText(t('errors.ai.credits.ads.verifying'))).toBeNull();
  expect(r.queryByText(t('errors.ai.credits.ads.delayed'))).toBeNull();
});

test('si el servidor rechaza preparar el anuncio (tope/sin configurar), la app lo muestra y no abre ningún anuncio', async () => {
  await load();
  prepare.mockResolvedValue({ data: { ok: false, reason: 'not_configured' }, error: null } as never);
  const r = render(<AiCreditsIndicator />, { wrapper });
  await press(r);
  expect(n.initAds).not.toHaveBeenCalled();
  expect(n.loadRewarded).not.toHaveBeenCalled();
  expect(r.getAllByText(t('errors.ai.credits.ads.noFill')).length).toBeGreaterThan(0);
  resetAdPhase();
  prepare.mockResolvedValue({ data: null, error: { message: 'x' } } as never);
  await press(r);
  expect(r.getAllByText(t('errors.ai.credits.ads.error')).length).toBeGreaterThan(0);
});

test('opciones de privacidad de anuncios: si la build es compatible y UMP las exige, incluso con el interruptor global de anuncios apagado', async () => {
  await load();
  n.privacyOptionsRequired.mockResolvedValue(false);
  let r = render(<AdsPrivacyRow />, { wrapper });
  await flush(0);
  expect(r.queryByTestId('ads-privacy-options')).toBeNull();
  n.privacyOptionsRequired.mockResolvedValue(true);
  r = render(<AdsPrivacyRow />, { wrapper });
  await flush(0);
  fireEvent.press(await r.findByTestId('ads-privacy-options'));
  expect(n.showPrivacyOptions).toHaveBeenCalled();
  setServer({ ads_enabled: false, can_watch_ad: false, ad_block_reason: 'ads_disabled' });
  await load();
  r = render(<AdsPrivacyRow />, { wrapper });
  await flush(0);
  expect(await r.findByTestId('ads-privacy-options')).toBeTruthy();   // el interruptor global apagado NO oculta las opciones de privacidad
  n.showPrivacyOptions.mockResolvedValue({ canRequestAds: false, privacyOptionsRequired: false });
  await act(async () => { fireEvent.press(r.getByTestId('ads-privacy-options')); });
  expect(r.queryByTestId('ads-privacy-options')).toBeNull();           // se actualiza al instante con el estado nuevo de UMP
  n.adsSupported.mockReturnValue(false);
  expect(render(<AdsPrivacyRow />, { wrapper }).queryByTestId('ads-privacy-options')).toBeNull();
});

test('SOLO ADULTOS · un menor no ve NADA: ni botón, ni mensaje, ni pregunta de edad, ni siquiera en una build sin anuncios', async () => {
  setServer({ ads_age: 'not_adult', can_watch_ad: false, ad_block_reason: 'age_not_adult' });
  await load();
  let r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText('Has utilizado tus 5 usos gratuitos de hoy.')).toBeTruthy();   // sus usos gratuitos y el aprendizaje, igual que siempre
  for (const id of ['ai-credits-ad-button', 'ai-credits-ad-age', 'ai-credits-ad-unsupported', 'ai-credits-ad-blocked']) expect(r.queryByTestId(id)).toBeNull();
  expect(r.queryByText(/anuncio/i)).toBeNull();
  n.adsSupported.mockReturnValue(false);
  r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.queryByText(/anuncio/i)).toBeNull();
  expect(n.initAds).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
});

test('edad desconocida: no hay botón de anuncio; se ofrece la comprobación neutral y no se pide nada a Google ni al servidor', async () => {
  setServer({ ads_age: 'unknown', can_watch_ad: false, ad_block_reason: 'age_unknown' });
  await load();
  const push = jest.spyOn(router, 'push').mockImplementation(() => {});
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.queryByTestId('ai-credits-ad-button')).toBeNull();
  fireEvent.press(r.getByText(t('errors.ai.credits.ads.age.cta')));
  expect(push).toHaveBeenCalledWith('/ads-age');
  expect(n.initAds).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
  push.mockRestore();
});

test('presupuesto de IA agotado: no se ofrece el anuncio y se explica', async () => {
  setServer({ can_watch_ad: false, ad_block_reason: 'ai_unavailable' });
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.queryByTestId('ai-credits-ad-button')).toBeNull();
  expect(r.getByText(t('errors.ai.credits.ads.unavailable'))).toBeTruthy();
});

test('pantalla de edad neutral: sin valor por defecto, valida el año, no lo conserva y el menor recibe un mensaje neutro', async () => {
  const calls: unknown[] = [];
  g.__rpc = (name, args) => { if (name === 'set_my_age_band') { calls.push(args); return ok({ band: (args as { p_birth_year: number }).p_birth_year > 2010 ? 'not_adult' : 'adult', changed: true }); } return ok(server); };
  const r = renderRouter({ index: () => <Text>INICIO</Text>, 'ads-age': AdsAgeScreen as never }, { initialUrl: '/ads-age', wrapper });
  const input = await r.findByTestId('ads-age-input');
  expect(input.props.value).toBe('');
  expect(r.getByTestId('ads-age-send').props.accessibilityState?.disabled).toBe(true);
  fireEvent.changeText(input, '12ab34');
  expect(r.getByTestId('ads-age-input').props.value).toBe('1234');
  fireEvent.changeText(input, '1850');
  await act(async () => { fireEvent.press(r.getByTestId('ads-age-send')); });
  expect(calls).toHaveLength(0);                                    // año imposible: ni se envía
  expect(r.getByText(t('errors.ai.credits.ads.age.invalid'))).toBeTruthy();
  fireEvent.changeText(r.getByTestId('ads-age-input'), '2015');
  await act(async () => { fireEvent.press(r.getByTestId('ads-age-send')); });
  expect(calls).toEqual([{ p_birth_year: 2015 }]);
  expect(await r.findByTestId('ads-age-result')).toBeTruthy();
  expect(r.getByText(t('errors.ai.credits.ads.age.notAdultDone'))).toBeTruthy();
  expect(JSON.stringify(r.toJSON())).not.toContain('2015');        // el año no queda en pantalla
});

test('panel de eventos del SDK: visible en desarrollo (__DEV__), registra la fase y el resultado de ads-prepare, y se puede borrar', async () => {
  await load();
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByTestId('ads-debug-panel')).toBeTruthy();
  await press(r);
  expect(r.getAllByText(/ads-prepare/).length).toBeGreaterThan(0);
  expect(JSON.stringify(r.toJSON())).not.toContain(PREP.user_ref);   // el seudónimo nunca se muestra
  fireEvent.press(r.getByLabelText(t('errors.ai.credits.ads.debugClear')));
});
