/// <reference types="jest" />
// Tests de interfaz · pantallas: formularios con errores, fallos del servidor y sin conexión, límite de intentos,
// carga, estados vacíos (favoritos y carnet), micrófono denegado, versión visible y etiquetas de botones-icono.
import { act, fireEvent, renderRouter, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { ActivityIndicator, Alert, Linking, Text } from 'react-native';
import CarnetScreen from '@/app/(app)/carnet';
import FavoritesScreen from '@/app/(app)/favorites';
import HelpScreen from '@/app/(app)/help';
import LoginScreen from '@/app/(auth)/login';
import RegisterScreen from '@/app/(auth)/register';
import LegalScreen from '@/app/legal';
import { MicDenied } from '@/components/MicDenied';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';
import * as analytics from '@/lib/analytics';
import { ensureMicrophone } from '@/lib/mic';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Arranque en frío (CI, caché de transformación vacía): el primer render compila las rutas dentro del presupuesto del test y
// supera los 5 s por defecto. Límite ampliado solo en este archivo; con la caché caliente tarda unos pocos segundos.
jest.setTimeout(30_000);

type Rpc = (name: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const g = global as unknown as { __rpc?: Rpc; __signIn?: (...a: unknown[]) => Promise<unknown>; __signUp?: (...a: unknown[]) => Promise<unknown> };
const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const Home = () => <Text>INICIO</Text>;
const ok = (data: unknown) => Promise.resolve({ data, error: null });
const fail = (message: string) => Promise.resolve({ data: null, error: { message } });

beforeEach(() => { jest.spyOn(analytics, 'track').mockImplementation(() => {}); });
afterEach(() => { g.__rpc = undefined; g.__signIn = undefined; g.__signUp = undefined; jest.restoreAllMocks(); });

const open = (name: string, Screen: () => ReactNode) =>
  renderRouter({ index: Home, [name]: Screen as never }, { initialUrl: `/${name}`, wrapper });

test('3 · formularios obligatorios: registro marca cada campo inválido y no envía; carnet exige la frase', async () => {
  const signUp = jest.fn();
  g.__signUp = signUp;
  const r = open('register', RegisterScreen);
  fireEvent.changeText(r.getByLabelText(t('auth.username')), 'a');
  fireEvent.changeText(r.getByLabelText(t('auth.email')), 'no-es-un-email');
  fireEvent.changeText(r.getByLabelText(t('auth.newPassword')), '123');
  fireEvent.press(r.getByText(t('auth.createAccount')));
  expect(await r.findByText(t('errors.auth.usernameShort'))).toBeTruthy();
  expect(r.getByText(t('errors.auth.emailInvalid'))).toBeTruthy();
  expect(r.getByText(t('errors.auth.passwordShort'))).toBeTruthy();
  expect(signUp).not.toHaveBeenCalled();
  r.unmount();

  g.__rpc = (name) => ok(name === 'get_notebook' ? [] : null);
  const c = open('carnet', CarnetScreen);
  fireEvent.press(await c.findByText(t('personal.carnet.add')));
  fireEvent.press(c.getByTestId('carnet-save'));
  expect(await c.findByText(t('forms.carnetRequired'))).toBeTruthy();
});

test('4 · error del servidor → mensaje comprensible (sin texto técnico) y Reintentar recupera', async () => {
  let calls = 0;
  g.__rpc = (name) => (name === 'get_notebook' ? (++calls === 1 ? fail('upstream 503 Service Unavailable') : ok([])) : ok(null));
  const r = open('carnet', CarnetScreen);
  expect(await r.findByText(t('errors.load.server'))).toBeTruthy();
  expect(r.queryByText(/503|upstream/)).toBeNull();
  fireEvent.press(r.getByTestId('load-retry'));
  expect(await r.findByText(t('personal.carnet.empty'))).toBeTruthy();
});

test('16 · sin conexión → «sin conexión» (no un estado vacío falso)', async () => {
  g.__rpc = () => fail('TypeError: Network request failed');
  const r = open('favorites', FavoritesScreen);
  expect(await r.findByText(t('errors.load.offline'))).toBeTruthy();
  expect(r.queryByText(t('personal.favorites.empty'))).toBeNull();
});

test('5 · límite de intentos en el login: aviso con los segundos del servidor y botón bloqueado', async () => {
  g.__signIn = () => Promise.resolve({ data: { session: null }, error: Object.assign(new Error('For security purposes, you can only request this after 12 seconds.'), { status: 429, name: 'AuthApiError' }) });
  const r = open('login', LoginScreen);
  fireEvent.changeText(r.getByLabelText(t('auth.email')), 'alumno@example.com');
  fireEvent.changeText(r.getByLabelText(t('auth.password')), 'Secreto123');
  fireEvent.press(r.getByText(t('auth.login')));
  expect(await r.findByText(t('auth.waitSeconds', { s: '12' }))).toBeTruthy();
  expect(r.getByText(t('errors.auth.rateLimitedIn', { s: '12' }))).toBeTruthy();
  const call = (analytics.track as jest.Mock).mock.calls.find((c) => c[0] === 'auth_error');
  expect(call?.[1]).toEqual({ action: 'login', kind: 'rate_limited' });
  expect(JSON.stringify(call)).not.toContain('alumno@example.com');
});

test('6 · cargando: mientras el servidor no responde se ve un indicador (no una pantalla vacía)', async () => {
  g.__rpc = () => new Promise(() => {});
  const r = open('favorites', FavoritesScreen);
  await waitFor(() => expect(r.UNSAFE_queryAllByType(ActivityIndicator).length).toBeGreaterThan(0));
  expect(r.queryByText(t('personal.favorites.empty'))).toBeNull();
});

test('7 + 12 · favoritos vacío → estado vacío con explicación', async () => {
  g.__rpc = (name) => ok(name === 'get_favorites' ? [] : null);
  const r = open('favorites', FavoritesScreen);
  expect(await r.findByText(t('personal.favorites.empty'))).toBeTruthy();
});

test('13 · carnet vacío → estado vacío con ejemplo y botón para añadir', async () => {
  g.__rpc = (name) => ok(name === 'get_notebook' ? [] : null);
  const r = open('carnet', CarnetScreen);
  expect(await r.findByText(t('personal.carnet.empty'))).toBeTruthy();
  expect(r.getByText(t('personal.carnet.add'))).toBeTruthy();
});

test('18 · micrófono: aviso de voz UNA vez; denegado → explicación, «Abrir ajustes» y alternativa', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.[1]?.onPress?.(); });
  (requestRecordingPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false });
  expect(await ensureMicrophone()).toBe('denied');
  expect(await ensureMicrophone()).toBe('denied');
  expect(alert).toHaveBeenCalledTimes(1);                      // no se repite en cada grabación
  expect(alert.mock.calls[0][0]).toBe(t('voice.noticeTitle'));

  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  const r = renderRouter({ index: () => <MicDenied alternative="conversation" /> }, { wrapper });
  expect(await r.findByText(t('mic.deniedTitle'))).toBeTruthy();
  expect(r.getByText(t('mic.alternativeConversation'))).toBeTruthy();
  fireEvent.press(r.getByTestId('mic-open-settings'));
  expect(settings).toHaveBeenCalled();
});

