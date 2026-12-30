// RUTA: panel del día (Continuer + Aujourd'hui) y, debajo, el mapa del nivel.
// El mapa está virtualizado (FlatList con alturas fijas) y viene de Supabase.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View, type ListRenderItem } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GameHud } from '@/components/game/GameHud';
import { LevelSelector, StatPill } from '@/components/kit';
import { Mascot } from '@/components/Mascot';
import { NodeSheet } from '@/components/path/NodeSheet';
import { NodeBubble, SectionHeader, SoonCard, UnitBanner } from '@/components/path/PathRows';
import { WeeklyCoachCard } from '@/components/progress/WeeklyCoachCard';
import { Button, ProgressBar } from '@/components/ui';
import { nodeKinds, type IconName } from '@/constants/learning';
import { colors, levelColors, shadow } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import * as cache from '@/lib/cache';
import { getCachedPath, getLevelPath } from '@/lib/learning';
import { openNode, practiceTopic } from '@/lib/navigation';
import { buildPathRows, findNodeRow, rowOffsets, type PathRow } from '@/lib/path-layout';
import { getHome } from '@/lib/study';
import { getDiagnosticResult, getWeeklyCoach, type WeeklyCoach } from '@/lib/progress';
import type { HomeData } from '@/lib/study-types';
import type { Level, LevelPath, PathNode } from '@/lib/types';
import { useI18n } from '@/i18n';
import { track } from '@/lib/analytics';

// home_loaded: solo la primera carga de cada arranque (cuánto tarda en llegar Inicio)
let homeTimed = false;

/** Por debajo de esta XP se considera que el alumno empieza y se le ofrece el test de nivel en la Ruta. */
const NEW_USER_XP = 200;

