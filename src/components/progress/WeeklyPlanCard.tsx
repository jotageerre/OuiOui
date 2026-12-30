// «Plan de esta semana»: capa por encima del Review Engine (no lo sustituye ni toca FSRS).
// El servidor lo crea una vez por semana con datos reales (get_weekly_plan) y mide el avance con lo que
// ya se guarda: sesiones de repaso por concepto, card_review_logs, grabaciones, redacciones evaluadas…
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ProgressBar } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, radii, shadow } from '@/constants/theme';
import type { PlanItem, WeeklyPlan } from '@/lib/progress';
import { useI18n } from '@/i18n';

const LOOK: Record<PlanItem['kind'], { icon: IconName; color: string }> = {
  concept: { icon: 'target', color: colors.primary },
  vocabulary: { icon: 'brain', color: colors.caution },
  speaking: { icon: 'microphone-outline', color: '#BE185D' },
  writing: { icon: 'pencil-outline', color: '#7C3AED' },
  listening: { icon: 'headphones', color: '#0E7490' },
  mission: { icon: 'map-marker-path', color: '#047857' },
  delf: { icon: 'certificate-outline', color: '#B45309' },
};

/** Abre la actividad de un objetivo (reutiliza repaso por concepto, FSRS, Parler, Écrire y escucha). */
export function openPlanItem(it: PlanItem) {
  switch (it.kind) {
    case 'concept':
      return router.push({ pathname: '/session', params: { review: 'concept', key: it.key, title: it.label ?? undefined } });
    case 'vocabulary':
      return router.push('/flashcards');
    case 'listening':
      return router.push({ pathname: '/session', params: { review: 'listening' } });
    case 'speaking':
    case 'writing':
      return router.push('/practice');
    case 'mission':
      return router.push('/missions');
    case 'delf':
      // «/delf» (delf/index): el generador de rutas tipadas no siempre lo emite
      return router.push('/delf' as Href);
  }
}

export function usePlanItemText() {
  const { t } = useI18n();
  return {
    title: (it: PlanItem) => (it.kind === 'concept' ? (it.label ?? it.key ?? '') : t(`loop.plan.kinds.${it.kind}`)),
    progress: (it: PlanItem) => t(`loop.plan.units.${it.kind}`, { count: it.target, done: String(Math.min(it.done, it.target)) }),
  };
}

export function PlanItemRow({ item, onPress }: { item: PlanItem; onPress?: () => void }) {
  const { t } = useI18n();
  const text = usePlanItemText();
  const look = LOOK[item.kind];
  const done = item.status === 'completed';
  return (
    <Pressable onPress={onPress ?? (() => openPlanItem(item))} disabled={done}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} accessibilityRole="button"
      accessibilityLabel={`${text.title(item)} · ${text.progress(item)} · ${t(`loop.plan.status.${item.status}`)}`}>
      <View style={[styles.icon, { backgroundColor: done ? colors.success : look.color }]}>
        <MaterialCommunityIcons name={done ? 'check-bold' : look.icon} size={18} color={colors.cream} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, done && styles.doneTitle]} numberOfLines={2}>{text.title(item)}</Text>
        <Text style={styles.rowSub} numberOfLines={2}>
          {text.progress(item)} · <Text style={{ color: STATUS_COLOR[item.status] }}>{t(`loop.plan.status.${item.status}`)}</Text>
          {item.mastered ? ` · ${t('loop.plan.mastered')}` : ''}
          {item.added ? ` · ${t('loop.plan.added')}` : ''}
        </Text>
        {/* v11: por qué el DELF cambia este objetivo */}
        {item.reason && item.delf_part && (
          <Text style={styles.reason} numberOfLines={2}>
            {item.reason === 'delf_weakest'
              ? t('loop.plan.delfWeakest', { part: t(`usage.delf.parts.${item.delf_part}`), score: String(item.delf_score ?? '') })
              : t('loop.plan.delfImproving', { part: t(`usage.delf.parts.${item.delf_part}`) })}
          </Text>
        )}
      </View>
      {!done && item.minutes > 0 && <Text style={styles.minutes}>{t('loop.plan.minutes', { n: String(item.minutes) })}</Text>}
    </Pressable>
  );
}

const STATUS_COLOR: Record<PlanItem['status'], string> = {
  pending: colors.muted,
  in_progress: colors.caution,
  completed: colors.success,
};

/** Tarjeta compacta de Home: progreso de la semana y el primer objetivo pendiente. */
export function WeeklyPlanCard({ plan }: { plan: WeeklyPlan }) {
  const { t } = useI18n();
  const total = plan.total ?? plan.items.length;
  const completed = plan.completed ?? plan.items.filter((i) => i.status === 'completed').length;
  const next = plan.items.find((i) => i.status !== 'completed');
  if (total === 0) return null;
  return (
    <Pressable onPress={() => router.push('/plan')} style={styles.card} accessibilityRole="button"
      accessibilityLabel={`${t('loop.plan.homeTitle')} · ${t('loop.plan.progress', { done: String(completed), total: String(total) })}`}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('loop.plan.homeTitle')}</Text>
        <Text style={styles.total}>{t('loop.plan.progress', { done: String(completed), total: String(total) })}</Text>
      </View>
      <ProgressBar value={completed / total} color={colors.success} />
      {next ? <PlanItemRow item={next} /> : <Text style={styles.allDone}>🎉 {t('loop.plan.allDone')}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  reason: { color: colors.primaryDark, fontSize: 12, fontWeight: '700', marginTop: 2 },
  card: { backgroundColor: colors.card, borderRadius: radii.large, padding: 16, gap: 10, ...shadow },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 18, fontWeight: '900', color: colors.primaryDark, flexShrink: 1 },
  total: { color: colors.muted, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontWeight: '800', color: colors.text, fontSize: 15 },
  doneTitle: { color: colors.muted, textDecorationLine: 'line-through' },
  rowSub: { color: colors.muted, fontSize: 13, marginTop: 1 },
  minutes: { color: colors.primary, fontWeight: '800' },
  allDone: { color: colors.success, fontWeight: '800' },
});
