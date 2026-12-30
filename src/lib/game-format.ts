import { t, type MessageKey } from '../i18n/core.ts';

// Textos de vidas, gemas y racha. Sin dependencias de React Native (se prueba con node --test).

/** Minutos que faltan hasta `nextAt` (redondeando hacia arriba), o null si no aplica. */
export function minutesUntil(nextAt: string | null, now: number = Date.now()): number | null {
  if (!nextAt) return null;
  const ms = new Date(nextAt).getTime() - now;
  if (Number.isNaN(ms)) return null;
  return Math.max(Math.ceil(ms / 60000), 0);
}

/** «42 min», «1 h 05 min», «menos de 1 min» (en el idioma de interfaz). */
export function formatWait(minutes: number): string {
  if (minutes <= 0) return t('game.wait.lessThanMinute');
  if (minutes < 60) return t('game.wait.minutes', { m: String(minutes) });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? t('game.wait.hours', { h: String(h) }) : t('game.wait.hoursMinutes', { h: String(h), mm: String(m).padStart(2, '0') });
}

/** «❤️ 3/5 · Próxima vida: 42 min» (o «❤️ 5/5» con las vidas llenas). */
export function heartsLabel(hearts: number, max: number, nextAt: string | null, now: number = Date.now()): string {
  const mins = hearts < max ? minutesUntil(nextAt, now) : null;
  const p = { hearts: String(hearts), max: String(max) };
  return mins === null ? t('game.heartsLabel', p) : t('game.heartsNext', { ...p, wait: formatWait(mins) });
}

const GEM_REASONS = ['daily_goal', 'unit_complete', 'challenge', 'perfect_session', 'achievement', 'streak_milestone',
  'buy_streak_freeze', 'buy_heart', 'league_reward', 'welcome', 'admin'] as const;

export const gemReasonLabel = (reason: string) =>
  t(`game.gemReason.${(GEM_REASONS as readonly string[]).includes(reason) ? reason : 'other'}` as MessageKey);

const GAME_CODES = ['NO_HEARTS', 'NOT_ENOUGH_GEMS', 'MAX_FREEZES', 'HEARTS_FULL', 'RECOVERY_LIMIT'] as const;

/** Mensaje para los errores de negocio de las RPC de juego (null si no es uno de ellos). */
export function gameErrorMessage(code: string): string | null {
  return (GAME_CODES as readonly string[]).includes(code) ? t(`game.errors.${code}` as MessageKey) : null;
}