export default function RouteScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { username, points, prefs, setPrefs, reviewCounts, refreshReviewCounts, refreshGame } = useGame();
  const [home, setHome] = useState<HomeData | null>(() => cache.peek<HomeData>('home'));
  const level: Level = prefs.currentLevel ?? home?.current_level ?? 'A2';
  const [path, setPath] = useState<LevelPath | null>(() => getCachedPath(level));
  const [selected, setSelected] = useState<PathNode | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Coach semanal = plan de la semana + semana pasada (una sola llamada)
  const [plan, setPlan] = useState<WeeklyCoach | null>(null);
  // Tarjeta del test de nivel: solo para quien empieza (poca XP) y aún no lo ha hecho
  const [offerTest, setOfferTest] = useState(false);
  const listRef = useRef<FlatList<PathRow>>(null);

  // Datos del día y mapa del nivel; se refrescan cada vez que se vuelve a la pestaña
  const load = useCallback(async () => {
    const t0 = Date.now();
    const [h, p, w] = await Promise.allSettled([getHome(), getLevelPath(level), getWeeklyCoach()]);
    if (h.status === 'fulfilled' && !homeTimed) { homeTimed = true; track('home_loaded', { ms: Date.now() - t0 }); }
    if (h.status === 'fulfilled') setHome(h.value);
    if (p.status === 'fulfilled') setPath(p.value);
    if (w.status === 'fulfilled') setPlan(w.value);
    if (h.status === 'fulfilled' && (h.value.xp ?? 0) < NEW_USER_XP) {
      getDiagnosticResult().then((d) => setOfferTest(!d?.finished), () => setOfferTest(false));
    } else {
      setOfferTest(false);
    }
    refreshReviewCounts();
  }, [level, refreshReviewCounts]);

  useEffect(() => {
    if (!home) cache.read<HomeData>('home').then((h) => h && setHome((cur) => cur ?? h));
  }, [home]);

  useFocusEffect(
    useCallback(() => {
      load();
      refreshGame();
    }, [load, refreshGame]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function changeLevel(l: Level) {
    setPath(getCachedPath(l));
    setPrefs({ currentLevel: l }).catch(() => {});
  }

  const { width: screenWidth } = useWindowDimensions();
  const rows = useMemo(() => (path && path.level === level ? buildPathRows(path, screenWidth) : []), [path, level, screenWidth]);
  const offsets = useMemo(() => rowOffsets(rows), [rows]);
  const nextIndex = findNodeRow(rows, path?.next_node_id ?? null);
  const nextNode = nextIndex >= 0 ? (rows[nextIndex] as Extract<PathRow, { type: 'node' }>).node : null;

  const renderItem: ListRenderItem<PathRow> = useCallback(
    ({ item }) => {
      switch (item.type) {
        case 'section':
          return <SectionHeader number={item.number} title={item.title} description={item.description} height={item.height} />;
        case 'unit':
          return <UnitBanner number={item.number} title={item.title} description={item.description} done={item.done}
            total={item.total} color={levelColors[level]} />;
        case 'soon':
          return <SoonCard number={item.number} title={item.title} description={item.description} height={item.height} />;
        case 'node':
          return <NodeBubble node={item.node} offset={item.offset} isNext={item.isNext} onPress={setSelected} height={item.height} />;
      }
    },
    [level],
  );

  const header = (
    <RouteHeader
      name={home?.username || username}
      streak={home?.streak ?? 0}
      xp={points || home?.xp || 0}
      home={home}
      plan={plan}
      offerTest={offerTest}
      dueWords={(reviewCounts?.review ?? 0) + (reviewCounts?.learning ?? 0) + (reviewCounts?.new ?? 0)}
      level={level}
      onLevel={changeLevel}
      path={path && path.level === level ? path : null}
      nextNode={nextNode}
      topInset={insets.top}
      onScrollToNext={() => nextIndex >= 0 && listRef.current?.scrollToIndex({ index: nextIndex, viewPosition: 0.4 })}
    />
  );

  return (
    <View style={styles.screen}>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderItem}
        ListHeaderComponent={header}
        // Las filas tienen altura fija; la cabecera es variable, así que no se usa getItemLayout aquí
        contentContainerStyle={[styles.list, { paddingBottom: 120 }]}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={9}
        removeClippedSubviews
        onScrollToIndexFailed={({ index }) => {
          const y = offsets[index];
          if (y !== undefined) listRef.current?.scrollToOffset({ offset: y + 600, animated: true });
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListEmptyComponent={
          <View style={{ padding: 24 }}>
            <Text style={styles.muted}>{t('path.loading')}</Text>
          </View>
        }
        ListFooterComponent={rows.length ? (
          <View style={{ paddingVertical: 32 }}>
            <Mascot size={64} mood="idle" message={t('path.moreSoon')} />
          </View>
        ) : null}
      />

      {nextNode && (
        <View style={styles.fab}>
          <Button title={t('path.continueTo', { title: nextNode.title })} onPress={() => openNode(nextNode)} variant="primary" icon="arrow-right" />
        </View>
      )}

      <NodeSheet
        node={selected}
        onClose={() => setSelected(null)}
        onStart={(n) => {
          setSelected(null);
          if (n.status !== 'locked') openNode(n);
        }}
      />
    </View>
  );
}

// ------------------------------------------------------------- cabecera
function RouteHeader({ name, streak, xp, home, plan, offerTest, dueWords, level, onLevel, path, nextNode, topInset, onScrollToNext }: {
  name: string;
  streak: number;
  xp: number;
  home: HomeData | null;
  plan: WeeklyCoach | null;
  offerTest: boolean;
  dueWords: number;
  level: Level;
  onLevel: (l: Level) => void;
  path: LevelPath | null;
  nextNode: PathNode | null;
  topInset: number;
  onScrollToNext: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const levelSummary = home?.levels.find((l) => l.level === level);
  const weak = home?.weak_concepts[0];

  return (
    <View style={{ paddingTop: topInset + 8, gap: 14 }}>
      {/* Saludo */}
      <View style={styles.helloRow}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logo} accessibilityIgnoresInvertColors accessible={false} importantForAccessibility="no" />
        <View style={{ flex: 1 }}>
          <Text style={styles.hello} numberOfLines={1}>Bonjour{name ? `, ${name}` : ''}</Text>
          <Text style={styles.muted}>{t(`levels.${level}`)} · {level}</Text>
        </View>
        <StatPill icon="star" value={formatNumber(xp)} color={colors.gold} label={t('path.xpTotal')} />
      </View>
      <GameHud />

      {/* Test de nivel para quien empieza (no cambia nada sin confirmación) */}
      {offerTest && (
        <Pressable onPress={() => router.push('/diagnostic')} style={({ pressed }) => [styles.testCard, pressed && { opacity: 0.85 }]}
          accessibilityRole="button">
          <MaterialCommunityIcons name="compass-outline" size={28} color={colors.primary} />
          <Text style={styles.testText} numberOfLines={2}>{t('loop.diagnostic.homeCard')}</Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
        </Pressable>
      )}

      {/* CONTINUER */}
      {nextNode && (
        <Pressable onPress={() => openNode(nextNode)} style={[styles.continue, { backgroundColor: levelColors[level] }]}
          accessibilityRole="button" accessibilityLabel={t('path.a11yContinue', { title: nextNode.title })}>
          <View style={styles.continueIcon}>
            <MaterialCommunityIcons name={nodeKinds[nextNode.kind].icon} size={30} color={levelColors[level]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{t('path.continueKicker', { level })}</Text>
            <Text style={styles.continueTitle} numberOfLines={2}>{levelSummary?.next?.unit_title ?? nextNode.title}</Text>
            <Text style={styles.continueSub} numberOfLines={2}>{nodeKinds[nextNode.kind].label} · {nextNode.title}</Text>
          </View>
          <MaterialCommunityIcons name="play-circle" size={40} color={colors.cream} />
        </Pressable>
      )}

      {/* DÉFI DU JOUR: una consigna oral corta (se completa en Parler) */}
      {home?.challenge && (
        <Pressable
          onPress={() => router.push({ pathname: '/speaking/[id]', params: { id: String(home.challenge!.prompt_id), challenge: '1' } })}
          style={({ pressed }) => [styles.challenge, home.challenge!.done && styles.challengeDone, pressed && { opacity: 0.85 }]}
          accessibilityRole="button" accessibilityLabel={t('path.challenge.a11y', { text: home.challenge.prompt_fr })}>
          <View style={styles.challengeIcon}>
            <MaterialCommunityIcons name={home.challenge.done ? 'check-bold' : 'microphone'} size={24} color={colors.cream} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.challengeKicker}>{t('path.challenge.kicker')} · {home.challenge.level}</Text>
            <Text style={styles.challengeText} numberOfLines={3}>{home.challenge.prompt_fr}</Text>
            <Text style={styles.challengeSub}>
              {home.challenge.done ? t('path.challenge.done') : `${t('path.challenge.action')} · ${t('path.challenge.xp', { xp: String(home.challenge.xp) })}`}
            </Text>
          </View>
        </Pressable>
      )}

      {/* AUJOURD'HUI */}
      <View style={styles.today}>
        <Text style={styles.todayTitle}>{t('path.today')}</Text>
        {home?.review_plan && home.review_plan.sections === 0 && (home.review_plan.done ?? 0) > 0 ? (
          <TodayRow icon="check-bold" color={colors.success} label={`${t('progress.plan.title')} · ${t('progress.plan.doneToday')}`}
            onPress={() => router.navigate('/review')} />
        ) : home?.review_plan && home.review_plan.sections > 0 ? (
          <TodayRow icon="calendar-check" color={colors.caution}
            label={`${t('progress.plan.title')} · ${t('progress.plan.total', { n: String(home.review_plan.estimated_minutes) })}`}
            onPress={() => router.navigate('/review')} />
        ) : (
          <TodayRow icon="brain" color={colors.caution} label={dueWords > 0 ? t('path.wordsToReview', { count: dueWords }) : t('path.reviewUpToDate')}
            onPress={() => router.navigate('/review')} />
        )}
        {/* Retos del día: el servidor dice si ya hay un resultado válido hoy (no se marca solo en la app) */}
        {home?.writing && (
          <TodayRow icon={home.writing.done ? 'check-bold' : 'fountain-pen-tip'} color={home.writing.done ? colors.success : '#C2410C'}
            label={home.writing.done ? t('path.taskDone', { label: t('path.writingChallenge', { title: home.writing.title }) })
              : t('path.writingChallenge', { title: home.writing.title })}
            onPress={() => router.push({ pathname: '/writing/[id]', params: { id: String(home.writing!.id) } })} />
        )}
        {home?.speaking && (
          <TodayRow icon={home.speaking.done ? 'check-bold' : 'microphone'} color={home.speaking.done ? colors.success : '#BE185D'}
            label={home.speaking.done ? t('path.taskDone', { label: t('path.speakingChallenge', { title: home.speaking.prompt_fr }) })
              : t('path.speakingChallenge', { title: home.speaking.prompt_fr })}
            onPress={() => router.push({ pathname: '/speaking/[id]', params: { id: String(home.speaking!.id) } })} />
        )}
        {weak && (
          <TodayRow icon="target" color={colors.primary} label={t('path.reviewWeak', { label: weak.label })}
            onPress={() => practiceTopic(weak.topic_id, weak.topic_title)} />
        )}
        <TodayRow icon="chart-line" color={colors.primaryDark} label={t('progress.menu.progress')} onPress={() => router.push('/progress')} />
        {dueWords > 0 && <Button title={t('path.reviewNow')} onPress={() => router.push('/flashcards')} variant="secondary" icon="brain" />}
      </View>

      {/* Coach semanal: el plan de la semana (capa sobre el Review Engine) con datos reales */}
      {plan && <WeeklyCoachCard coach={plan} />}

      {/* Nivel y progreso */}
      <View style={styles.levelRow}>
        <LevelSelector value={level} onChange={onLevel} />
        {nextNode && (
          <Pressable onPress={onScrollToNext} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('path.goToCurrent')}>
            <MaterialCommunityIcons name="crosshairs-gps" size={24} color={colors.primary} />
          </Pressable>
        )}
      </View>
      {path && (
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>{path.completed} / {path.total}</Text>
          <View style={{ flex: 1 }}>
            <ProgressBar value={path.total ? path.completed / path.total : 0} color={levelColors[level]} />
          </View>
        </View>
      )}
    </View>
  );
}

function TodayRow({ icon, color, label, onPress }: { icon: IconName; color: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.todayRow, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <View style={[styles.todayIcon, { backgroundColor: color }]}>
        <MaterialCommunityIcons name={icon} size={18} color={colors.cream} />
      </View>
      <Text style={styles.todayLabel} numberOfLines={2}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16 },
  muted: { color: colors.muted },
  helloRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 44, height: 44, borderRadius: 12 },
  hello: { fontSize: 22, fontWeight: '900', color: colors.text },
  continue: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, padding: 16, ...shadow },
  continueIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.cream, opacity: 0.85, fontWeight: '800', textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  continueTitle: { color: colors.cream, fontWeight: '900', fontSize: 19 },
  continueSub: { color: colors.cream, opacity: 0.9 },
  challenge: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14, backgroundColor: '#BE185D', ...shadow },
  challengeDone: { backgroundColor: colors.success },
  challengeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  challengeKicker: { color: colors.cream, opacity: 0.85, fontWeight: '800', textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  challengeText: { color: colors.cream, fontWeight: '800', fontSize: 16, lineHeight: 22 },
  challengeSub: { color: colors.cream, opacity: 0.9, fontWeight: '700' },
  testCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 14, backgroundColor: colors.card,
    borderWidth: 2, borderColor: colors.primary },
  testText: { flex: 1, color: colors.primaryDark, fontWeight: '800', fontSize: 15 },
  today: { backgroundColor: colors.card, borderRadius: 20, padding: 14, gap: 4, borderWidth: 1, borderColor: colors.border },
  todayTitle: { fontWeight: '900', fontSize: 17, color: colors.text, marginBottom: 4 },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  todayIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  todayLabel: { flex: 1, color: colors.text, fontWeight: '700' },
  levelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  progressText: { fontWeight: '800', color: colors.text },
  fab: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingBottom: 10,
    paddingTop: 4,
    backgroundColor: 'rgba(243,248,255,0.92)',
  },
});
