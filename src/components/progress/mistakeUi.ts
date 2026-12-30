// Utilidades de presentación del Carnet d'erreurs (sin cálculo: los datos vienen del servidor).
import { colors } from '@/constants/theme';
import type { MistakeStatus } from '@/lib/progress';
import { useI18n } from '@/i18n';

export const STATUS_COLOR: Record<MistakeStatus, string> = {
  new: colors.sky,
  in_progress: colors.caution,
  improving: colors.success,
  mastered: colors.muted,
  clean: colors.muted,
};

/** 0–1 → porcentaje entero (null si no hay dato). */
export const pct = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 100));

/** Texto de tendencia (puntos de precisión: últimos 7 días frente a los 30 anteriores). */
export function useTrendText() {
  const { t } = useI18n();
  return (trend: number | null) => {
    if (trend === null) return t('progress.mistakes.trendNone');
    if (trend >= 5) return t('progress.mistakes.trendUp', { n: String(trend) });
    if (trend <= -5) return t('progress.mistakes.trendDown', { n: String(trend) });
    return t('progress.mistakes.trendFlat');
  };
}
