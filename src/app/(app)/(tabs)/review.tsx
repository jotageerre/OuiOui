// REPASAR: el «Repaso de hoy» del Review Engine (FSRS vencidas → errores → competencias débiles),
// el detalle de tarjetas FSRS y el límite de nuevas por día. Nunca bloquea: siempre se puede estudiar más.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionCard, Chip, ScreenHeader, SectionTitle } from '@/components/kit';
import { ReviewPlanCard } from '@/components/progress/ReviewPlanCard';
import { VocabSuggestionsCard } from '@/components/progress/VocabSuggestionsCard';
import { Mascot } from '@/components/Mascot';
import { Button } from '@/components/ui';
import { colors, shadow, radii } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import * as cache from '@/lib/cache';
import { getReviewPlan, type ReviewPlan } from '@/lib/progress';
import type { ReviewSummary } from '@/lib/study-types';
import { getReviewSummary } from '@/lib/vocab';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

const NEW_PER_DAY = [10, 20, 30, 50] as const;

export default function ReviewScreen() {
  const { t } = useI18n();
  const { username, prefs, setPrefs, refreshReviewCounts } = useGame();
  const [summary, setSummary] = useState<ReviewSummary | null>(() => cache.peek<ReviewSummary>('reviewSummary'));
  const [plan, setPlan] = useState<ReviewPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [s, p] = await Promise.allSettled([getReviewSummary(), getReviewPlan()]);
    if (s.status === 'fulfilled') setSummary(s.value); // si falla, se mantiene lo último cargado
    if (p.status === 'fulfilled') {
      setPlan(p.value);
      setPlanError(null);
    } else setPlanError(loadErrorMessage(p.reason));
    refreshReviewCounts();
  }, [refreshReviewCounts]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function setNewPerDay(n: (typeof NEW_PER_DAY)[number]) {
    await setPrefs({ dailyNewCards: n }).catch(() => {});
    load();
  }

  const c = summary?.counts;
  const pending = c ? c.new + c.learning + c.review : 0;
  const done = c !== undefined && pending === 0;

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('vocab.review.title')} subtitle={t('vocab.review.subtitle')} />
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        <ReviewPlanCard plan={plan} error={planError} />
        {/* Vocabulario desde los errores: solo entra en FSRS si se confirma */}
        <VocabSuggestionsCard onAdded={load} />

        <View style={styles.today}>
          <Text style={styles.hello}>Bonjour{username ? `, ${username}` : ''}</Text>
          {done ? (
            <>
              <Mascot mood="cheer" size={90} message={t('vocab.review.doneToday')} />
              <Text style={styles.muted}>
                {c && c.reviewed_today > 0 ? t('vocab.review.reviewedToday', { count: c.reviewed_today }) : t('vocab.review.nothingDue')}
                {c && c.new_available > 0 ? t('vocab.review.learnMoreHint') : ''}
              </Text>
              {c && c.new_available > 0 && (
                <Button title={t('vocab.review.learnFive')} onPress={() => router.push({ pathname: '/flashcards', params: { extra: '5' } })}
                  variant="secondary" icon="plus" />
              )}
            </>
          ) : (
            <>
              <Text style={styles.todayTitle}>{t('vocab.review.youHave')}</Text>
              <View style={styles.counts}>
                <Count value={c?.new ?? 0} label={t('vocab.review.countNew')} color={colors.sky} />
                <Count value={c?.learning ?? 0} label={t('vocab.review.countLearning')} color={colors.secondary} />
                <Count value={c?.review ?? 0} label={t('vocab.review.countReview')} color={colors.success} />
              </View>
              <Button title={t('vocab.review.start')} onPress={() => router.push('/flashcards')} variant="primary" icon="play" disabled={!c} />
              {(c?.review_postponed ?? 0) > 0 && (
                <Text style={styles.postponed}>
                  {t('vocab.review.postponed', { limit: String(c?.daily_review_limit ?? ''), count: String(c?.review_postponed ?? 0) })}
                </Text>
              )}
            </>
          )}
        </View>

        <ActionCard icon="alert-circle-outline" color={colors.caution} title={t('vocab.review.myErrors')}
          subtitle={t('vocab.review.myErrorsSubtitle')} onPress={() => router.push('/errors')} />

        {/* Límite de nuevas por día */}
        <SectionTitle title={t('vocab.review.newPerDay')} />
        <Text style={styles.muted}>{t('vocab.review.newPerDayHint')}</Text>
        <View style={styles.row}>
          {NEW_PER_DAY.map((n) => (
            <Chip key={n} label={String(n)} selected={prefs.dailyNewCards === n} onPress={() => setNewPerDay(n)} />
          ))}
        </View>

        <View style={styles.legend}>
          <MaterialCommunityIcons name="information-outline" size={18} color={colors.muted} />
          <Text style={styles.legendText}>
            {t('misc.reviewLegend')}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Count({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={styles.count} accessibilityLabel={`${value} ${label}`}>
      <View style={[styles.countDot, { backgroundColor: color }]} />
      <Text style={[styles.countValue, { color }]}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  today: { backgroundColor: colors.card, borderRadius: 22, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border, ...shadow, shadowOpacity: 0.06 },
  hello: { fontSize: 22, fontWeight: '900', color: colors.text },
  todayTitle: { fontWeight: '800', color: colors.muted },
  counts: { flexDirection: 'row', gap: 10 },
  count: { flex: 1, alignItems: 'center', gap: 2, borderWidth: 1, borderColor: colors.border, borderRadius: radii.medium, paddingVertical: 12, backgroundColor: colors.background },
  postponed: { color: colors.muted, fontSize: 13, marginTop: 4 },
  countDot: { width: 10, height: 10, borderRadius: 5, marginBottom: 2 },
  countValue: { fontSize: 28, fontWeight: '900' },
  countLabel: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  legend: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 8 },
  legendText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 19 },
});
