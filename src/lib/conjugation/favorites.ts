// Verbos favoritos del conjugador (locales, por usuario).
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (userId: string) => `ouioui:conj:fav:v1:${userId}`;

export async function loadFavoriteVerbs(userId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function toggleFavoriteVerb(userId: string, inf: string): Promise<string[]> {
  const cur = await loadFavoriteVerbs(userId);
  const next = cur.includes(inf) ? cur.filter((x) => x !== inf) : [inf, ...cur].slice(0, 100);
  try { await AsyncStorage.setItem(key(userId), JSON.stringify(next)); } catch { /* sin almacenamiento: no se guarda */ }
  return next;
}
