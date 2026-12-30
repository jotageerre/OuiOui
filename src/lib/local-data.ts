// Datos locales por usuario de las funciones nuevas (Cartes express, favoritos de verbos, recordatorios, borradores,
// historial de descripciones…). Todas sus claves tienen la forma «ouioui:…:<userId>», así que se pueden borrar juntas
// al eliminar la cuenta sin tocar los datos de otra cuenta del mismo móvil.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cancelReminders } from './notifications/scheduler';

export const userKeySuffix = (userId: string) => `:${userId}`;

export async function clearUserLocalData(userId: string): Promise<number> {
  let removed = 0;
  try {
    const keys = await AsyncStorage.getAllKeys();
    // Claves por usuario (…:<userId>) y el registro de dispositivo de los recordatorios (guarda el último usuario)
    const mine = keys.filter((k) => (k.startsWith('ouioui:') && k.endsWith(userKeySuffix(userId))) || k === 'ouioui:notif:meta:v1');
    if (mine.length) await AsyncStorage.multiRemove(mine);
    removed = mine.length;
  } catch { /* si el almacenamiento falla no se bloquea el borrado de la cuenta */ }
  await cancelReminders().catch(() => 0);
  return removed;
}
