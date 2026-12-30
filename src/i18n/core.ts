// Núcleo de internacionalización de OuiOui (sin React ni React Native: se prueba con node --test).
//
// Dos conceptos distintos, nunca una variable ambigua «language»:
//   · LEARNING_LANGUAGE = 'fr'          → lo que se aprende (siempre francés)
//   · InterfaceLanguage = 'es-ES' | 'en' → idioma de apoyo / interfaz
//
// Los catálogos son objetos TypeScript: el tipo sale de es-ES y el inglés debe cumplirlo,
// así que una clave que falte en un idioma es un error de compilación.
// Hermes no implementa Intl.PluralRules: los plurales y los formatos se resuelven aquí.
import { en } from './locales/en/index.ts';
import { esES, type Messages } from './locales/es-ES/index.ts';

export const LEARNING_LANGUAGE = 'fr' as const;
export type LearningLanguage = typeof LEARNING_LANGUAGE;

export const INTERFACE_LANGUAGES = ['es-ES', 'en'] as const;
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
export const DEFAULT_INTERFACE_LANGUAGE: InterfaceLanguage = 'es-ES';

/** Nombre de cada idioma en su propia lengua (selector y ajustes). */
export const INTERFACE_LANGUAGE_NAMES: Record<InterfaceLanguage, string> = {
  en: 'English',
  'es-ES': 'Español (España)',
};

/** Código corto para el servidor y la IA ('es' | 'en'). */
export const supportCode = (lang: InterfaceLanguage) => (lang === 'en' ? 'en' : 'es');

export const isInterfaceLanguage = (v: unknown): v is InterfaceLanguage =>
  typeof v === 'string' && (INTERFACE_LANGUAGES as readonly string[]).includes(v);

const CATALOGS: Record<InterfaceLanguage, Messages> = { 'es-ES': esES, en };

// ------------------------------------------------------------- claves tipadas
export type Plural = { one: string; other: string };
type Leaf = string | Plural;
type Join<K extends string, P extends string> = `${K}.${P}`;
type PathOf<T> = {
  [K in keyof T & string]: T[K] extends Leaf ? K : T[K] extends object ? Join<K, PathOf<T[K]>> : never;
}[keyof T & string];
export type MessageKey = PathOf<Messages>;
export type Params = Record<string, string | number>;

// ------------------------------------------------------------- estado
let current: InterfaceLanguage = DEFAULT_INTERFACE_LANGUAGE;
const listeners = new Set<(lang: InterfaceLanguage) => void>();

export const getInterfaceLanguage = () => current;

export function setInterfaceLanguageCore(lang: InterfaceLanguage): void {
  if (lang === current) return;
  current = lang;
  for (const l of listeners) l(lang);
}

export function onInterfaceLanguageChange(fn: (lang: InterfaceLanguage) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ------------------------------------------------------------- traducción
const isPlural = (v: unknown): v is Plural =>
  !!v && typeof v === 'object' && 'one' in (v as object) && 'other' in (v as object);

/** Regla de plural de en / es: «one» solo para 1 (0 y 2+ son «other»). */
export function pluralCategory(_lang: InterfaceLanguage, count: number): keyof Plural {
  return Math.abs(count) === 1 ? 'one' : 'other';
}

function lookup(catalog: Messages, key: string): Leaf | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' || isPlural(node) ? node : undefined;
}

function interpolate(text: string, params?: Params, lang: InterfaceLanguage = current): string {
  if (!params) return text;
  return text.replace(/\{\{(\w+)\}\}/g, (m, name: string) => {
    const v = params[name];
    if (v === undefined) return m;
    return typeof v === 'number' ? formatNumber(v, lang) : v;
  });
}

/**
 * Traduce una clave. Con `count` elige plural (one / other) y lo formatea con separadores.
 * Si una clave faltara en un idioma (no debería: lo comprueba el compilador), cae en es-ES.
 */
export function translate(key: MessageKey, params?: Params, lang: InterfaceLanguage = current): string {
  const value = lookup(CATALOGS[lang], key) ?? lookup(CATALOGS[DEFAULT_INTERFACE_LANGUAGE], key);
  if (value === undefined) return key;
  if (isPlural(value)) {
    const count = typeof params?.count === 'number' ? params.count : 0;
    return interpolate(value[pluralCategory(lang, count)], params, lang);
  }
  return interpolate(value, params, lang);
}

/** Alias corto para módulos sin React (mensajes de error, formatos…). */
export const t = (key: MessageKey, params?: Params) => translate(key, params);

// ------------------------------------------------------------- números y fechas
/**
 * 1.250 (es-ES) · 1,250 (en). Se agrupa también con 4 cifras en español, como pide OuiOui
 * (la norma CLDR no lo haría y Hermes no siempre trae Intl completo).
 */
export function formatNumber(n: number, lang: InterfaceLanguage = current, decimals = 0): string {
  const sep = lang === 'en' ? { group: ',', dec: '.' } : { group: '.', dec: ',' };
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep.group);
  return (neg ? '-' : '') + grouped + (frac ? sep.dec + frac : '');
}

const MONTHS: Record<InterfaceLanguage, string[]> = {
  'es-ES': ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WEEKDAYS_SHORT: Record<InterfaceLanguage, string[]> = {
  'es-ES': ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};

export type DateStyle = 'dayMonth' | 'dayMonthYear' | 'monthYear' | 'weekdayDayMonth';

/** «3 de octubre» / «October 3», etc. Acepta Date, ISO o 'YYYY-MM-DD' (fecha local). */
export function formatDate(input: Date | string, style: DateStyle = 'dayMonth', lang: InterfaceLanguage = current): string {
  let d: Date;
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, day] = input.split('-').map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = typeof input === 'string' ? new Date(input) : input;
  }
  const day = d.getDate();
  const month = MONTHS[lang][d.getMonth()];
  const year = d.getFullYear();
  const wd = WEEKDAYS_SHORT[lang][d.getDay()];
  if (lang === 'en') {
    switch (style) {
      case 'dayMonth': return `${month} ${day}`;
      case 'dayMonthYear': return `${month} ${day}, ${year}`;
      case 'monthYear': return `${month} ${year}`;
      case 'weekdayDayMonth': return `${wd}, ${month} ${day}`;
    }
  }
  switch (style) {
    case 'dayMonth': return `${day} de ${month}`;
    case 'dayMonthYear': return `${day} de ${month} de ${year}`;
    case 'monthYear': return `${month} de ${year}`;
    case 'weekdayDayMonth': return `${wd}, ${day} de ${month}`;
  }
}

/** Clave de caché para contenido localizado: «vocabulary-home:es-ES». */
export const localizedKey = (base: string, lang: InterfaceLanguage = current) => `${base}:${lang}`;
