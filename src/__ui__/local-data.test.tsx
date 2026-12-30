/// <reference types="jest" />
// Aislamiento entre cuentas y borrado de datos locales al eliminar la cuenta.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearUserLocalData } from '@/lib/local-data';
import { loadProgress, saveSession } from '@/lib/cartes/store';
import { addAttempt, loadHistory } from '@/lib/expression/store';
import { loadFavoriteVerbs, toggleFavoriteVerb } from '@/lib/conjugation/favorites';

jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
}));

const setup = { level: 'B1' as const, mode: 'text' as const };
const settle = (id: string) => ({ sessionId: id, now: 1, setup, completed: true, total: 1, passed: 1, attempts: 1, firstTryCorrect: 1, seconds: 5, cards: { 'tr-001': { passed: true, failures: 0 } } });
const attempt = { id: 'a1', activityId: 'op-b1-reseaux', at: 1, modality: 'text' as const, helpsUsed: false, words: 70, text: 'texto privado', result: { criteria: { adequacy: 1, grammar: 1, vocabulary: 1, coherence: 1, instructions: 1 }, total: 5, level_feedback: '', strengths: [], errors: [], corrected_text: 'x', improved_version: 'y', alternative_vocabulary: [], connectors: [], missing_elements: [], grammar_tips: [], related_exercises: [], unrelated: false } };

test('los datos de una cuenta no se mezclan con los de otra en el mismo móvil', async () => {
  await AsyncStorage.clear();
  await saveSession('alice', settle('s1'));
  await toggleFavoriteVerb('alice', 'parler');
  await addAttempt('alice', attempt);
  expect((await loadProgress('bob')).sessions).toHaveLength(0);
  expect(await loadFavoriteVerbs('bob')).toEqual([]);
  expect(await loadHistory('bob')).toEqual([]);
  expect((await loadProgress('alice')).sessions).toHaveLength(1);
});

test('eliminar la cuenta borra TODOS los datos locales de ese usuario y solo los suyos', async () => {
  await AsyncStorage.clear();
  await saveSession('alice', settle('s1'));
  await saveSession('bob', settle('s2'));
  await toggleFavoriteVerb('alice', 'finir');
  await addAttempt('alice', attempt);
  await AsyncStorage.setItem('ouioui:expr:draft:op-b1-reseaux:alice', JSON.stringify({ text: 'borrador', helpsUsed: false, usedDictation: false, savedAt: 1 }));
  await AsyncStorage.setItem('ouioui:notif:meta:v1', JSON.stringify({ userId: 'alice', tzOffset: -60 }));
  const removed = await clearUserLocalData('alice');
  expect(removed).toBeGreaterThanOrEqual(5);
  expect((await loadProgress('alice')).sessions).toHaveLength(0);
  expect(await loadHistory('alice')).toEqual([]);
  expect(await AsyncStorage.getItem('ouioui:expr:draft:op-b1-reseaux:alice')).toBeNull();
  expect(await AsyncStorage.getItem('ouioui:notif:meta:v1')).toBeNull();
  expect((await loadProgress('bob')).sessions).toHaveLength(1);
});

test('una sesión no se cuenta dos veces aunque se reintente el guardado (doble toque / reapertura)', async () => {
  await AsyncStorage.clear();
  const [a, b] = await Promise.all([saveSession('alice', settle('same')), saveSession('alice', settle('same'))]);
  expect([a.counted, b.counted].filter(Boolean)).toHaveLength(1);
  expect((await loadProgress('alice')).sessions).toHaveLength(1);
  expect((await loadProgress('alice')).cards['tr-001'].passes).toBe(1);
});

test('almacenamiento corrupto: la app no se rompe y empieza de cero', async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem('ouioui:cartes:v1:alice', '{no es json');
  expect((await loadProgress('alice')).sessions).toEqual([]);
  await AsyncStorage.setItem('ouioui:expr:hist:alice', JSON.stringify({ no: 'lista' }));
  expect(await loadHistory('alice')).toEqual([]);
});
