// Recordatorios locales con expo-notifications. El módulo se carga de forma OPCIONAL: si la build no lo incluye
// (development build antigua) todo sigue funcionando y la pantalla de Ajustes avisa de que no está disponible.
// Nada de notificaciones remotas: no hay token de push, ni servidor, ni coste.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { ID_PREFIX, isAllowedLink, planReminders, sanitizePrefs, tzChanged, type ProgressSnapshot, type ReminderPrefs } from './plan';

type Notifications = typeof import('expo-notifications');

let cached: Notifications | null | undefined;
export function native(): Notifications | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('expo-notifications') as Notifications;
  } catch {
    cached = null;
  }
  return cached;
}

export const REMINDERS_AVAILABLE = () => !!native();
export const CHANNEL_ID = 'study-reminders';

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export async function permissionState(): Promise<PermissionState> {
  const N = native();
  if (!N) return 'unavailable';
  try {
    const p = await N.getPermissionsAsync();
    return p.granted ? 'granted' : p.status === 'undetermined' ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

/** Solo se llama DESPUÉS de explicar para qué sirve el permiso (la pantalla lo hace). */
export async function requestPermission(): Promise<PermissionState> {
  const N = native();
  if (!N) return 'unavailable';
  try {
    await ensureChannel();
    const p = await N.requestPermissionsAsync();
    return p.granted ? 'granted' : p.status === 'undetermined' ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

async function ensureChannel() {
  const N = native();
  if (!N || Platform.OS !== 'android') return;
  try {
    await N.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Recordatorios de estudio',
      importance: N.AndroidImportance.DEFAULT,
      lockscreenVisibility: N.AndroidNotificationVisibility.PRIVATE,
      vibrationPattern: [0, 200],
    });
  } catch { /* el canal se reintentará la próxima vez */ }
}

/** Cómo se muestra una notificación con la app abierta: un aviso discreto, sin sonido ni badge. */
export function installForegroundHandler() {
  const N = native();
  if (!N) return;
  try {
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
  } catch { /* sin soporte */ }
}

// ------------------------------------------------------------------------------------------ almacenamiento
const prefsKey = (userId: string) => `ouioui:notif:v1:${userId}`;
const META_KEY = 'ouioui:notif:meta:v1';

export async function loadPrefs(userId: string): Promise<ReminderPrefs> {
  try {
    const raw = await AsyncStorage.getItem(prefsKey(userId));
    return sanitizePrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitizePrefs(null);
  }
}

export async function savePrefs(userId: string, prefs: ReminderPrefs): Promise<void> {
  try { await AsyncStorage.setItem(prefsKey(userId), JSON.stringify(prefs)); } catch { /* no se guarda */ }
}

export async function clearPrefs(userId: string): Promise<void> {
  try { await AsyncStorage.removeItem(prefsKey(userId)); } catch { /* nada */ }
}

interface Meta { userId: string | null; tzOffset: number | null }
async function loadMeta(): Promise<Meta> {
  try { const raw = await AsyncStorage.getItem(META_KEY); return raw ? (JSON.parse(raw) as Meta) : { userId: null, tzOffset: null }; } catch { return { userId: null, tzOffset: null }; }
}
async function saveMeta(m: Meta) { try { await AsyncStorage.setItem(META_KEY, JSON.stringify(m)); } catch { /* nada */ } }

// ------------------------------------------------------------------------------------------ programación
/** Cancela SOLO los recordatorios de OuiOui (no toca otras notificaciones de la app, si las hubiera). */
export async function cancelReminders(): Promise<number> {
  const N = native();
  if (!N) return 0;
  try {
    const all = await N.getAllScheduledNotificationsAsync();
    const mine = all.filter((x) => x.identifier.startsWith(ID_PREFIX));
    await Promise.all(mine.map((x) => N.cancelScheduledNotificationAsync(x.identifier)));
    return mine.length;
  } catch {
    return 0;
  }
}

export type SyncState = 'unavailable' | 'off' | 'no-permission' | 'scheduled';
export interface SyncResult { state: SyncState; count: number }

/**
 * Deja programados EXACTAMENTE los recordatorios que corresponden ahora: cancela los antiguos (también los de otra cuenta)
 * y programa los próximos 7 días. Es idempotente: llamarlo varias veces no duplica nada.
 */
export async function syncReminders(userId: string | null, snapshot: ProgressSnapshot | null, now: Date = new Date()): Promise<SyncResult> {
  const N = native();
  if (!N) return { state: 'unavailable', count: 0 };
  const meta = await loadMeta();
  // Cierre de sesión o cambio de cuenta: los recordatorios del usuario anterior no se quedan
  if (!userId) { await cancelReminders(); await saveMeta({ userId: null, tzOffset: meta.tzOffset }); return { state: 'off', count: 0 }; }
  const prefs = await loadPrefs(userId);
  const offset = now.getTimezoneOffset();
  void tzChanged; // el cambio de zona se resuelve simplemente reprogramando (las fechas se calculan en hora local actual)
  await saveMeta({ userId, tzOffset: offset });

  if (!prefs.enabled) { await cancelReminders(); return { state: 'off', count: 0 }; }
  if ((await permissionState()) !== 'granted') { await cancelReminders(); return { state: 'no-permission', count: 0 }; }

  await ensureChannel();
  await cancelReminders();
  const plan = planReminders(prefs, snapshot, now);
  let count = 0;
  for (const p of plan) {
    try {
      await N.scheduleNotificationAsync({
        identifier: p.id,
        content: { title: p.title, body: p.body, data: { url: p.url, kind: p.kind } },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: CHANNEL_ID },
      });
      count++;
    } catch { /* una notificación que falla no impide las demás */ }
  }
  return { state: 'scheduled', count };
}

/** Envía YA una notificación de prueba (para la vista previa real en el dispositivo). */
export async function sendTestNotification(title: string, body: string): Promise<boolean> {
  const N = native();
  if (!N || (await permissionState()) !== 'granted') return false;
  try {
    await ensureChannel();
    await N.scheduleNotificationAsync({
      identifier: `${ID_PREFIX}test`,
      content: { title, body, data: { url: '/', kind: 'test' } },
      trigger: { type: N.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: CHANNEL_ID },
    });
    return true;
  } catch {
    return false;
  }
}

/** Enlace de una notificación pulsada: solo rutas internas de la lista cerrada. */
export function linkFromResponse(data: unknown): string | null {
  const url = (data as { url?: unknown } | null)?.url;
  return isAllowedLink(url) ? url : null;
}
