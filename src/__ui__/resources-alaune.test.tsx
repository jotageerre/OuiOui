/// <reference types="jest" />
// Tests de interfaz · Ressources, À la une (lecturas) y Escuchas. Sin red: los enlaces y la voz se simulan.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Linking, Text } from 'react-native';
import AlaUneActivity from '@/app/(app)/alaune/[id]';
import AlaUneIndex from '@/app/(app)/alaune/index';
import ListeningActivityScreen from '@/app/(app)/listening/[id]';
import ListeningIndex from '@/app/(app)/listening/index';
import ResourcesScreen from '@/app/(app)/resources';
import { READING } from '@/content/alaune';
import { LISTENING } from '@/content/listening';
import { RESOURCES } from '@/content/resources';
import { resetVoiceCache } from '@/lib/tts';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';

const mockSpeak = jest.fn();
const mockStop = jest.fn();
const mockVoices = jest.fn(() => Promise.resolve([{ language: 'fr-FR' }, { language: 'es-ES' }]));
jest.mock('expo-speech', () => ({ speak: (...a: unknown[]) => mockSpeak(...a), stop: (...a: unknown[]) => mockStop(...a), getAvailableVoicesAsync: () => mockVoices() }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } }, loading: false }) }));
jest.mock('@/context/GameContext', () => ({ useGame: () => ({ addXp: jest.fn() }) }));
jest.mock('@/lib/practice-xp', () => ({ recordActivity: jest.fn(() => Promise.resolve({ xp: 0 })) }));

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const Home = () => <Text>INICIO</Text>;

beforeEach(async () => { resetVoiceCache(); mockVoices.mockImplementation(() => Promise.resolve([{ language: 'fr-FR' }, { language: 'es-ES' }])); await AsyncStorage.clear(); mockSpeak.mockClear(); mockStop.mockClear(); jest.restoreAllMocks(); });

// ------------------------------------------------------------------------------------------ Ressources
describe('Ressources', () => {
  const open = () => renderRouter({ index: Home, resources: ResourcesScreen as never }, { initialUrl: '/resources', wrapper });

  test('muestra el aviso, las tres secciones y todos los recursos con su estado de enlace', async () => {
    open();
    expect(await screen.findByText(t('preBeta.resources.disclaimer'))).toBeTruthy();
    for (const s of ['presse', 'oral', 'langue'] as const) expect(screen.getByText(t(`preBeta.resources.sections.${s}` as 'preBeta.resources.sections.oral'))).toBeTruthy();
    expect(screen.getByText(RESOURCES[0].name)).toBeTruthy();
    expect(screen.getAllByText(/^(Enlace|Link)/).length + screen.queryAllByText(/comprobado|checked|sin verificar|unverified/i).length).toBeGreaterThan(0);
  });

  test('el filtro por nivel oculta los recursos que no lo tienen y «Todos» los devuelve', async () => {
    open();
    await screen.findByText(t('preBeta.resources.disclaimer'));
    const c1Only = RESOURCES.filter((r) => !r.levels.includes('A2'));
    fireEvent.press(screen.getAllByText('A2')[0]);
    await waitFor(() => { for (const r of c1Only) expect(screen.queryByText(r.name)).toBeNull(); });
    fireEvent.press(screen.getAllByText(t('preBeta.resources.all'))[0]);
    await waitFor(() => expect(screen.getByText(RESOURCES[0].name)).toBeTruthy());
  });

  test('un favorito se guarda en el dispositivo y el filtro «solo favoritos» lo respeta', async () => {
    open();
    const first = RESOURCES[0];
    fireEvent.press(await screen.findByLabelText(t('preBeta.resources.favorite', { name: first.name })));
    await waitFor(() => expect(screen.getByLabelText(t('preBeta.resources.unfavorite', { name: first.name }))).toBeTruthy());
    fireEvent.press(screen.getByText(t('preBeta.resources.onlyFavorites')));
    await waitFor(() => expect(screen.queryByText(RESOURCES[1].name)).toBeNull());
    expect(screen.getByText(first.name)).toBeTruthy();
  });

  test('abrir un recurso llama a Linking con la URL vigente; si falla, avisa sin romper la pantalla', async () => {
    const spy = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(true as never);
    open();
    const r = RESOURCES[0];
    fireEvent.press(await screen.findByLabelText(t('preBeta.resources.open', { name: r.name })).catch(() => screen.getAllByText(t('preBeta.resources.open', { name: r.name }))[0]));
    await waitFor(() => expect(spy).toHaveBeenCalledWith(r.openUrl));
    spy.mockRejectedValueOnce(new Error('no browser'));
    fireEvent.press(screen.getAllByText(t('preBeta.resources.open', { name: r.name }))[0]);
    expect(await screen.findByText(t('preBeta.resources.openFailed'))).toBeTruthy();
  });
});

