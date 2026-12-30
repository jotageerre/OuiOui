// Mi progreso: competencias (con «datos insuficientes» cuando toca), lo que más fallas y el informe
// de la semana. Primero lo accionable; el «por qué» se puede desplegar. Una petición por bloque, en paralelo.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionCard, Banner, Chip, SectionTitle } from '@/components/kit';
import { Button, ProgressBar } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { getMistakes, getSkillMap, getWeeklyReport, type Mistake, type SkillScore, type WeeklyReport } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function ProgressScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [skills, setSkills] = useState<SkillScore[] | null>(null);
  const [mistakes, setMistakes] = useState<Mistake[] | null>(null);
  const [week, setWeek] = useState<WeeklyReport | null>(null);
  const [offset, setOffset] = useState(0);
  const [failed, setFailed] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (weekOffset: number) => {
    const [s, m, w] = await Promise.allSettled([getSkillMap(), getMistakes(), getWeeklyReport(weekOffset)]);
    if (s.status === 'fulfilled') setSkills(s.value);
    if (m.status === 'fulfilled') setMistakes(m.value);
    if (w.status === 'fulfilled') setWeek(w.value);
    setFailed([s, m, w].every((r) => r.status === 'rejected') ? (s.status === 'rejected' ? s.reason ?? true : true) : null);
  }, []);

  useFocusEffect(useCallback(() => { load(offset); }, [load, offset]));

  const top = (mistakes ?? []).filter((m) => m.status !== 'mastered').slice(0, 3);

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(offset); setRefreshing(false); }} tintColor={colors.primary} />}>
      <Text style={styles.subtitle}>{t('progress.subtitle')}</Text>
      {!!failed && (
        <>
          <Banner tone="error" message={loadErrorMessage(failed)} />
          <Button title={t('common.retry')} onPress={() => load(offset)} icon="refresh" />
        </>
      )}

      {/* ¿Dónde se equivoca? Lo primero: qué practicar */}
      {top.length > 0 && (
        <>
          <SectionTitle title={t('progress.mistakes.title')} action={
            <Pressable onPress={() => router.push('/errors')} hitSlop={8} accessibilityRole="link" accessibilityLabel={t('a11y.seeAllMistakes')}>
              <MaterialCommunityIcons name="chevron-right" size={24} color={colors.primary} />
            </Pressable>} />
          {top.map((m) => (
            <ActionCard key={m.concept} icon="target" color={colors.primary} title={m.label}
              subtitle={`${t('progress.mistakes.count', { count: m.errors })} · ${t(`progress.mistakes.status.${m.status}`)}`}
              onPress={() => router.push({ pathname: '/session', params: { review: 'concept', key: m.concept, title: m.label } })} />
          ))}
        </>
      )}

      {/* ¿Qué sabe? */}
      <SectionTitle title={t('progress.skills.title')} />
      <SkillMap skills={skills} />

      {/* Esta semana */}
      <SectionTitle title={t('progress.week.title')} />
      <View style={styles.row}>
        <Chip label={t('progress.week.current')} selected={offset === 0} onPress={() => setOffset(0)} />
        <Chip label={t('progress.week.previous')} selected={offset === 1} onPress={() => setOffset(1)} />
      </View>
      <WeekReport week={week} />
    </ScrollView>
  );
}

