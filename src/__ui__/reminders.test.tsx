/// <reference types="jest" />
// Tests de interfaz · Recordatorios con el módulo de notificaciones SIMULADO (entorno simulado, no dispositivo).
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import RemindersScreen from '@/app/(app)/reminders';
import { GameProvider } from '@/context/GameContext';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';

const mockState = {
  permission: { granted: false, status: 'undetermined' as 'undetermined' | 'denied' | 'granted' },
  grantOnRequest: true,
  scheduled: [] as { identifier: string }[],
};
const mockSchedule = jest.fn(async (req: { identifier: string }) => { mockState.scheduled = [...mockState.scheduled.filter((s) => s.identifier !== req.identifier), { identifier: req.identifier }]; return req.identifier; });

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => mockState.permission),
  requestPermissionsAsync: jest.fn(async () => {
    mockState.permission = mockState.grantOnRequest ? { granted: true, status: 'granted' } : { granted: false, status: 'denied' };
    return mockState.permission;
  }),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PRIVATE: 0 },
  SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
  getAllScheduledNotificationsAsync: jest.fn(async () => mockState.scheduled),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => { mockState.scheduled = mockState.scheduled.filter((s) => s.identifier !== id); }),
  scheduleNotificationAsync: (req: { identifier: string }) => mockSchedule(req),
  setNotificationHandler: jest.fn(),
}));

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider><GameProvider userId="u1">{children}</GameProvider></I18nProvider>;
const Home = () => <Text>INICIO</Text>;
const open = () => renderRouter({ index: Home, reminders: RemindersScreen as never }, { initialUrl: '/reminders', wrapper });

beforeEach(() => { mockState.permission = { granted: false, status: 'undetermined' }; mockState.grantOnRequest = true; mockState.scheduled = []; mockSchedule.mockClear(); });

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } }, loading: false }) }));

test('antes de pedir el permiso se explica para qué sirve y no se programa nada', async () => {
  open();
  expect(await screen.findByText(t('preBeta.notif.permTitle'))).toBeTruthy();
  expect(screen.getByText(t('preBeta.notif.permBody'))).toBeTruthy();
  expect(mockSchedule).not.toHaveBeenCalled();
});

test('al activar y conceder el permiso se programan recordatorios, sin duplicados al repetir', async () => {
  open();
  const sw = await screen.findByTestId('notif-enable');
  await act(async () => { fireEvent(sw, 'valueChange', true); });
  await waitFor(() => expect(mockSchedule).toHaveBeenCalled());
  const first = mockState.scheduled.length;
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThanOrEqual(7);
  // cambiar un ajuste reprograma sustituyendo, no acumulando
  await act(async () => { fireEvent.press(screen.getByText(':30')); });
  await waitFor(() => expect(mockSchedule.mock.calls.length).toBeGreaterThan(first));
  expect(mockState.scheduled.length).toBeLessThanOrEqual(7);
  expect(new Set(mockState.scheduled.map((s) => s.identifier)).size).toBe(mockState.scheduled.length);
});

test('permiso denegado: no se activa, no se programa y se ofrece abrir los ajustes del sistema', async () => {
  mockState.grantOnRequest = false;
  open();
  const sw = await screen.findByTestId('notif-enable');
  await act(async () => { fireEvent(sw, 'valueChange', true); });
  expect(await screen.findByText(t('preBeta.notif.permDenied'))).toBeTruthy();
  expect(mockSchedule).not.toHaveBeenCalled();
  expect(screen.getByTestId('notif-enable').props.value).toBe(false);
});

test('mensaje personal: se guarda, aparece en la vista previa solo si se permite mostrarlo (privacidad)', async () => {
  open();
  const input = await screen.findByTestId('notif-draft');
  fireEvent.changeText(input, 'Quiero vivir y trabajar en Francia.');
  fireEvent.press(screen.getByTestId('notif-add'));
  expect(await screen.findByText('Quiero vivir y trabajar en Francia.')).toBeTruthy();
  // por defecto, la vista previa NO contiene el mensaje personal (texto genérico)
  expect(screen.queryByLabelText(/Quiero vivir y trabajar en Francia\. .*Dedica/)).toBeNull();
  await act(async () => { fireEvent(screen.getByTestId('notif-show-personal'), 'valueChange', true); });
  expect(await screen.findByLabelText(/Quiero vivir y trabajar en Francia\./)).toBeTruthy();
});
