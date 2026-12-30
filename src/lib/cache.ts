// Caché "stale-while-revalidate": se muestra al instante lo último cargado
// (memoria y, entre aperturas de la app, AsyncStorage) mientras se refresca.
// No es un modo offline completo: evita descargas repetidas y pantallas vacías.
// Las claves incluyen el idioma de interfaz («es-ES:vocabHome», «en:vocabHome»): el contenido
// localizado nunca se mezcla y, al cambiar de idioma, se lee/escribe en su propio espacio.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getInterfaceLanguage } from '@/i18n/core';

const memory = new Map<string, unknown>();
const PREFIX = 'ouioui:cache:v1:';
const full = (key: string) => `${getInterfaceLanguage()}:${key}`;

export function peek<T>(key: string): T | null {
  return (memory.get(full(key)) as T | undefined) ?? null;
}

export async function read<T>(rawKey: string): Promise<T | null> {
  const key = full(rawKey);
  const hit = memory.get(key);
  if (hit !== undefined) return hit as T;
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const value = JSON.parse(raw) as T;
    memory.set(key, value);
    return value;
  } catch {
    return null;
  }
}

export function write<T>(rawKey: string, value: T): void {
  const key = full(rawKey);
  memory.set(key, value);
  AsyncStorage.setItem(PREFIX + key, JSON.stringify(value)).catch(() => {});
}

/** Borra todo lo cacheado (al cerrar sesión: no mezclar datos de dos usuarios). */
export async function clearAll(): Promise<void> {
  memory.clear();
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    await AsyncStorage.multiRemove(keys);
  } catch {
    // sin almacenamiento: nada que borrar
  }
}
