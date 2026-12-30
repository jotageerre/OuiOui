// Evolución de un concepto: esta semana día a día, últimas 8 semanas, últimos 6 meses, histórico,
// precisión de los 30 días anteriores frente a los últimos 7, errores frecuentes y respuestas falladas.
// Una sola llamada: get_concept_history(concepto). Gráficos sencillos con barras (sin librerías).
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, SectionTitle } from '@/components/kit';
import { Button } from '@/components/ui';
import { pct, STATUS_COLOR, useTrendText } from '@/components/progress/mistakeUi';
import { colors, radius } from '@/constants/theme';
import { getConceptHistory, type ConceptHistory } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function ConceptHistoryScreen() {
  const { t, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const trendText = useTrendText();
  const { concept } = useLocalSearchParams<{ concept: string }>();
  const [h, setH] = useState<ConceptHistory | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setH(await getConceptHistory(concept));
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, [concept]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!h) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  const s = h.state;
  const weekdays = t('progress.mistakes.weekdays').split(',');
  const monthName = (iso: string) => formatDate(iso.slice(0, 10), 'monthYear').split(' ')[0];
  const dayMonth = (iso: string) => formatDate(iso.slice(0, 10), 'dayMonth');
  const startPractice = () => router.push({ pathname: '/session', params: { review: 'concept', key: h.concept, title: h.label ?? h.concept } });

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: h.label ?? h.concept }} />
      {!s || s.total_attempts === 0 ? (
        <Text style={styles.muted}>{t('progress.mistakes.detail.noData')}</Text>
      ) : (
        <>
          {/* Estado actual */}
          <View style={styles.card}>
            <View style={styles.headRow}>
              <Text style={[styles.status, { color: STATUS_COLOR[s.status], borderColor: STATUS_COLOR[s.status] }]}>{t(`progress.mistakes.status.${s.status}`)}</Text>
              <Text style={[styles.active, s.active_errors === 0 && { color: colors.success }]}>
                {s.active_errors > 0 ? t('progress.mistakes.active', { count: s.active_errors }) : t('progress.mistakes.activeNone')}
              </Text>
            </View>
            {s.recent_accuracy !== null && <Text style={styles.body}>{t('progress.mistakes.recentAccuracy', { n: String(pct(s.recent_accuracy)) })}</Text>}
            {s.streak_correct > 0 && <Text style={styles.body}>{t('progress.mistakes.streak', { count: s.streak_correct })}</Text>}
            <Text style={[styles.body, s.trend !== null && s.trend >= 5 && { color: colors.success }, s.trend !== null && s.trend <= -5 && { color: colors.error }]}>
              {trendText(s.trend)}
            </Text>
            <Text style={styles.muted}>
              {s.prev30_accuracy !== null && s.last7_accuracy !== null
                ? t('progress.mistakes.detail.compare', { then: `${pct(s.prev30_accuracy)} %`, now: `${pct(s.last7_accuracy)} %` })
                : t('progress.mistakes.detail.noCompare')}
            </Text>
          </View>

          {/* Esta semana, día a día */}
          <SectionTitle title={t('progress.mistakes.detail.week')} />
          <Bars items={h.days.map((d, i) => ({ key: d.date, label: weekdays[i] ?? '', correct: d.correct, incorrect: d.incorrect }))} />

          <SectionTitle title={t('progress.mistakes.detail.weeks')} />
          <Bars items={h.weeks.map((w) => ({ key: w.week, label: dayMonth(w.week), correct: w.correct, incorrect: w.incorrect }))} small />

          <SectionTitle title={t('progress.mistakes.detail.months')} />
          <Bars items={h.months.map((m) => ({ key: m.month, label: monthName(m.month), correct: m.correct, incorrect: m.incorrect }))} />

          {/* Histórico (nunca se borra) */}
          <View style={styles.card}>
            <Text style={styles.kicker}>{t('progress.mistakes.detail.totals')}</Text>
            <Text style={styles.body}>
              {t('progress.mistakes.detail.totalLine', {
                attempts: t('progress.mistakes.attempts', { count: s.total_attempts }),
                correct: t('progress.mistakes.correct', { count: s.total_correct }),
                incorrect: t('progress.mistakes.incorrect', { count: s.historical_errors }),
              })}
            </Text>
          </View>
        </>
      )}

      {h.common_errors.length > 0 && (
        <>
          <SectionTitle title={t('progress.mistakes.detail.commonErrors')} />
          {h.common_errors.map((e) => (
            <View key={e.error_type} style={styles.card}>
              <Text style={styles.body}>{t('progress.mistakes.incorrect', { count: e.count })}</Text>
              {e.sample?.wrong && <Text style={styles.wrong}>{e.sample.wrong}</Text>}
              {e.sample?.right && <Text style={styles.right}>→ {e.sample.right}</Text>}
              {e.sample?.note && <Text style={styles.muted}>{e.sample.note}</Text>}
            </View>
          ))}
        </>
      )}

      {h.examples.length > 0 && (
        <>
          <SectionTitle title={t('progress.mistakes.detail.examples')} />
          {h.examples.map((x) => (
            <View key={x.at} style={styles.card}>
              <Text style={styles.body}>{x.prompt}</Text>
              {!!x.context && <Text style={styles.context}>{x.context}</Text>}
              {!!x.answer && <Text style={styles.wrong}>{t('progress.mistakes.detail.yourAnswer', { text: x.answer })}</Text>}
              <Text style={styles.right}>{t('progress.mistakes.detail.correctAnswer', { text: x.correct })}</Text>
              {x.fixed_later && <Text style={[styles.muted, { color: colors.success }]}>{t('progress.mistakes.detail.fixedLater')}</Text>}
            </View>
          ))}
        </>
      )}

      {h.can_practice ? <Button title={t('progress.mistakes.practice')} icon="play" onPress={startPractice} />
        : <Text style={styles.muted}>{t('progress.mistakes.noExercises')}</Text>}
    </ScrollView>
  );
}

