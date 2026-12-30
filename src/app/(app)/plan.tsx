// Plan de esta semana (completo) y resumen de la semana anterior. Nada se calcula en la app:
// get_weekly_plan(0) crea/lee el plan y mide el avance; get_weekly_plan(1) lee el de la semana pasada (sin crearlo).
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { PlanItemRow, usePlanItemText } from '@/components/progress/WeeklyPlanCard';
import { Button, ProgressBar } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { getWeeklyPlan, type WeeklyPlan } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function PlanScreen() {
  const { t } = useI18n();
  const text = usePlanItemText();
  const insets = useSafeAreaInsets();
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [last, setLast] = useState<WeeklyPlan | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [now, prev] = await Promise.all([getWeeklyPlan(0), getWeeklyPlan(1).catch(() => null)]);
      setPlan(now);
      setLast(prev);
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!plan) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  const total = plan.total ?? plan.items.length;
  const completed = plan.completed ?? 0;
  const lastDone = last?.items.filter((i) => i.status === 'completed').length ?? 0;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.primary}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <Text style={styles.muted}>{t('loop.plan.subtitle')}</Text>
      {!!(plan as { budget?: number | null }).budget && (
        <Text style={styles.rowText}>{t('usage.coach.available', { n: String((plan as { budget?: number }).budget) })}</Text>
      )}
      <View style={styles.card}>
        <View style={styles.header}>
          <Text style={styles.big}>{t('loop.plan.progress', { done: String(completed), total: String(total) })}</Text>
          {(plan.minutes_left ?? 0) > 0 && <Text style={styles.minutes}>{t('loop.plan.minutesLeft', { n: String(plan.minutes_left) })}</Text>}
        </View>
        {total > 0 && <ProgressBar value={completed / total} color={colors.success} />}
        {total > 0 && completed === total && <Text style={styles.ok}>🎉 {t('loop.plan.allDone')}</Text>}
        {plan.items.map((it, i) => <PlanItemRow key={`${it.kind}-${it.key ?? i}`} item={it} />)}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>{t('loop.plan.lastWeek')}</Text>
        {!last?.exists || last.items.length === 0 ? (
          <Text style={styles.muted}>{t('loop.plan.noLastWeek')}</Text>
        ) : (
          <>
            <Text style={styles.rowText}>{t('loop.plan.lastWeekSummary', { done: String(lastDone), total: String(last.items.length) })}</Text>
            {last.items.map((it, i) => (
              <Text key={`${it.kind}-${it.key ?? i}`} style={styles.lastRow} numberOfLines={2}>
                {it.status === 'completed' ? '✓' : '•'} {text.title(it)} · {text.progress(it)}
              </Text>
            ))}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  big: { fontSize: 20, fontWeight: '900', color: colors.primaryDark },
  minutes: { color: colors.primary, fontWeight: '800' },
  section: { color: colors.muted, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  muted: { color: colors.muted, lineHeight: 20 },
  ok: { color: colors.success, fontWeight: '800' },
  rowText: { color: colors.text, fontWeight: '700' },
  lastRow: { color: colors.text },
});
