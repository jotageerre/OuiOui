/// <reference types="jest" />
// Tests de interfaz · Cartes express (modo escrito; la voz nativa no existe en Jest/Expo Go y se prueba como lógica pura).
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Alert, Text } from 'react-native';
import CartesScreen from '@/app/(app)/cartes';
import { CARTES_BANK } from '@/content/cartes-bank';
import { GameProvider } from '@/context/GameContext';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider><GameProvider>{children}</GameProvider></I18nProvider>;
const Home = () => <Text>INICIO</Text>;

function open() {
  return renderRouter({ index: Home, cartes: CartesScreen as never }, { initialUrl: '/cartes', wrapper });
}

/** La tarjeta que muestra la pantalla (se busca por su texto en español, que es único en el banco). */
function currentCard() {
  const card = CARTES_BANK.find((c) => screen.queryByText(c.es));
  if (!card) throw new Error('no hay tarjeta visible');
  return card;
}

async function start() {
  const r = open();
  fireEvent.press(await r.findByTestId('cartes-start'));
  await r.findByTestId('cartes-input');
  return r;
}

test('preparación: sin voz nativa (Expo Go/Jest) solo se ofrece escribir y se puede empezar', async () => {
  const r = open();
  expect(await r.findByText(t('preBeta.cartes.title'))).toBeTruthy();
  expect(r.getByText(t('preBeta.cartes.voiceUnavailable'))).toBeTruthy();
  expect(r.getByTestId('cartes-start')).toBeTruthy();
});

test('acierto elimina la tarjeta (quedan N−1); fallo la devuelve a la cola (siguen N) y muestra la solución', async () => {
  const r = await start();
  const total = 10;
  expect(r.getByText(t('preBeta.cartes.remaining', { count: total }))).toBeTruthy();

  const first = currentCard();
  fireEvent.changeText(r.getByTestId('cartes-input'), first.fr);
  fireEvent.press(r.getByTestId('cartes-check'));
  expect(await r.findByText(t('preBeta.cartes.remaining', { count: total - 1 }))).toBeTruthy();

  const second = currentCard();
  expect(second.id).not.toBe(first.id);
  fireEvent.changeText(r.getByTestId('cartes-input'), 'respuesta totalmente incorrecta');
  fireEvent.press(r.getByTestId('cartes-check'));
  expect(await r.findByText(t('preBeta.cartes.feedback.incorrect', { answer: second.fr }))).toBeTruthy();
  expect(r.getByText(t('preBeta.cartes.remaining', { count: total - 1 }))).toBeTruthy();
  // la fallada no se repite de inmediato
  expect(currentCard().id).not.toBe(second.id);
});

test('una alternativa verificada también elimina la tarjeta', async () => {
  const r = await start();
  const c = currentCard();
  const alt = c.alternatives?.[0] ?? c.fr;
  fireEvent.changeText(r.getByTestId('cartes-input'), alt);
  fireEvent.press(r.getByTestId('cartes-check'));
  expect(await r.findByText(t('preBeta.cartes.remaining', { count: 9 }))).toBeTruthy();
});

test('terminar antes pide confirmación y muestra «sesión guardada (incompleta)», no «completada»', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    buttons?.find((b) => b.style === 'destructive')?.onPress?.();
  });
  const r = await start();
  fireEvent.press(r.getByText(t('preBeta.cartes.end')));
  expect(alert).toHaveBeenCalled();
  expect(await r.findByText(t('preBeta.cartes.results.titleEarly'))).toBeTruthy();
  expect(r.queryByText(t('preBeta.cartes.results.title'))).toBeNull();
  alert.mockRestore();
});

test('pausar muestra el aviso de micrófono apagado y oculta la tarjeta', async () => {
  const r = await start();
  const c = currentCard();
  await act(async () => { fireEvent.press(r.getByText(t('preBeta.cartes.pause'))); });
  expect(await r.findByText(t('preBeta.cartes.paused'))).toBeTruthy();
  expect(r.queryByText(c.es)).toBeNull();
  await act(async () => { fireEvent.press(r.getByText(t('preBeta.cartes.resume'))); });
  expect(await r.findByText(c.es)).toBeTruthy();
});