/** Barras apiladas aciertos (verde) / errores (rojo), con su número. */
function Bars({ items, small }: { items: { key: string; label: string; correct: number; incorrect: number }[]; small?: boolean }) {
  const { t } = useI18n();
  const max = Math.max(1, ...items.map((i) => i.correct + i.incorrect));
  const H = 70;
  return (
    <View style={styles.chart}>
      <View style={styles.bars}>
        {items.map((i) => (
          <View key={i.key} style={styles.barCol}
            accessible accessibilityLabel={`${i.label}: ${t('progress.mistakes.correct', { count: i.correct })}, ${t('progress.mistakes.incorrect', { count: i.incorrect })}`}>
            <Text style={styles.barNum}>{i.correct + i.incorrect > 0 ? `${i.correct}/${i.incorrect}` : ''}</Text>
            <View style={{ height: H, justifyContent: 'flex-end' }}>
              <View style={{ height: (i.incorrect / max) * H, backgroundColor: colors.error, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
              <View style={{ height: (i.correct / max) * H, backgroundColor: colors.success }} />
              {i.correct + i.incorrect === 0 && <View style={{ height: 2, backgroundColor: colors.border }} />}
            </View>
            <Text style={[styles.barLabel, small && { fontSize: 9 }]} numberOfLines={1}>{i.label}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.legend}>
        <Text style={{ color: colors.success }}>■</Text> {t('progress.mistakes.detail.legendCorrect')}   <Text style={{ color: colors.error }}>■</Text> {t('progress.mistakes.detail.legendIncorrect')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 4, borderWidth: 1, borderColor: colors.border },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  status: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, fontWeight: '800', fontSize: 12, overflow: 'hidden' },
  active: { color: colors.accent, fontWeight: '900' },
  kicker: { color: colors.muted, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4 },
  body: { color: colors.text, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  context: { color: colors.primaryDark, fontWeight: '700' },
  wrong: { color: colors.error, fontWeight: '700' },
  right: { color: colors.success, fontWeight: '800' },
  chart: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 8, borderWidth: 1, borderColor: colors.border },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  barCol: { flex: 1, alignItems: 'stretch', gap: 2 },
  barNum: { fontSize: 9, color: colors.muted, textAlign: 'center', minHeight: 12 },
  barLabel: { fontSize: 11, color: colors.muted, textAlign: 'center' },
  legend: { color: colors.muted, fontSize: 11 },
});