function SkillMap({ skills }: { skills: SkillScore[] | null }) {
  const { t } = useI18n();
  const [how, setHow] = useState(false);
  if (!skills) return <ActivityIndicator color={colors.primary} />;
  return (
    <View style={styles.card}>
      <Text style={styles.muted}>{t('progress.skills.hint')}</Text>
      <Text style={styles.small}>{t('loop.compare.title')}</Text>
      {skills.map((s) => (
        <View key={s.skill} style={{ gap: 4 }} accessible
          accessibilityLabel={`${t(`progress.skills.names.${s.skill}`)}: ${s.score === null ? t('progress.skills.insufficient') : `${s.score} %`}`}>
          <View style={styles.skillHead}>
            <Text style={styles.skillName}>{t(`progress.skills.names.${s.skill}`)}</Text>
            {s.score === null
              ? <Text style={styles.insufficient}>{t('progress.skills.insufficient')}</Text>
              : <Text style={styles.score}>{s.score} %</Text>}
          </View>
          {s.score !== null ? (
            <>
              <ProgressBar value={s.score / 100} color={s.score >= 75 ? colors.success : s.score >= 55 ? colors.caution : colors.error} height={8} />
              <ThirtyDays skill={s} />
            </>
          ) : <Text style={styles.small}>{t('progress.skills.insufficientHint')}</Text>}
        </View>
      ))}
      <Text style={styles.small}>{t('progress.skills.pronunciationNote')}</Text>
      <Pressable onPress={() => setHow((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: how }} style={styles.howRow}>
        <MaterialCommunityIcons name={how ? 'chevron-up' : 'information-outline'} size={18} color={colors.primary} />
        <Text style={styles.howTitle}>{t('progress.skills.howTitle')}</Text>
      </Pressable>
      {how && <Text style={styles.muted}>{t('progress.skills.how')}</Text>}
    </View>
  );
}

// «Hace 30 días → Ahora» con la misma fuente que el mapa (_skill_scores): sin cifra antigua si entonces no
// había datos suficientes. ±3 puntos o menos = estable.
function ThirtyDays({ skill: s }: { skill: SkillScore }) {
  const { t } = useI18n();
  if (s.score === null) return null;
  if (!s.sufficient_30d || s.score_30d === null || s.score_30d === undefined || s.trend === null) {
    return <Text style={styles.small}>{t('loop.compare.then')}: {t('loop.compare.insufficient')}</Text>;
  }
  const dir = s.trend > 3 ? 'up' : s.trend < -3 ? 'down' : 'flat';
  const color = dir === 'up' ? colors.success : dir === 'down' ? colors.error : colors.muted;
  return (
    <Text style={[styles.trend, { color }]}>
      {t('loop.compare.then')} {s.score_30d} % → {t('loop.compare.now')} {s.score} % · {t(`loop.compare.${dir}`)}
    </Text>
  );
}

function WeekReport({ week }: { week: WeeklyReport | null }) {
  const { t, formatNumber } = useI18n();
  if (!week) return <ActivityIndicator color={colors.primary} />;
  if (week.days_studied === 0) return <View style={styles.card}><Text style={styles.muted}>{t('progress.week.empty')}</Text></View>;
  const time = week.minutes >= 60 ? `${Math.floor(week.minutes / 60)} h ${week.minutes % 60} min` : `${week.minutes} min`;
  // Solo se muestran las métricas que tienen datos
  const lines: string[] = [
    t('progress.week.days', { count: week.days_studied }),
    ...(week.minutes > 0 ? [t('progress.week.minutes', { time })] : []),
    ...(week.words_reviewed > 0 ? [t('progress.week.words', { count: week.words_reviewed })] : []),
    ...(week.exercises > 0 ? [t('progress.week.exercises', { count: week.exercises })] : []),
    ...(week.accuracy !== null ? [t('progress.week.accuracy', { n: String(week.accuracy) })] : []),
    ...(week.speaking_minutes > 0 ? [t('progress.week.speaking', { n: String(week.speaking_minutes) })] : []),
    ...(week.texts_written > 0 ? [t('progress.week.texts', { count: week.texts_written })] : []),
    ...(week.listening_exercises > 0 ? [t('progress.week.listening', { count: week.listening_exercises })] : []),
    ...(week.conversations > 0 ? [t('progress.week.conversations', { count: week.conversations })] : []),
    ...(week.xp > 0 ? [t('progress.week.xp', { xp: formatNumber(week.xp) })] : []),
  ];
  return (
    <View style={styles.card}>
      {lines.map((l) => <Text key={l} style={styles.weekLine}>{l}</Text>)}
      {week.improved.length > 0 && (
        <>
          <Text style={styles.weekHead}>{t('progress.week.improved')}</Text>
          {week.improved.map((s) => <Text key={s} style={[styles.weekLine, { color: colors.success }]}>↑ {t(`progress.skills.names.${s}`)}</Text>)}
        </>
      )}
      {(week.to_work.length > 0 || week.declined.length > 0) && (
        <>
          <Text style={styles.weekHead}>{t('progress.week.toWork')}</Text>
          {week.to_work.map((c) => <Text key={c.concept} style={[styles.weekLine, { color: colors.error }]}>↓ {c.label}</Text>)}
          {week.declined.map((s) => <Text key={s} style={[styles.weekLine, { color: colors.error }]}>↓ {t(`progress.skills.names.${s}`)}</Text>)}
        </>
      )}
      {week.minutes > 0 && <Text style={styles.small}>{t('progress.week.measuredNote')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  subtitle: { color: colors.muted, lineHeight: 20 },
  row: { flexDirection: 'row', gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border },
  muted: { color: colors.muted, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  skillHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  skillName: { fontWeight: '800', color: colors.text },
  score: { fontWeight: '900', color: colors.text },
  insufficient: { color: colors.muted, fontWeight: '700', fontSize: 13 },
  trend: { fontSize: 12, fontWeight: '700' },
  howRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  howTitle: { color: colors.primary, fontWeight: '800' },
  weekLine: { color: colors.text, fontWeight: '600' },
  weekHead: { marginTop: 6, fontWeight: '900', color: colors.text },
});
