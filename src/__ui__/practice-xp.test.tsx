/// <reference types="jest" />
// Sincronización de XP de práctica: el cliente no envía XP, reintenta con la misma referencia y no duplica.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { flushPending, recordActivity, safeRef } from '@/lib/practice-xp';

type Rpc = (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const g = global as unknown as { __rpc?: Rpc };
afterEach(() => { g.__rpc = undefined; });
const ok = (data: unknown) => Promise.resolve({ data, error: null });

test('envía solo tipo, referencia y detalle (nunca XP) y devuelve la recompensa del servidor', async () => {
  await AsyncStorage.clear();
  const calls: { name: string; args?: Record<string, unknown> }[] = [];
  g.__rpc = (name, args) => { calls.push({ name, args }); return ok(name === 'record_practice_activity' ? { xp: 4, duplicate: false, new_achievements: [] } : 3); };
  const r = await recordActivity('u1', 'cartes_session', 'sess 1/ñ', { passed: 10, completed: true }, ['tr-001']);
  expect(r?.xp).toBe(4);
  const a = calls.find((c) => c.name === 'record_practice_activity')!.args!;
  expect(Object.keys(a).sort()).toEqual(['p_detail', 'p_kind', 'p_ref']);
  expect(JSON.stringify(a)).not.toMatch(/xp/i);
  expect(a.p_ref).toBe(safeRef('sess 1/ñ'));
  expect(a.p_ref).toMatch(/^[A-Za-z0-9:_.-]+$/);
  expect(calls.some((c) => c.name === 'record_practice_cards')).toBe(true);
});

test('sin servidor (o migración sin aplicar) queda en cola y el reintento no duplica', async () => {
  await AsyncStorage.clear();
  g.__rpc = () => Promise.resolve({ data: null, error: { message: 'function does not exist' } });
  expect(await recordActivity('u1', 'reading', 'rd-a2-journal:20261201', { score: 80 })).toBeNull();
  expect(await recordActivity('u1', 'reading', 'rd-a2-journal:20261201', { score: 80 })).toBeNull();
  expect(JSON.parse((await AsyncStorage.getItem('ouioui:pxp:v1:u1'))!)).toHaveLength(1);
  expect(await flushPending('u1')).toBe(0);
  expect(await AsyncStorage.getItem('ouioui:pxp:v1:u1')).not.toBeNull();
  g.__rpc = () => ok({ xp: 5, duplicate: false, new_achievements: [] });
  expect(await flushPending('u1')).toBe(5);
  expect(await AsyncStorage.getItem('ouioui:pxp:v1:u1')).toBeNull();
});

test('un duplicado del servidor no da XP', async () => {
  await AsyncStorage.clear();
  g.__rpc = () => ok({ xp: 0, duplicate: true, new_achievements: [] });
  const r = await recordActivity('u1', 'verb_practice', 'vp-1', { passed: 6 });
  expect(r).toEqual({ xp: 0, duplicate: true, newAchievements: [] });
});