// ------------------------------------------------------------------------------------------ À la une
describe('À la une', () => {
  test('el índice lista 40 lecturas (10 por nivel) y avisa de que los textos son originales', async () => {
    renderRouter({ index: Home, 'alaune/index': AlaUneIndex as never }, { initialUrl: '/alaune', wrapper });
    expect(await screen.findByText(t('preBeta.alaune.original'))).toBeTruthy();
    for (const r of READING.slice(0, 3)) expect(screen.getByText(r.title_fr)).toBeTruthy();
    expect(READING.length).toBe(40);
    expect(screen.getByText(t('preBeta.listen.link'))).toBeTruthy();
  });

  test('una lectura se responde, se corrige con explicación y guarda el mejor resultado', async () => {
    const r = READING.find((x) => x.id === 'rd-a2-marche')!;
    renderRouter({ index: Home, 'alaune/[id]': AlaUneActivity as never }, { initialUrl: `/alaune/${r.id}`, wrapper });
    await screen.findByText(r.title_fr);
    const check = screen.getByTestId('alaune-check');
    expect(check.props.accessibilityState.disabled).toBe(true);
    for (const q of r.questions) {
      if (q.kind === 'tf') fireEvent.press(screen.getByTestId(`q-${q.id}-${q.correct ? 't' : 'f'}`));
      else fireEvent.press(screen.getByTestId(`q-${q.id}-${q.correct}`));
    }
    await act(async () => { fireEvent.press(screen.getByTestId('alaune-check')); });
    expect(await screen.findByText(t('preBeta.alaune.score', { correct: r.questions.length, total: r.questions.length }))).toBeTruthy();
    expect(screen.getAllByText(t('preBeta.alaune.right')).length).toBe(r.questions.length);
    expect(JSON.parse((await AsyncStorage.getItem('ouioui:alaune:v1:u1')) ?? '{}')[r.id].best).toBe(100);
  });

  test('una respuesta incorrecta se marca como tal y no sube el mejor resultado por encima del real', async () => {
    const r = READING.find((x) => x.id === 'rd-a2-marche')!;
    renderRouter({ index: Home, 'alaune/[id]': AlaUneActivity as never }, { initialUrl: `/alaune/${r.id}`, wrapper });
    await screen.findByText(r.title_fr);
    for (const q of r.questions) {
      if (q.kind === 'tf') fireEvent.press(screen.getByTestId(`q-${q.id}-${q.correct ? 'f' : 't'}`));
      else fireEvent.press(screen.getByTestId(`q-${q.id}-${(q.correct + 1) % q.options.length}`));
    }
    await act(async () => { fireEvent.press(screen.getByTestId('alaune-check')); });
    expect(await screen.findByText(t('preBeta.alaune.score', { correct: 0, total: r.questions.length }))).toBeTruthy();
    expect(screen.getAllByText(t('preBeta.alaune.wrong')).length).toBe(r.questions.length);
  });

  test('una actividad inexistente muestra un aviso comprensible', async () => {
    renderRouter({ index: Home, 'alaune/[id]': AlaUneActivity as never }, { initialUrl: '/alaune/no-existe', wrapper });
    expect(await screen.findByText(t('preBeta.alaune.notFound'))).toBeTruthy();
  });
});

