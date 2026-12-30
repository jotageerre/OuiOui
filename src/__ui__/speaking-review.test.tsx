/// <reference types="jest" />
// Tests de interfaz · Parler con transcripción editable y «Mis audios» (sin red, sin IA: todo simulado).
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import AudioDetailScreen from '@/app/(app)/audios/[id]';
import AudiosScreen from '@/app/(app)/audios/index';
import { TranscriptReview } from '@/components/TranscriptReview';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';
import { refreshAiCredits } from '@/lib/ai-credits';

// Arranque en frío (CI, caché de transformación vacía): el primer render compila las rutas dentro del presupuesto del test y
// supera los 5 s por defecto. Límite ampliado solo en este archivo; con la caché caliente tarda unos pocos segundos.
jest.setTimeout(30_000);

type Rpc = (name: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const g = global as unknown as { __rpc?: Rpc };
const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const ok = (data: unknown) => Promise.resolve({ data, error: null });
afterEach(() => { g.__rpc = undefined; });

const credits = { enabled: true, daily_limit: 5, free_used: 2, free_remaining: 3, extra_remaining: 0, total_remaining: 3,
  resets_at: new Date(Date.now() + 3600_000).toISOString(), ads_enabled: false };

function review(over: Partial<React.ComponentProps<typeof TranscriptReview>> = {}) {
  const props = { value: 'je suis alé au marché', original: 'je suis alé au marché', onChange: jest.fn(), onSend: jest.fn(), onRerecord: jest.fn(), ...over };
  return { props, ...render(<TranscriptReview {...props} />, { wrapper }) };
}

test('muestra la transcripción completa, el saldo de usos y las tres acciones; nada se envía hasta pulsar «Enviar para corregir»', async () => {
  g.__rpc = (n) => (n === 'get_my_ai_credits' ? ok(credits) : ok(null));
  await act(async () => { await refreshAiCredits(); });
  const r = review();
  expect(r.getByTestId('transcript-text').props.children).toBe('je suis alé au marché');
  expect(r.getByText('Usos gratuitos de IA hoy: 3/5')).toBeTruthy();
  expect(r.getByText(t('speaking.review.edit'))).toBeTruthy();
  expect(r.getByText(t('speaking.review.rerecord'))).toBeTruthy();
  expect(r.getByText(t('speaking.review.send'))).toBeTruthy();
  expect(r.props.onSend).not.toHaveBeenCalled();
});

test('editar cualquier palabra o signo no envía nada; solo se actualiza el texto', () => {
  const r = review();
  fireEvent.press(r.getByTestId('transcript-edit'));
  const input = r.getByTestId('transcript-input');
  fireEvent.changeText(input, 'Je suis allé au marché.');
  expect(r.props.onChange).toHaveBeenCalledWith('Je suis allé au marché.');
  expect(r.props.onSend).not.toHaveBeenCalled();
  fireEvent.press(r.getByTestId('transcript-edit'));            // terminar de editar
  expect(r.queryByTestId('transcript-input')).toBeNull();
});

test('confirmar llama una sola vez; con el texto vacío no se envía y se avisa', () => {
  const r = review();
  fireEvent.press(r.getByTestId('transcript-send'));
  expect(r.props.onSend).toHaveBeenCalledTimes(1);
  const e = review({ value: '   ' });
  fireEvent.press(e.getByTestId('transcript-send'));
  expect(e.props.onSend).not.toHaveBeenCalled();
  expect(e.getByText(t('speaking.review.emptyText'))).toBeTruthy();
});

test('un error de la evaluación no borra el texto y avisa de que está guardado; «Volver a grabar» funciona', () => {
  const r = review({ value: 'Mi versión', error: 'La IA no está disponible ahora mismo.' });
  expect(r.getByTestId('transcript-text').props.children).toBe('Mi versión');
  expect(r.getByText('La IA no está disponible ahora mismo.')).toBeTruthy();
  expect(r.getByText(t('speaking.review.kept'))).toBeTruthy();
  fireEvent.press(r.getByTestId('transcript-rerecord'));
  expect(r.props.onRerecord).toHaveBeenCalled();
});

test('mientras se evalúa no se puede reenviar (sin cobros duplicados por doble toque)', () => {
  const r = review({ sending: true });
  fireEvent.press(r.getByTestId('transcript-send'));
  expect(r.props.onSend).not.toHaveBeenCalled();
});

test('indica que se ha editado y que la IA corrige texto, no pronunciación', () => {
  const r = review({ value: 'Je suis allé.' });
  expect(r.getByText(new RegExp(t('speaking.review.youEdited')))).toBeTruthy();
  expect(r.getByText(t('speaking.review.textOnly'))).toBeTruthy();
});

const EV = { task_achieved: true, task_feedback_es: 'Buena respuesta', task_completion: 90, grammar: 60, vocabulary: 75, strengths: ['Buen vocabulario'],
  errors: [{ original: 'je suis alé', correction: 'je suis allé', explanation_es: 'Participio de aller', concept: 'passe_compose', error_type: 'spelling' }],
  improved_version: 'Je suis allé au marché hier.', tip_es: 'Revisa el participio' };
const HISTORY = [
  { id: 'a2', kind: 'draft', created_at: '2026-10-30T10:00:00Z', title: 'Parle de ton week-end', level: 'B1', status: 'draft', score: null, prompt_id: 1, node_id: 4, excerpt: 'texto pendiente', edited: false, origin: null },
  { id: 'a1', kind: 'attempt', created_at: '2026-10-29T10:00:00Z', title: 'Présente-toi', level: 'A2', status: 'evaluated', score: 75, prompt_id: 2, node_id: null, excerpt: 'Bonjour, je suis…', edited: true, origin: 'Se présenter' },
];
const open = (name: string, Screen: () => ReactNode, url = `/${name}`) =>
  renderRouter({ index: () => <Text>INICIO</Text>, [name]: Screen as never }, { initialUrl: url, wrapper });

test('«Mis audios»: lista con nivel, título, nota, fecha y actividad; el borrador sale como «sin corregir»', async () => {
  g.__rpc = (n) => (n === 'get_my_audios' ? ok(HISTORY) : ok(null));
  const r = open('audios', AudiosScreen);
  await waitFor(() => expect(r.getByText('Présente-toi')).toBeTruthy());
  expect(r.getByText('75')).toBeTruthy();
  expect(r.getByText(t('speaking.history.pending'))).toBeTruthy();
  expect(r.getByText(/Se présenter/)).toBeTruthy();
  expect(r.getByText(new RegExp(t('speaking.history.edited')))).toBeTruthy();
});

test('«Mis audios» vacío: estado vacío con acceso a Parler', async () => {
  g.__rpc = (n) => (n === 'get_my_audios' ? ok([]) : ok(null));
  const r = open('audios', AudiosScreen);
  await waitFor(() => expect(r.getByText(t('speaking.history.emptyTitle'))).toBeTruthy());
});

test('detalle de un intento antiguo (sin edición): transcripción, nota y corrección completas', async () => {
  const detail = { id: 'old', kind: 'attempt', created_at: '2026-09-01T10:00:00Z', status: 'evaluated', prompt_id: 2, node_id: null, title: 'Présente-toi',
    instruction: 'Preséntate', level: 'A2', origin: null, duration_s: 9, original: 'Bonjour je suis Ana', final: 'Bonjour je suis Ana', edited: false, score: 75, evaluation: EV };
  g.__rpc = (n) => (n === 'get_my_audio' ? ok(detail) : ok(null));
  const r = open('audios/[id]', AudioDetailScreen, '/audios/old');
  await waitFor(() => expect(r.getByText('« Bonjour je suis Ana »')).toBeTruthy());
  expect(r.queryByText(t('speaking.history.final'))).toBeNull();
  expect(r.getByText('Buena respuesta')).toBeTruthy();
  expect(r.getByText(/je suis allé/)).toBeTruthy();
  expect(r.getByText(t('speaking.review.overall'))).toBeTruthy();
});

test('detalle de un intento editado: original del STT y texto enviado por separado', async () => {
  const detail = { id: 'new', kind: 'attempt', created_at: '2026-10-30T10:00:00Z', status: 'evaluated', prompt_id: 2, node_id: 3, title: 'Présente-toi',
    instruction: 'x', level: 'A2', origin: 'Se présenter', duration_s: null, original: 'je suis alé', final: 'Je suis allé.', edited: true, score: 75, evaluation: EV };
  g.__rpc = (n) => (n === 'get_my_audio' ? ok(detail) : ok(null));
  const r = open('audios/[id]', AudioDetailScreen, '/audios/new');
  await waitFor(() => expect(r.getByText('« je suis alé »')).toBeTruthy());
  expect(r.getByText('« Je suis allé. »')).toBeTruthy();
  expect(r.getByText(t('speaking.history.original'))).toBeTruthy();
});

test('el audio de otra persona no existe para mí: «no se ha encontrado» (el servidor devuelve null por RLS)', async () => {
  g.__rpc = (n) => (n === 'get_my_audio' ? ok(null) : ok(null));
  const r = open('audios/[id]', AudioDetailScreen, '/audios/ajeno');
  await waitFor(() => expect(r.getByText(t('speaking.history.notFound'))).toBeTruthy());
});
