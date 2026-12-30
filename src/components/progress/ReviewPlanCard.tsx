// «Repaso de hoy»: qué estudiar ahora y cuánto tiempo, calculado por el Review Engine (datos reales).
// Lo ya hecho hoy (según el servidor: sesiones terminadas, grabaciones…) se queda en la lista con ✓ y sin minutos.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, radii, shadow } from '@/constants/theme';
import type { ReviewPlan, ReviewSection } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { t as tr } from '@/i18n/core';

/** Abre la actividad de una sección del plan (reutiliza FSRS, el motor de sesiones y el laboratorio de pronunciación). */
export function openReviewSection(s: ReviewSection) {
  switch (s.kind) {
    case 'vocabulary':
      return router.push('/flashcards');
    case 'mistake':
      return router.push({ pathname: '/session', params: { review: 'concept', key: s.concept, title: s.label } });
    case 'listening':
      return router.push({ pathname: '/session', params: { review: 'listening' } });
    case 'pronunciation':
      return router.push('/pronunciation');
  }
}

/** Título de una sección (también lo usa el resumen de sesión como «Siguiente paso»). */
export function reviewSectionTitle(s: ReviewSection): string {
  switch (s.kind) {
    case 'vocabulary': return tr('progress.plan.words', { count: s.items });
    case 'mistake': return s.label;
    case 'listening': return tr('progress.plan.listening');
    case 'pronunciation': return tr('progress.plan.pronunciation');
  }
}

const ICONS: Record<ReviewSection['kind'], { icon: IconName; color: string }> = {
  vocabulary: { icon: 'brain', color: colors.caution },
  mistake: { icon: 'target', color: colors.primary },
  listening: { icon: 'headphones', color: '#0E7490' },
  pronunciation: { icon: 'microphone-outline', color: '#BE185D' },
};

export function ReviewPlanCard({ plan, error }: { plan: ReviewPlan | null; error?: string | null }) {
  const { t } = useI18n();
  const title = reviewSectionTitle;
  const subtitle = (s: ReviewSection) => {
    if (s.done) return t('progress.plan.doneToday');
    if (s.kind !== 'mistake') return null;
    // Errores ACTIVOS (lo que queda por trabajar), nunca el recuento histórico
    if (s.reason === 'declining' && s.trend !== null) return t('progress.plan.declining', { n: String(s.trend) });
    const acc = s.recent_accuracy !== null ? ` · ${t('progress.mistakes.recentAccuracy', { n: String(Math.round(s.recent_accuracy * 100)) })}` : '';
    return t('progress.plan.mistake', { count: s.active_errors, status: t(`progress.mistakes.status.${s.status}`) }) + acc;
  };
  const pending = plan?.sections.filter((s) => !s.done) ?? [];

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{t('progress.plan.title')}</Text>
        {pending.length > 0 && <Text style={styles.total}>{t('progress.plan.total', { n: String(plan!.estimated_minutes) })}</Text>}
      </View>
      {!plan && !error && <ActivityIndicator color={colors.primary} accessibilityLabel={tr('common.loading')} />}
      {!plan && error && <Text style={styles.muted}>{error}</Text>}
      {plan && plan.sections.length === 0 && <Text style={styles.muted}>{t('progress.plan.empty')}</Text>}
      {plan?.sections.map((s, i) => {
        const look = ICONS[s.kind];
        return (
          <Pressable key={`${s.kind}-${i}`} onPress={() => openReviewSection(s)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            accessibilityRole="button" accessibilityLabel={t('progress.plan.a11y', { title: title(s), minutes: String(s.minutes) })}>
            <View style={[styles.icon, { backgroundColor: s.done ? colors.success : look.color }]}>
              <MaterialCommunityIcons name={s.done ? 'check-bold' : look.icon} size={18} color={colors.cream} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, s.done && styles.doneTitle]} numberOfLines={2}>{title(s)}</Text>
              {subtitle(s) && <Text style={[styles.rowSub, s.done && { color: colors.success }]} numberOfLines={2}>{subtitle(s)}</Text>}
            </View>
            {!s.done && <Text style={styles.minutes}>{t('progress.plan.minutes', { n: String(s.minutes) })}</Text>}
          </Pressable>
        );
      })}
      {pending.length > 0 && (
        <Button title={t('progress.plan.start')} icon="play" onPress={() => openReviewSection(pending[0])} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 22, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.border, ...shadow, shadowOpacity: 0.06 },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '900', color: colors.text },
  total: { fontWeight: '800', color: colors.primary },
  muted: { color: colors.muted, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: radii.medium },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.text, fontWeight: '700' },
  rowSub: { color: colors.muted, fontSize: 12 },
  doneTitle: { color: colors.muted },
  minutes: { color: colors.muted, fontWeight: '700' },
});
