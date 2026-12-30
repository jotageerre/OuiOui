// Recursos favoritos (locales, por usuario).
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (userId: string) => `ouioui:res:fav:v1:${userId}`;

export async function loadFavoriteResources(userId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function toggleFavoriteResource(userId: string, id: string): Promise<string[]> {
  const cur = await loadFavoriteResources(userId);
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
  try { await AsyncStorage.setItem(key(userId), JSON.stringify(next)); } catch { /* no se guarda */ }
  return next;
}
