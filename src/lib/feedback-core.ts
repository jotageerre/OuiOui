// Reportes de los testers (lógica pura). Solo METADATOS técnicos y un comentario escrito por la persona:
// nunca grabaciones, textos de respuestas ni datos personales.
export const FEEDBACK_CATEGORIES = ['technical', 'translation', 'conjugation', 'grammar', 'image', 'audio', 'speech', 'ai_evaluation', 'suggestion'] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export interface FeedbackMeta {
  screen: string | null;
  itemId: string | null;
  level: 'A2' | 'B1' | 'B2' | 'C1' | null;
  appVersion: string | null;
  platform: 'android' | 'ios' | 'web' | null;
  osVersion: string | null;
}

export const MAX_FEEDBACK_COMMENT = 600;

const SCREEN = /^[A-Za-z0-9/_[\]-]{1,60}$/;
const ITEM = /^[A-Za-z0-9:_.-]{1,80}$/;

/** Recorta y limpia los metadatos que llegan por parámetros de ruta (nunca se confía en ellos). */
export function sanitizeMeta(m: Partial<Record<keyof FeedbackMeta, unknown>>): FeedbackMeta {
  const str = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v) ? v : null);
  const level = m.level === 'A2' || m.level === 'B1' || m.level === 'B2' || m.level === 'C1' ? m.level : null;
  const platform = m.platform === 'android' || m.platform === 'ios' || m.platform === 'web' ? m.platform : null;
  return {
    screen: str(m.screen, SCREEN), itemId: str(m.itemId, ITEM), level, platform,
    appVersion: str(m.appVersion, /^[A-Za-z0-9._+-]{1,24}$/), osVersion: str(m.osVersion, /^[A-Za-z0-9._ -]{1,24}$/),
  };
}

export function cleanComment(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_FEEDBACK_COMMENT);
}

/** Texto plano del informe (para el correo de reserva). Incluye solo lo que la persona ve en la pantalla. */
export function buildReportText(category: FeedbackCategory, categoryLabel: string, comment: string, m: FeedbackMeta): string {
  const lines = [
    `Categoría: ${categoryLabel} (${category})`,
    m.screen ? `Pantalla: ${m.screen}` : null,
    m.itemId ? `Actividad: ${m.itemId}` : null,
    m.level ? `Nivel: ${m.level}` : null,
    `Versión: ${m.appVersion ?? '—'} · ${m.platform ?? '—'} ${m.osVersion ?? ''}`.trim(),
    '',
    cleanComment(comment) || '(sin comentario)',
  ];
  return lines.filter((l) => l !== null).join('\n');
}

/** Hay que elegir categoría; una sugerencia necesita al menos unas palabras (los demás reportes ya llevan contexto). */
export const canSendFeedback = (category: FeedbackCategory | null, comment: string) =>
  category !== null && (category !== 'suggestion' || comment.trim().length >= 5);
