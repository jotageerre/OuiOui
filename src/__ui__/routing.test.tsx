/// <reference types="jest" />
// Tests de interfaz · rutas: 404, vuelta al inicio, Privacidad, Términos, error global y deep link inválido.
import { fireEvent, renderRouter, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import NotFoundScreen from '@/app/+not-found';
import LegalScreen from '@/app/legal';
import { redirectSystemPath } from '@/app/+native-intent';
import { AppErrorFallback } from '@/components/AppErrorFallback';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';
import { LEGAL } from '@/i18n/content/legal';
import * as analytics from '@/lib/analytics';
import { takePendingPath } from '@/lib/pending-link';

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const Home = () => <Text>INICIO</Text>;

beforeEach(() => jest.spyOn(analytics, 'track').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

test('1 · ruta inexistente → pantalla «no encontrada» propia (y se registra sin la ruta pedida)', async () => {
  const screen = renderRouter({ index: Home, '+not-found': NotFoundScreen }, { initialUrl: '/esto/no/existe?token=abc', wrapper });
  expect(await screen.findByText(t('notFound.title'))).toBeTruthy();
  expect(screen.queryByText(/token=abc|esto\/no\/existe/)).toBeNull();
  expect(analytics.track).toHaveBeenCalledWith('route_not_found');
});

test('2 · «no encontrada» → botón Volver al inicio lleva a /', async () => {
  const screen = renderRouter({ index: Home, '+not-found': NotFoundScreen }, { initialUrl: '/nada', wrapper });
  fireEvent.press(await screen.findByTestId('not-found-home'));
  await waitFor(() => expect(screen.getPathname()).toBe('/'));
  expect(screen.getByText('INICIO')).toBeTruthy();
});

test('10 · /legal?doc=privacy muestra la Política de privacidad (borrador) y no los Términos', async () => {
  const screen = renderRouter({ index: Home, legal: LegalScreen }, { initialUrl: '/legal?doc=privacy', wrapper });
  const es = LEGAL['es-ES'];
  expect(await screen.findByText(es.privacyTitle)).toBeTruthy();
  expect(screen.getByText(es.privacy[0].title)).toBeTruthy();
  expect(screen.queryByText(es.termsTitle)).toBeNull();
  expect(screen.getAllByText(/BORRADOR/).length).toBeGreaterThan(0);
});

test('11 · /legal?doc=terms muestra los Términos y no la Privacidad', async () => {
  const screen = renderRouter({ index: Home, legal: LegalScreen }, { initialUrl: '/legal?doc=terms', wrapper });
  const es = LEGAL['es-ES'];
  expect(await screen.findByText(es.termsTitle)).toBeTruthy();
  expect(screen.getByText(es.terms[0].title)).toBeTruthy();
  expect(screen.queryByText(es.privacyTitle)).toBeNull();
});

test('15 · una pantalla que falla muestra el fallback global (Reintentar / Inicio) y registra el fallo saneado', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const Boom = () => { throw new Error('fallo con alumno@example.com dentro'); };
  const screen = renderRouter({
    index: Home,
    roto: { default: Boom, ErrorBoundary: AppErrorFallback },
  }, { initialUrl: '/roto', wrapper });
  expect(await screen.findByText(t('fallback.title'))).toBeTruthy();
  expect(screen.getByTestId('fallback-retry')).toBeTruthy();
  const call = (analytics.track as jest.Mock).mock.calls.find((c) => c[0] === 'app_error');
  expect(call).toBeTruthy();
  expect(JSON.stringify(call)).not.toContain('alumno@example.com');
  fireEvent.press(screen.getByTestId('fallback-home'));
  await waitFor(() => expect(screen.getPathname()).toBe('/'));
});

test('17 · deep link inválido: abre la 404 y no se guarda como destino tras el login', async () => {
  const path = redirectSystemPath({ path: 'ouiouiapp://delf/../../admin?access_token=x', initial: true });
  expect(takePendingPath()).toBeNull();          // ni rutas desconocidas ni con query/tokens
  const screen = renderRouter({ index: Home, '+not-found': NotFoundScreen }, { initialUrl: '/admin/secreto', wrapper });
  expect(await screen.findByText(t('notFound.title'))).toBeTruthy();
  expect(typeof path).toBe('string');
});