test('18b · si el alumno pulsa «Ahora no» en el aviso, no se pide el permiso', async () => {
  await AsyncStorage.clear();                                   // alumno nuevo: aún no ha visto el aviso
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.[0]?.onPress?.(); });
  (requestRecordingPermissionsAsync as jest.Mock).mockClear();
  expect(await ensureMicrophone()).toBe('cancelled');
  expect(requestRecordingPermissionsAsync).not.toHaveBeenCalled();
});

test('19 · Ayuda muestra la versión real de la app y el email pendiente (no inventado)', async () => {
  const r = open('help', HelpScreen);
  const version = Constants.expoConfig?.version ?? '—';
  expect((await r.findByTestId('app-version')).props.children).toContain(version);
  expect(r.getByTestId('support-email-pending')).toBeTruthy();
});

test('20 · acciones solo con icono tienen etiqueta (volver en Legal)', async () => {
  const r = renderRouter({ index: Home, legal: LegalScreen }, { initialUrl: '/legal?doc=privacy', wrapper });
  expect(await r.findByLabelText(t('common.back'))).toBeTruthy();
  await act(async () => {});
});

test('14 · confirmación de éxito: guardar una frase del carnet muestra «Frase guardada»', async () => {
  const saved: unknown[] = [];
  g.__rpc = (name, args) => {
    if (name === 'save_notebook_entry') { saved.push(args); return ok({ id: 1 }); }
    return ok(name === 'get_notebook' ? [] : null);
  };
  const r = open('carnet', CarnetScreen);
  fireEvent.press(await r.findByText(t('personal.carnet.add')));
  fireEvent.changeText(r.getByLabelText(t('personal.carnet.textFr')), "J'aimerais un café.");
  fireEvent.press(r.getByTestId('carnet-save'));
  expect(await r.findByText(t('forms.carnetSaved'))).toBeTruthy();
  expect(saved).toHaveLength(1);
});

test('N · acción destructiva: borrar una frase del carnet pide confirmación y no borra sin ella', async () => {
  const entry = { id: 7, text_fr: 'Phrase à garder.', translation: null, note: null, in_review: false, created_at: '2026-10-01', updated_at: '2026-10-01' };
  const deleted: unknown[] = [];
  g.__rpc = (name, args) => {
    if (name === 'delete_notebook_entry') { deleted.push(args); return ok(null); }
    return ok(name === 'get_notebook' ? [entry] : null);
  };
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});   // el alumno no confirma
  const r = open('carnet', CarnetScreen);
  fireEvent.press(await r.findByText(t('personal.carnet.delete')));
  expect(alert).toHaveBeenCalledWith(t('personal.carnet.deleteTitle'), t('personal.carnet.deleteBody'), expect.any(Array));
  expect(deleted).toHaveLength(0);
});