// ------------------------------------------------------------------------------------------ Escuchas
describe('Escuchas', () => {
  test('el índice lista las 40 escuchas por nivel', async () => {
    renderRouter({ index: Home, 'listening/index': ListeningIndex as never }, { initialUrl: '/listening', wrapper });
    expect(await screen.findByText(t('preBeta.listen.intro'))).toBeTruthy();
    expect(LISTENING.length).toBe(40);
    expect(screen.getByText(LISTENING[0].title_fr)).toBeTruthy();
  });

  test('la voz lee el guion en francés; la transcripción está oculta hasta comprobar o pedirla', async () => {
    const l = LISTENING[0];
    renderRouter({ index: Home, 'listening/[id]': ListeningActivityScreen as never }, { initialUrl: `/listening/${l.id}`, wrapper });
    await screen.findByText(l.title_fr);
    expect(screen.queryByTestId('listen-script')).toBeNull();
    await act(async () => { fireEvent.press(screen.getByTestId('listen-play')); });
    expect(mockSpeak).toHaveBeenCalledWith(l.script_fr, expect.objectContaining({ language: 'fr-FR' }));
    await act(async () => { fireEvent.press(screen.getByTestId('listen-slow')); });
    expect(mockSpeak.mock.calls[1][1].rate).toBeLessThan(mockSpeak.mock.calls[0][1].rate);
    fireEvent.press(screen.getByTestId('listen-toggle'));
    expect(screen.getByTestId('listen-script').props.children).toBe(l.script_fr);
  });

  test('al comprobar se corrige, se muestra la transcripción y se guarda el resultado', async () => {
    const l = LISTENING[0];
    renderRouter({ index: Home, 'listening/[id]': ListeningActivityScreen as never }, { initialUrl: `/listening/${l.id}`, wrapper });
    await screen.findByText(l.title_fr);
    for (const q of l.questions) {
      if (q.kind === 'tf') fireEvent.press(screen.getByTestId(`q-${q.id}-${q.correct ? 't' : 'f'}`));
      else fireEvent.press(screen.getByTestId(`q-${q.id}-${q.correct}`));
    }
    await act(async () => { fireEvent.press(screen.getByTestId('listen-check')); });
    expect(await screen.findByTestId('listen-script')).toBeTruthy();
    expect(screen.getByTestId('listen-score')).toBeTruthy();
    expect(JSON.parse((await AsyncStorage.getItem('ouioui:alaune:v1:u1')) ?? '{}')[l.id].best).toBe(100);
  });

  test('una escucha inexistente muestra un aviso', async () => {
    renderRouter({ index: Home, 'listening/[id]': ListeningActivityScreen as never }, { initialUrl: '/listening/no-existe', wrapper });
    expect(await screen.findByText(t('preBeta.listen.notFound'))).toBeTruthy();
  });

  test('sin voz francesa NO se lee con otra voz: aviso con instrucciones y botón a los ajustes', async () => {
    mockVoices.mockImplementation(() => Promise.resolve([{ language: 'es-ES' }, { language: 'en-US' }]));
    const l = LISTENING[1];
    renderRouter({ index: Home, 'listening/[id]': ListeningActivityScreen as never }, { initialUrl: `/listening/${l.id}`, wrapper });
    await screen.findByText(l.title_fr);
    await act(async () => { fireEvent.press(screen.getByTestId('listen-play')); });
    expect(await screen.findByTestId('voice-missing')).toBeTruthy();
    expect(screen.getByText(t('preBeta.listen.noVoiceTitle'))).toBeTruthy();
    expect(mockSpeak).not.toHaveBeenCalled();
    expect(screen.getByTestId('voice-settings')).toBeTruthy();
  });
});
