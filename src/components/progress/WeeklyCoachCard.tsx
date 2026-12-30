// Coach semanal (Inicio): la presentación amable del plan semanal, con datos reales de get_weekly_coach
// (una sola llamada). La semana pasada solo muestra subidas o bajadas fiables; si no hay datos, lo dice.
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, ProgressBar } from '@/components/ui';
import { colors, radii, shadow } from '@/constants/theme';
import type { PlanItemKind, WeeklyCoach } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { openPlanItem } from './WeeklyPlanCard';

const ORDER: PlanItemKind[] = ['concept', 'vocabulary', 'listening', 'speaking', 'writing', 'mission', 'delf'];

/** «1 h 15 min» / «45 min» */
export function formatMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

export function WeeklyCoachCard({ coach }: { coach: WeeklyCoach }) {
  const { t } = useI18n();
  const plan = coach.plan;
  const total = plan.total ?? plan.items.length;
  if (total === 0) return null;
  const completed = plan.completed ?? 0;
  const counts = ORDER.map((k) => ({
    k, n: plan.items.filter((i) => i.kind === k).reduce((acc, i) => acc + Math.max(0, i.target - i.done), 0),
  })).filter((x) => x.n > 0);
  const next = plan.items.find((i) => i.status !== 'completed');
  const { improved, declined } = coach.last_week;

  return (
    <View style={styles.card}>
      <Text style={styles.hello}>{t('usage.coach.hello', { name: coach.username ? ` ${coach.username}` : '' })}</Text>
      {coach.goal.goal && coach.goal.weeks_left !== null && (
        <Text style={styles.goal}>
          {t('usage.coach.goal', { goal: `${t(`progress.goal.options.${coach.goal.goal}`)}${coach.goal.level ? ` ${coach.goal.level}` : ''}`,
            weeks: t('usage.goals.weeksLeft', { count: coach.goal.weeks_left }) })}
        </Text>
      )}

      <Text style={styles.kicker}>{t('usage.coach.lastWeek')}</Text>
      {improved.length === 0 && declined.length === 0
        ? <Text style={styles.muted}>{t('usage.coach.noTrend')}</Text>
        : (
          <View style={styles.trends}>
            {improved.map((s) => <Text key={s} style={[styles.trend, { color: colors.success }]}>↑ {t(`progress.skills.names.${s}`)}</Text>)}
            {declined.map((s) => <Text key={s} style={[styles.trend, { color: colors.error }]}>↓ {t(`progress.skills.names.${s}`)}</Text>)}
          </View>
        )}
      {coach.difficulties.length > 0 && (
        <>
          <Text style={styles.muted}>{t('usage.coach.stillHard')}</Text>
          {coach.difficulties.slice(0, 2).map((d) => <Text key={d.concept} style={styles.item} numberOfLines={2}>• {d.label}</Text>)}
        </>
      )}

      <Pressable onPress={() => router.push('/plan')} accessibilityRole="button" style={{ gap: 6 }}>
        <View style={styles.row}>
          <Text style={styles.kicker}>{t('usage.coach.thisWeek')}</Text>
          {!!plan.budget && <Text style={styles.muted}>{t('usage.coach.available', { n: String(plan.budget) })}</Text>}
        </View>
        {counts.map((c) => <Text key={c.k} style={styles.item}>• {t(`usage.coach.item.${c.k}`, { count: c.n })}</Text>)}
        <ProgressBar value={completed / total} color={colors.success} />
        {(plan.minutes_left ?? 0) > 0 && <Text style={styles.total}>{t('usage.coach.total', { time: formatMinutes(plan.minutes_left ?? 0) })}</Text>}
      </Pressable>
      {next ? <Button title={t('usage.coach.start')} icon="play" onPress={() => openPlanItem(next)} />
        : <Text style={styles.ok}>🎉 {t('loop.plan.allDone')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radii.large, padding: 16, gap: 8, ...shadow },
  hello: { fontSize: 19, fontWeight: '900', color: colors.primaryDark },
  goal: { color: colors.primary, fontWeight: '800' },
  kicker: { color: colors.muted, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  muted: { color: colors.muted },
  trends: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  trend: { fontWeight: '900' },
  item: { color: colors.text, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  total: { color: colors.primary, fontWeight: '900' },
  ok: { color: colors.success, fontWeight: '800' },
});
