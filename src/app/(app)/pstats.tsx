// ESTADÍSTICAS DE PRÁCTICA de los modos nuevos + conceptos a reforzar + logros (todo derivado de datos locales).
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, ProgressBar } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { activityById } from '@/content/expression';
import { lessonForConcept } from '@/content/tenses';
import { useI18n } from '@/i18n';
import { loadReading } from '@/lib/alaune';
import { resolveCard } from '@/lib/cartes/resolve';
import { loadProgress } from '@/lib/cartes/store';
import { loadHistory } from '@/lib/expression/store';
import { buildStats, type Stats } from '@/lib/stats/core';

const nowMs = () => Date.now();

export default function PracticeStatsScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const { game, weekly } = useGame();
  const userId = session?.user.id ?? 'anon';
  const [stats, setStats] = useState<Stats | null>(null);

  useFocusEffect(useCallback(() => {
    let alive = true;
    Promise.all([loadProgress(userId), loadHistory(userId), loadReading(userId)]).then(([cartes, attempts, reading]) => {
      if (!alive) return;
      setStats(buildStats({
        cartes, attempts, reading, now: nowMs(),
        conceptOf: (id) => resolveCard(id)?.concept ?? null,
        kindOf: (id) => activityById(id)?.kind ?? null,
      }));
    });
    return () => { alive = false; };
  }, [userId]));

  if (!stats) return <View style={styles.screen} />;
  const empty = stats.sessions === 0 && stats.expressionAnswers === 0 && stats.readingDone === 0;
  const tiles: [string, string][] = [
    [t('preBeta.pstats.mastered'), String(stats.cardsMastered)],
    [t('preBeta.pstats.passed'), String(stats.distinctCardsPassed)],
    [t('preBeta.pstats.accuracy'), stats.accuracy === null ? '—' : `${stats.accuracy} %`],
    [t('preBeta.pstats.time'), t('preBeta.pstats.minutes', { n: Math.round(stats.studySeconds / 60) })],
    [t('preBeta.pstats.verbs'), String(stats.verbsPracticed)],
    [t('preBeta.pstats.descriptions'), String(stats.imageDescriptions)],
    [t('preBeta.pstats.opinions'), String(stats.opinionAnswers)],
    [t('preBeta.pstats.reading'), String(stats.readingDone)],
  ];
  const maxTrend = 100;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>{t('preBeta.pstats.note')}</Text>
      {empty && <Text style={styles.empty}>{t('preBeta.pstats.empty')}</Text>}

      <View style={styles.tiles}>
        {tiles.map(([label, value]) => (
          <View key={label} style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
            <Text style={styles.tileValue}>{value}</Text>
            <Text style={styles.tileLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <Card style={{ gap: 4 }}>
        <Text style={styles.h}>{t('preBeta.pstats.week')}</Text>
        <Text style={styles.body}>{t('preBeta.pstats.weekDays', { n: stats.weekActiveDays })}</Text>
        <Text style={styles.body}>{t('preBeta.pstats.weekMinutes', { n: Math.round(stats.weekSeconds / 60) })}</Text>
        {game && <Text style={styles.body}>{t('preBeta.pstats.xpToday', { done: Math.min(game.today_xp, game.daily_goal_xp), goal: game.daily_goal_xp })}</Text>}
        {weekly.length > 0 && <ProgressBar value={Math.min(1, weekly.reduce((n, d) => n + (d.points > 0 ? 1 : 0), 0) / 7)} color={colors.success} />}
      </Card>

      {stats.writingTrend.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Text style={styles.h}>{t('preBeta.pstats.trend')}</Text>
          <Text style={styles.muted}>{t('preBeta.pstats.trendNote')}</Text>
          <View style={styles.bars} accessible accessibilityLabel={stats.writingTrend.map((x) => x.total).join(', ')}>
            {stats.writingTrend.map((x) => (
              <View key={x.at} style={styles.barWrap}>
                <Text style={styles.barLabel}>{x.total}</Text>
                <View style={[styles.bar, { height: Math.max(6, (x.total / maxTrend) * 80) }]} />
              </View>
            ))}
          </View>
        </Card>
      )}

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>{t('preBeta.pstats.srs.title')}</Text>
        <Text style={styles.muted}>{t('preBeta.pstats.srs.note')}</Text>
        {stats.srs.due + stats.srs.learned + stats.srs.upcoming.day7 === 0 ? <Text style={styles.muted}>{t('preBeta.pstats.srs.none')}</Text> : (
          <>
            <Text style={styles.body}>{t('preBeta.pstats.srs.due')}: <Text style={styles.strong}>{stats.srs.due}</Text> · {t('preBeta.pstats.srs.learned')}: <Text style={styles.strong}>{stats.srs.learned}</Text> · {t('preBeta.pstats.srs.mastered')}: <Text style={styles.strong}>{stats.srs.mastered}</Text></Text>
            <Text style={styles.body}>{t('preBeta.pstats.srs.upcoming')}: {t('preBeta.pstats.srs.next1', { n: stats.srs.upcoming.day1 })} · {t('preBeta.pstats.srs.next3', { n: stats.srs.upcoming.day3 })} · {t('preBeta.pstats.srs.next7', { n: stats.srs.upcoming.day7 })}</Text>
          </>
        )}
        {stats.srs.due > 0 && <Button title={t('preBeta.pstats.srs.practiceDue')} icon="cards-outline" variant="secondary" onPress={() => router.push('/cartes' as Href)} />}
        {stats.masteryHistory.length > 1 && (
          <View accessible accessibilityLabel={`${t('preBeta.pstats.srs.evolution')}: ${stats.masteryHistory.map((h) => t('preBeta.pstats.srs.evoItem', { learned: h.learned, mastered: h.mastered })).join('; ')}`}>
            <Text style={styles.strong}>{t('preBeta.pstats.srs.evolution')}</Text>
            <View style={styles.bars}>
              {stats.masteryHistory.map((h) => (
                <View key={h.at} style={styles.barWrap}>
                  <Text style={styles.barLabel}>{h.learned}</Text>
                  <View style={[styles.bar, { height: Math.max(6, (h.learned / Math.max(...stats.masteryHistory.map((x) => x.learned), 1)) * 70) }]} />
                </View>
              ))}
            </View>
          </View>
        )}
        {stats.frequentErrors.length > 0 && (
          <>
            <Text style={styles.strong}>{t('preBeta.pstats.srs.frequent')}</Text>
            {stats.frequentErrors.map((e) => { const c = resolveCard(e.id); return c ? <Text key={e.id} style={styles.body}>{c.es} → {c.fr} · {t('preBeta.pstats.srs.frequentItem', { n: e.fails })}</Text> : null; })}
          </>
        )}
      </Card>

      <Card style={{ gap: 8 }}>
        <Text style={styles.h}>{t('preBeta.pstats.weak')}</Text>
        {stats.weakConcepts.length === 0 ? <Text style={styles.muted}>{t('preBeta.pstats.weakEmpty')}</Text> : stats.weakConcepts.map((w) => {
          const lesson = lessonForConcept(w.concept);
          return (
            <View key={w.concept} style={styles.weak}>
              <Text style={styles.strong}>{lesson?.title ?? w.concept}</Text>
              <Text style={styles.muted}>{w.concept} · ×{w.count}</Text>
              <View style={styles.row}>
                <Button title={t('preBeta.pstats.practiceConcept')} variant="secondary" icon="cards-outline" style={{ flex: 1 }}
                  onPress={() => router.push({ pathname: '/cartes', params: { concept: w.concept } } as unknown as Href)} />
                {lesson && <Button title={t('preBeta.pstats.seeLesson')} variant="ghost" icon="book-open-variant" style={{ flex: 1 }}
                  onPress={() => router.push({ pathname: '/tenses/[id]', params: { id: lesson.id } } as unknown as Href)} />}
              </View>
            </View>
          );
        })}
        <Button title={t('preBeta.pstats.openErrors')} variant="ghost" onPress={() => router.push('/errors' as Href)} />
      </Card>

      <Card style={{ gap: 8 }}>
        <Text style={styles.h}>{t('preBeta.pstats.achievements')}</Text>
        <Text style={styles.muted}>{t('preBeta.pstats.achNote')}</Text>
        {stats.achievements.map((a) => (
          <View key={a.id} accessibilityLabel={`${t(`preBeta.pstats.ach.${a.id}` as 'preBeta.pstats.ach.first_deck')}: ${a.unlocked ? t('preBeta.pstats.unlocked') : t('preBeta.pstats.progress', { value: a.value, target: a.target })}`}>
            <View style={styles.row}>
              <Text style={[styles.strong, { flex: 1 }]}>{a.unlocked ? '🏅 ' : ''}{t(`preBeta.pstats.ach.${a.id}` as 'preBeta.pstats.ach.first_deck')}</Text>
              <Text style={styles.muted}>{a.unlocked ? t('preBeta.pstats.unlocked') : t('preBeta.pstats.progress', { value: a.value, target: a.target })}</Text>
            </View>
            <ProgressBar value={a.value / a.target} color={a.unlocked ? colors.success : colors.primary} />
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  h: { fontWeight: '900', fontSize: 17, color: colors.text },
  body: { color: colors.text, lineHeight: 21 },
  strong: { fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, lineHeight: 19, fontSize: 13 },
  empty: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: 14, fontWeight: '700' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 2 },
  tileValue: { fontSize: 26, fontWeight: '900', color: colors.primaryDark },
  tileLabel: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 108 },
  barWrap: { alignItems: 'center', justifyContent: 'flex-end', flex: 1 },
  bar: { width: '70%', backgroundColor: colors.primary, borderRadius: 6 },
  barLabel: { fontSize: 11, color: colors.muted, fontWeight: '800' },
  weak: { gap: 4, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
