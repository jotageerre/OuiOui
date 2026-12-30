// Contenido de la base de datos en la lengua de apoyo.
// Las tablas de contenido guardan el español en las columnas base y las demás lenguas en
// `i18n` = { "en": { campo: valor } }. Casi todo llega ya localizado desde las RPC; esto es
// para las pocas lecturas directas de tablas (temas de gramática, insignias, lecciones clásicas).
import { getInterfaceLanguage, supportCode } from './core.ts';

export type I18nColumn = Record<string, Record<string, unknown>> | null | undefined;

/** Copia de la fila con los campos indicados en la lengua de apoyo actual (sin la columna i18n). */
export function localizeRow<T extends { i18n?: I18nColumn }>(row: T, fields: readonly (keyof T & string)[]): Omit<T, 'i18n'> {
  const { i18n, ...rest } = row;
  const lang = supportCode(getInterfaceLanguage());
  const tr = lang === 'es' ? undefined : i18n?.[lang];
  if (!tr) return rest;
  const out: Record<string, unknown> = { ...rest };
  for (const f of fields) if (tr[f] !== undefined && tr[f] !== null) out[f] = tr[f];
  return out as Omit<T, 'i18n'>;
}
