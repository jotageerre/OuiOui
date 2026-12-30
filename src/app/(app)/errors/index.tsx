// Mis errores (Carnet d'erreurs): un elemento por concepto, con lo que pasó en el periodo elegido
// (Semana · Mes · Todo) y el estado del modelo de dominio del servidor:
//   errores activos  = lo que todavía conviene trabajar (baja al acertar; más si aciertas en días distintos)
//   histórico        = todos los fallos de siempre (nunca se borra)
// Una sola llamada: get_mistake_dashboard(periodo). Nada se calcula en la app.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Chip, EmptyState, SectionTitle } from '@/components/kit';
import { Button } from '@/components/ui';
import { pct, STATUS_COLOR, useTrendText } from '@/components/progress/mistakeUi';
import { colors, radius } from '@/constants/theme';
import { getMistakeDashboard, PERIODS, type DashboardConcept, type MistakeDashboard, type Period } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function ErrorsScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<Period>('week');
  const [data, setData] = useState<MistakeDashboard | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (p: Period) => {
    try {
      setData(await getMistakeDashboard(p));
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(period); }, [load, period]));

  const active = useMemo(() => (data?.concepts ?? []).filter((m) => m.status !== 'mastered'), [data]);
  const mastered = useMemo(() => (data?.concepts ?? []).filter((m) => m.status === 'mastered'), [data]);

  if (!data) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={() => load(period)} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  if (data.concepts.length === 0) {
    return (
      <EmptyState title={t('progress.mistakes.emptyTitle')} message={t('progress.mistakes.emptyBody')}
        action={<Button title={t('common.back')} onPress={() => router.back()} />} />
    );
  }

  const s = data.summary;
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(period); setRefreshing(false); }} tintColor={colors.primary} />}>
      <View style={styles.periods} accessibilityRole="tablist">
        {PERIODS.map((p) => (
          <Chip key={p} label={t(`progress.mistakes.period.${p}`)} selected={p === period} onPress={() => setPeriod(p)} />
        ))}
      </View>

      {/* Resumen del periodo */}
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>{t(`progress.mistakes.periodTitle.${period}`)}</Text>
        <Text style={styles.summaryLine}>
          {t('progress.mistakes.summary', {
            attempts: t('progress.mistakes.attempts', { count: s.attempts }),
            correct: t('progress.mistakes.correct', { count: s.correct }),
            incorrect: t('progress.mistakes.incorrect', { count: s.incorrect }),
          })}
        </Text>
        <Text style={styles.meta}>{s.accuracy !== null ? t('progress.mistakes.accuracy', { n: String(pct(s.accuracy)) }) : t('progress.mistakes.accuracyNone')}</Text>
        {data.improved.length > 0 && <Text style={[styles.meta, { color: colors.success }]}>{t('progress.mistakes.improvedList', { list: data.improved.map((x) => x.label).join(', ') })}</Text>}
        {data.declined.length > 0 && <Text style={[styles.meta, { color: colors.error }]}>{t('progress.mistakes.declinedList', { list: data.declined.map((x) => x.label).join(', ') })}</Text>}
      </View>
      <Text style={styles.help}>{t('progress.mistakes.activeHelp')}</Text>

      {active.map((m) => <ConceptCard key={m.concept} m={m} period={period} />)}
      {mastered.length > 0 && (
        <>
          <SectionTitle title={t('progress.mistakes.masteredSection')} />
          {mastered.map((m) => <ConceptCard key={m.concept} m={m} period={period} />)}
        </>
      )}
    </ScrollView>
  );
}

function ConceptCard({ m, period }: { m: DashboardConcept; period: Period }) {
  const { t } = useI18n();
  const trendText = useTrendText();
  const category = (['grammar', 'vocabulary', 'listening', 'translation', 'writing', 'speaking'] as const).find((c) => c === m.category);
  const acc = pct(m.period_accuracy);
  return (
    <View style={[styles.item, m.status === 'mastered' && { opacity: 0.8 }]}>
      <Pressable onPress={() => router.push({ pathname: '/errors/[concept]', params: { concept: m.concept } })}
        accessibilityRole="button" accessibilityLabel={`${m.label}. ${t('progress.mistakes.details')}`} style={{ gap: 6 }}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{m.label}</Text>
            {category && <Text style={styles.meta}>{t(`progress.mistakes.categories.${category}`)}</Text>}
          </View>
          <View style={[styles.status, { borderColor: STATUS_COLOR[m.status] }]}>
            <Text style={[styles.statusText, { color: STATUS_COLOR[m.status] }]}>{t(`progress.mistakes.status.${m.status}`)}</Text>
          </View>
        </View>

        {/* Periodo elegido */}
        <Text style={styles.kicker}>{t(`progress.mistakes.periodTitle.${period}`)}</Text>
        <View style={styles.row}>
          <Text style={styles.ok}>{t('progress.mistakes.correct', { count: m.period_correct })}</Text>
          <Text style={styles.ko}>{t('progress.mistakes.incorrect', { count: m.period_incorrect })}</Text>
        </View>
        <Text style={styles.meta}>{acc !== null ? t('progress.mistakes.accuracy', { n: String(acc) }) : t('progress.mistakes.accuracyNone')}</Text>
        <Text style={[styles.meta, m.trend !== null && m.trend >= 5 && { color: colors.success }, m.trend !== null && m.trend <= -5 && { color: colors.error }]}>
          {trendText(m.trend)}
        </Text>

        {/* Estado: activos (lo pendiente) e histórico (no se borra) */}
        <View style={styles.row}>
          <Text style={[styles.active, m.active_errors === 0 && { color: colors.success }]}>
            {m.active_errors > 0 ? t('progress.mistakes.active', { count: m.active_errors }) : t('progress.mistakes.activeNone')}
          </Text>
          <Text style={styles.meta}>{t('progress.mistakes.historical', { count: m.historical_errors })}</Text>
        </View>
        <Text style={styles.link}>{t('progress.mistakes.details')} ›</Text>
      </Pressable>
      {m.can_practice ? (
        <Button title={t('progress.mistakes.practice')} variant={m.status === 'mastered' ? 'secondary' : 'primary'} icon="play"
          onPress={() => router.push({ pathname: '/session', params: { review: 'concept', key: m.concept, title: m.label } })} />
      ) : (
        <Text style={styles.meta}>{t('progress.mistakes.noExercises')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  periods: { flexDirection: 'row', gap: 8 },
  summary: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 4, borderWidth: 1, borderColor: colors.border },
  summaryTitle: { fontWeight: '900', color: colors.text, fontSize: 16 },
  summaryLine: { color: colors.text, fontWeight: '700' },
  help: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  item: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  label: { fontWeight: '900', color: colors.text, fontSize: 16 },
  kicker: { color: colors.muted, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'baseline' },
  ok: { color: colors.success, fontWeight: '800' },
  ko: { color: colors.error, fontWeight: '800' },
  active: { color: colors.accent, fontWeight: '900' },
  status: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  statusText: { fontWeight: '800', fontSize: 12 },
  meta: { color: colors.muted, fontSize: 12 },
  link: { color: colors.primary, fontWeight: '800', fontSize: 13 },
});
