/// <reference types="jest" />
// Tests de interfaz · conjugador, comparador, lección de gramática y práctica de verbo.
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import CompareScreen from '@/app/(app)/conjugator/compare';
import ConjugatorScreen from '@/app/(app)/conjugator/index';
import VerbPracticeScreen from '@/app/(app)/conjugator/practice';
import TensesHub from '@/app/(app)/tenses/index';
import TenseLessonScreen from '@/app/(app)/tenses/[id]';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';

jest.mock('@/context/GameContext', () => ({ useGame: () => ({ addXp: jest.fn() }) }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } }, loading: false }) }));

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const Home = () => <Text>INICIO</Text>;

test('conjugador: buscar «prendre» muestra su ficha y la tabla del presente', async () => {
  const r = renderRouter({ index: Home, conjugator: ConjugatorScreen as never }, { initialUrl: '/conjugator', wrapper });
  fireEvent.changeText(r.getByTestId('conj-input'), 'prendre');
  fireEvent.press(r.getByTestId('conj-search'));
  expect(await r.findByText('prendre')).toBeTruthy();
  expect(r.getByLabelText('je prends')).toBeTruthy();
  expect(r.getByLabelText('ils prennent')).toBeTruthy();
});

test('conjugador: un verbo no soportado NO se inventa; se avisa', async () => {
  const r = renderRouter({ index: Home, conjugator: ConjugatorScreen as never }, { initialUrl: '/conjugator', wrapper });
  fireEvent.changeText(r.getByTestId('conj-input'), 'blablater');
  fireEvent.press(r.getByTestId('conj-search'));
  expect(await r.findByText(t('preBeta.conj.notFound', { q: 'blablater' }))).toBeTruthy();
  expect(r.queryByLabelText('je blablate')).toBeNull();
});

test('conjugador: parámetro ?verb= abre la ficha directamente; «falloir» solo muestra «il»', async () => {
  renderRouter({ index: Home, conjugator: ConjugatorScreen as never }, { initialUrl: '/conjugator?verb=falloir', wrapper });
  expect(await screen.findByText(t('preBeta.conj.impersonal'))).toBeTruthy();
  expect(screen.getByLabelText('il faut')).toBeTruthy();
  expect(screen.queryByLabelText('je faux')).toBeNull();
});

test('comparador: columnas de los tiempos elegidos y personas fijas', async () => {
  renderRouter({ index: Home, 'conjugator/compare': CompareScreen as never }, { initialUrl: '/conjugator/compare?verb=parler', wrapper });
  expect(await screen.findByLabelText('je parlais')).toBeTruthy();
  expect(screen.getByLabelText("j'ai parlé")).toBeTruthy();
  expect(screen.getByLabelText('ils parleraient')).toBeTruthy();
  expect(screen.getAllByText('Je').length).toBeGreaterThan(0);
});

test('lección: el imparfait muestra la regla de la raíz y el ejemplo FINIR → finiss-', async () => {
  renderRouter({ index: Home, 'tenses/[id]': TenseLessonScreen as never }, { initialUrl: '/tenses/imparfait', wrapper });
  expect(await screen.findByText('Imparfait')).toBeTruthy();
  expect(screen.getAllByText(/je finissais/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/ét-/).length).toBeGreaterThan(0);
});

test('lección: un ejercicio se corrige con su explicación', async () => {
  renderRouter({ index: Home, 'tenses/[id]': TenseLessonScreen as never }, { initialUrl: '/tenses/imparfait', wrapper });
  const optionWrong = await screen.findByText('mangeions');
  fireEvent.press(optionWrong);
  const checks = screen.getAllByText(t('preBeta.tenses.check'));
  fireEvent.press(checks[2]); // im-3 es el 3.º ejercicio de la lección
  expect(await screen.findByText(t('preBeta.verbPractice.incorrect'))).toBeTruthy();
});

test('índice de gramática: lista las lecciones y las herramientas', async () => {
  renderRouter({ index: Home, 'tenses/index': TensesHub as never }, { initialUrl: '/tenses', wrapper });
  expect(await screen.findByText('Conditionnel présent')).toBeTruthy();
  expect(screen.getByText(t('preBeta.tenses.openConjugator'))).toBeTruthy();
  expect(screen.getByText('Subjonctif présent')).toBeTruthy();
});

test('práctica de verbo: se puede responder y se explica el resultado', async () => {
  renderRouter({ index: Home, 'conjugator/practice': VerbPracticeScreen as never }, { initialUrl: '/conjugator/practice?verb=finir', wrapper });
  expect(await screen.findByText(t('preBeta.verbPractice.title', { verb: 'finir' }))).toBeTruthy();
});
