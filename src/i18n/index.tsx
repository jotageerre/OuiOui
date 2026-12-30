// Capa React de i18n: proveedor, hook y persistencia del idioma de interfaz.
//
// Persistencia:
//   · Antes del login: AsyncStorage (`ouioui:interface_language`).
//   · Con sesión: profiles.interface_language en Supabase; al iniciar sesión, el valor
//     del servidor prevalece (applyServerLanguage) y al cambiarlo en Ajustes se guarda en los dos.
// Instalaciones anteriores a esta versión (ya había datos de OuiOui en el móvil) no ven
// el selector inicial: se quedan en es-ES.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_INTERFACE_LANGUAGE, formatDate, formatNumber, getInterfaceLanguage, isInterfaceLanguage, onInterfaceLanguageChange,
  setInterfaceLanguageCore, translate, type DateStyle, type InterfaceLanguage, type MessageKey, type Params,
} from './core.ts';

export * from './core.ts';

const STORAGE_KEY = 'ouioui:interface_language';

/** Resultado de leer la preferencia guardada en el dispositivo. */
export interface StoredLanguage {
  language: InterfaceLanguage;
  /** false = primera vez: hay que mostrar el selector. */
  chosen: boolean;
}

export async function loadStoredLanguage(): Promise<StoredLanguage> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (isInterfaceLanguage(raw)) return { language: raw, chosen: true };
    // ¿Instalación anterior a la i18n? (sesión de Supabase o caché de OuiOui ya guardadas)
    const keys = await AsyncStorage.getAllKeys();
    const existing = keys.some((k) => k.startsWith('sb-') || k.startsWith('ouioui:cache:'));
    if (existing) {
      await AsyncStorage.setItem(STORAGE_KEY, DEFAULT_INTERFACE_LANGUAGE).catch(() => {});
      return { language: DEFAULT_INTERFACE_LANGUAGE, chosen: true };
    }
  } catch {
    // sin almacenamiento: se muestra el selector y se usa la elección solo en memoria
  }
  return { language: DEFAULT_INTERFACE_LANGUAGE, chosen: false };
}

/** Guarda la elección local y la aplica de inmediato (sin reiniciar ni cerrar sesión). */
export async function chooseInterfaceLanguage(lang: InterfaceLanguage): Promise<void> {
  setInterfaceLanguageCore(lang);
  await AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
}

/** El perfil del servidor manda tras iniciar sesión. */
export async function applyServerLanguage(lang: unknown): Promise<void> {
  if (!isInterfaceLanguage(lang) || lang === getInterfaceLanguage()) return;
  await chooseInterfaceLanguage(lang);
}

interface I18nValue {
  /** Idioma de interfaz/apoyo actual. El idioma que se aprende es siempre LEARNING_LANGUAGE ('fr'). */
  interfaceLanguage: InterfaceLanguage;
  t: (key: MessageKey, params?: Params) => string;
  formatNumber: (n: number, decimals?: number) => string;
  formatDate: (d: Date | string, style?: DateStyle) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<InterfaceLanguage>(getInterfaceLanguage());

  useEffect(() => onInterfaceLanguageChange(setLang), []);

  const value = useMemo<I18nValue>(() => ({
    interfaceLanguage: lang,
    t: (key, params) => translate(key, params, lang),
    formatNumber: (n, decimals = 0) => formatNumber(n, lang, decimals),
    formatDate: (d, style = 'dayMonth') => formatDate(d, style, lang),
  }), [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n debe usarse dentro de <I18nProvider>');
  return ctx;
}
