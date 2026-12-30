/// <reference types="jest" />
// Tests de interfaz · reportes de testers (RPC simulada).
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Linking, Text } from 'react-native';
import FeedbackScreen from '@/app/(app)/feedback';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const Home = () => <Text>INICIO</Text>;
const g = global as unknown as { __rpc?: (fn: string, args: Record<string, unknown>) => Promise<unknown> };
const open = (q = '') => renderRouter({ index: Home, feedback: FeedbackScreen as never }, { initialUrl: `/feedback${q}`, wrapper });
beforeEach(() => { g.__rpc = undefined; jest.restoreAllMocks(); });

test('envía categoría, comentario y metadatos técnicos (sin datos personales) y confirma', async () => {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  g.__rpc = (fn: string, args: Record<string, unknown>) => { calls.push({ fn, args }); return Promise.resolve({ data: { ok: true, id: 1 }, error: null }); };
  open('?screen=listening/[id]&item=ls-a2-gare&level=A2&category=audio');
  expect(await screen.findByTestId('feedback-meta')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('feedback-input'), 'No suena en francés');
  await act(async () => { fireEvent.press(screen.getByTestId('feedback-send')); });
  expect(await screen.findByTestId('feedback-sent')).toBeTruthy();
  expect(calls[0].fn).toBe('submit_tester_feedback');
  expect(calls[0].args).toMatchObject({ p_category: 'audio', p_screen: 'listening/[id]', p_item_id: 'ls-a2-gare', p_level: 'A2', p_comment: 'No suena en francés' });
  expect(Object.keys(calls[0].args).sort()).toEqual(['p_app_version', 'p_category', 'p_comment', 'p_item_id', 'p_level', 'p_os_version', 'p_platform', 'p_screen']);
});

test('sin categoría no se puede enviar', async () => {
  open();
  await screen.findByTestId('feedback-send');
  expect(screen.getByTestId('feedback-send').props.accessibilityState.disabled).toBe(true);
  fireEvent.press(screen.getByText(t('preBeta.feedback.cat.image')));
  await waitFor(() => expect(screen.getByTestId('feedback-send').props.accessibilityState.disabled).toBe(false));
});

test('si el servidor falla se avisa y el texto no se pierde; el límite diario tiene su mensaje', async () => {
  g.__rpc = () => Promise.resolve({ data: null, error: { message: 'boom' } });
  open('?category=technical');
  fireEvent.changeText(await screen.findByTestId('feedback-input'), 'Se cierra la app');
  await act(async () => { fireEvent.press(screen.getByTestId('feedback-send')); });
  expect(await screen.findByText(t('preBeta.feedback.unavailable'))).toBeTruthy();
  expect(screen.getByTestId('feedback-input').props.value).toBe('Se cierra la app');
  g.__rpc = () => Promise.resolve({ data: { ok: false, error: 'RATE_LIMITED' }, error: null });
  await act(async () => { fireEvent.press(screen.getByTestId('feedback-send')); });
  expect(await screen.findByText(t('preBeta.feedback.rateLimited'))).toBeTruthy();
});

test('parámetros de ruta maliciosos no llegan al servidor', async () => {
  const calls: Record<string, unknown>[] = [];
  g.__rpc = (_fn: string, args: Record<string, unknown>) => { calls.push(args); return Promise.resolve({ data: { ok: true }, error: null }); };
  open('?screen=%3Cscript%3E&item=a%20b&level=Z9&category=hack');
  await screen.findByTestId('feedback-send');
  fireEvent.press(screen.getByText(t('preBeta.feedback.cat.technical')));
  await act(async () => { fireEvent.press(screen.getByTestId('feedback-send')); });
  await waitFor(() => expect(calls.length).toBe(1));
  expect(calls[0]).toMatchObject({ p_category: 'technical', p_screen: null, p_item_id: null, p_level: null });
  void Linking;
});
