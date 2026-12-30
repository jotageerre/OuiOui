// Estadísticas de uso ANÓNIMAS (analítica de producto) — lógica pura, sin React Native: se prueba con node --test.
// No es learning_evidence (eso es dato pedagógico del alumno). Aquí solo hay eventos de una lista cerrada con
// propiedades de tipos cerrados: nunca emails, contraseñas, tokens, textos de Écrire, transcripciones ni respuestas.
// El servidor (track_events) vuelve a validar todo y no guarda ninguna identidad.

type PropType = 'id' | 'route' | 'text' | 'number' | 'boolean';

/** Esquema de eventos: nombre → propiedades permitidas y su tipo. Lo que no está aquí no se envía. */
export const EVENTS = {
  app_opened: {},
  screen_viewed: { route: 'route' },
  route_not_found: {},
  home_loaded: { ms: 'number' },
  lesson_started: { kind: 'id' },
  lesson_completed: { kind: 'id', total: 'number', correct: 'number' },
  lesson_abandoned: { kind: 'id', answered: 'number', total: 'number' },
  review_started: { kind: 'id' },
  review_completed: { total: 'number', correct: 'number' },
  delf_started: { level: 'id', mode: 'id' },
  delf_completed: { level: 'id', mode: 'id', sufficient: 'boolean' },
  scenario_started: { slug: 'id', variant: 'id' },
  scenario_completed: { slug: 'id' },
  writing_submitted: { delf: 'boolean', band: 'id' },
  speaking_submitted: { kind: 'id', seconds: 'number' },
  data_exported: {},
  auth_error: { action: 'id', kind: 'id' },
  network_error: { action: 'id', kind: 'id' },
  app_error: { name: 'id', message: 'text', route: 'route', fatal: 'boolean' },
  // IA (iteración 13): solo QUÉ aviso se mostró y en qué función; nunca prompt, transcripción, texto ni usuario
  ai_limit_shown: { reason: 'id', fn: 'id' },
  ai_unavailable_shown: { reason: 'id', fn: 'id' },
} as const satisfies Record<string, Record<string, PropType>>;

export type EventName = keyof typeof EVENTS;
type JsOf<T extends PropType> = T extends 'number' ? number : T extends 'boolean' ? boolean : string;
export type EventProps<E extends EventName> = { [K in keyof (typeof EVENTS)[E]]?: (typeof EVENTS)[E][K] extends PropType ? JsOf<(typeof EVENTS)[E][K]> : never };
export interface CleanEvent { event: EventName; props: Record<string, string | number | boolean> }

/** Nombres de campo que NUNCA pueden salir en un evento (si aparecen, el evento entero se descarta). */
export const FORBIDDEN_KEY = /(email|password|passwd|token|secret|transcript|writing_text|full_text|answer|username|phone|address)/i;

const ID = /^[A-Za-z0-9_.-]{1,40}$/;
const ROUTE = /^[A-Za-z0-9_()[\]/.+-]{1,80}$/;

/** Quita de un texto libre lo que pueda identificar a alguien o ser un secreto, y lo recorta. */
export function scrubText(s: string, max = 80): string {
  return s
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}(\.[A-Za-z0-9_-]+)*/g, '[token]')
    .replace(/https?:\/\/\S+|[a-z]+:\/\/\S+/gi, '[url]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[token]')
    .replace(/\d{6,}/g, '[n]')
    .slice(0, max);
}

/**
 * Evento listo para enviar, o null si no se debe enviar: evento desconocido o algún campo sensible.
 * Las propiedades que no están en el esquema o no tienen el tipo esperado se quitan.
 */
export function sanitizeEvent(name: string, props: Record<string, unknown> = {}): CleanEvent | null {
  if (!Object.prototype.hasOwnProperty.call(EVENTS, name)) return null;
  if (Object.keys(props).some((k) => FORBIDDEN_KEY.test(k))) return null;
  const schema = EVENTS[name as EventName] as Record<string, PropType>;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, type] of Object.entries(schema)) {
    const v = props[k];
    if (v === undefined || v === null) continue;
    if (type === 'number') { if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v); }
    else if (type === 'boolean') { if (typeof v === 'boolean') out[k] = v; }
    else if (typeof v === 'string') {
      if (type === 'id' && ID.test(v)) out[k] = v;
      else if (type === 'route' && ROUTE.test(v)) out[k] = v;
      else if (type === 'text') out[k] = scrubText(v);
    }
  }
  return { event: name as EventName, props: out };
}

/** Ruta de Expo Router (segmentos) → patrón sin parámetros reales: ['(app)', 'delf', '[id]'] → '(app)/delf/[id]'. */
export const routePattern = (segments: readonly string[]) => (segments.length ? segments.join('/') : 'index').slice(0, 80);

/** Propiedades de un fallo de la app (nombre del error, mensaje saneado, ruta y si fue fatal). */
export function errorEventProps(error: unknown, route: string | null, fatal: boolean) {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown');
  return { name: ID.test(e.name) ? e.name : 'Error', message: scrubText(e.message || ''), route: route ?? 'unknown', fatal };
}

/** Banda de palabras de un texto (no se envía el número exacto ni el texto). */
export const wordBand = (words: number, min: number, max: number) => (words < min ? 'short' : words > max ? 'long' : 'in');
