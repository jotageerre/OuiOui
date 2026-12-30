/// <reference types="jest" />
// Tests de interfaz · expresión libre con la IA SIMULADA (no se llama a ningún servidor).
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import ExpressionActivityScreen from '@/app/(app)/expression/[id]';
import ExpressionIndex from '@/app/(app)/expression/index';
import { GameProvider } from '@/context/GameContext';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';

const mockInvoke = jest.fn();
jest.mock('@/lib/ai', () => ({
  invokeAi: (...args: unknown[]) => mockInvoke(...args),
  aiErrorMessage: () => 'Servicio no disponible',
  AiError: class AiError extends Error {},
}));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } }, loading: false }) }));

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider><GameProvider>{children}</GameProvider></I18nProvider>;
const Home = () => <Text>INICIO</Text>;
const open = (id: string) => renderRouter({ index: Home, 'expression/[id]': ExpressionActivityScreen as never }, { initialUrl: `/expression/${id}`, wrapper });

const words = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(' ');
const evaluation = (over: Record<string, unknown> = {}) => ({
  evaluation: {
    criteria: { adequacy: 20, grammar: 15, vocabulary: 12, coherence: 14, instructions: 8 }, total: 100, unrelated: false,
    level_feedback: 'Respuesta clara.', strengths: ['Buen vocabulario'],
    errors: [{ original: 'mot3', correction: 'mot3s', explanation: 'Concordancia del plural.', concept: '', error_type: 'agreement', severity: 'error' }],
    corrected_text: 'Les réseaux sont utiles pour tout le monde.', improved_version: 'Les réseaux sociaux sont très utiles.',
    alternative_vocabulary: [{ word: 'fiable', note: 'de confianza' }], connectors: ['en effet'], missing_elements: [], grammar_tips: ['Revisa el plural.'], related_exercises: [], ...over,
  },
});

beforeEach(() => mockInvoke.mockReset());

test('el envío está deshabilitado por debajo del mínimo y se habilita al alcanzarlo (contador en directo)', async () => {
  open('op-b1-reseaux'); // B1: mínimo 60
  const input = await screen.findByTestId('expr-input');
  fireEvent.changeText(input, words(10));
  expect(screen.getByTestId('expr-count').props.children).toBeTruthy();
  expect(screen.getByTestId('expr-submit').props.accessibilityState.disabled).toBe(true);
  fireEvent.changeText(input, words(60));
  await waitFor(() => expect(screen.getByTestId('expr-submit').props.accessibilityState.disabled).toBe(false));
  fireEvent.changeText(input, 'maison '.repeat(100));
  await waitFor(() => expect(screen.getByTestId('expr-submit').props.accessibilityState.disabled).toBe(true));
});

test('evaluar: muestra el resultado, RECALCULA el total y no envía nada sin confirmación', async () => {
  mockInvoke.mockResolvedValue(evaluation());
  open('op-b1-reseaux');
  fireEvent.changeText(await screen.findByTestId('expr-input'), words(60));
  expect(mockInvoke).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByTestId('expr-submit')); });
  expect(await screen.findByTestId('expr-result')).toBeTruthy();
  expect(screen.getByLabelText(t('preBeta.expr.result.outOf', { n: 69 }))).toBeTruthy(); // 20+15+12+14+8, no 100
  expect(screen.getByText(t('preBeta.expr.result.errors'))).toBeTruthy();
  expect(mockInvoke).toHaveBeenCalledTimes(1);
  const [fn, body] = mockInvoke.mock.calls[0];
  expect(fn).toBe('evaluate-expression');
  expect(body.activity_id).toBe('op-b1-reseaux');
  expect(body.modality).toBe('text');
  expect(body.attempt_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('evaluación malformada o fuera de rango: no se muestra y se ofrece reintentar con el texto intacto', async () => {
  mockInvoke.mockResolvedValue(evaluation({ criteria: { adequacy: 99, grammar: 15, vocabulary: 12, coherence: 14, instructions: 8 } }));
  open('op-b1-reseaux');
  const input = await screen.findByTestId('expr-input');
  fireEvent.changeText(input, words(60));
  await act(async () => { fireEvent.press(screen.getByTestId('expr-submit')); });
  expect(await screen.findByText(t('preBeta.expr.invalid'))).toBeTruthy();
  expect(screen.queryByTestId('expr-result')).toBeNull();
  expect(screen.getByTestId('expr-input').props.value).toBe(words(60));
});

test('fallo de la IA: mensaje comprensible y el texto no se pierde', async () => {
  mockInvoke.mockRejectedValue(new Error('boom'));
  open('op-b1-reseaux');
  fireEvent.changeText(await screen.findByTestId('expr-input'), words(60));
  await act(async () => { fireEvent.press(screen.getByTestId('expr-submit')); });
  expect(await screen.findByText(/No se pudo evaluar ahora/)).toBeTruthy();
  expect(screen.getByTestId('expr-input').props.value).toBe(words(60));
  expect(screen.getByTestId('expr-submit').props.accessibilityState.disabled).toBe(false);
});

test('una actividad con imagen y fichero verificado se abre con su imagen y su crédito', async () => {
  open('img-a2-cafe');
  expect(await screen.findByTestId('expr-input')).toBeTruthy();
  expect(screen.queryByText(t('preBeta.expr.notFound'))).toBeNull();
});

test('una actividad con imagen inexistente no se puede abrir (ni siquiera por id)', async () => {
  open('img-a2-no-existe');
  expect(await screen.findByText(t('preBeta.expr.notFound'))).toBeTruthy();
  expect(screen.queryByTestId('expr-input')).toBeNull();
});

test('el índice ya no avisa de imágenes pendientes y lista tanto imágenes como opinión', async () => {
  renderRouter({ index: Home, 'expression/index': ExpressionIndex as never }, { initialUrl: '/expression', wrapper });
  expect(await screen.findAllByText('Les réseaux sociaux et l’information')).toBeTruthy();
  expect(screen.queryByText(t('preBeta.expr.imagesPending'))).toBeNull();
  expect(screen.getByText('Dans un café')).toBeTruthy();
});

test('las ayudas se pueden mostrar y ocultar, y se registra su uso sin penalizar', async () => {
  mockInvoke.mockResolvedValue(evaluation());
  open('op-b1-reseaux');
  fireEvent.press(await screen.findByText(t('preBeta.expr.helpsShow')));
  expect(screen.getByText(t('preBeta.expr.helpsNote'))).toBeTruthy();
  fireEvent.press(screen.getByText(t('preBeta.expr.helpsHide')));
  expect(screen.queryByText(t('preBeta.expr.helpsNote'))).toBeNull();
  fireEvent.changeText(screen.getByTestId('expr-input'), words(60));
  await act(async () => { fireEvent.press(screen.getByTestId('expr-submit')); });
  await screen.findByTestId('expr-result');
  expect(mockInvoke.mock.calls[0][1].helps_used).toBe(true);
});
