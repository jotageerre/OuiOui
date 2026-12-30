// PERFIL: estadísticas, insignias, semana, ajustes de estudio y menú (vidas, liga, privacidad, acerca de)
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { BadgeGrid } from '@/components/Badge';
import { GameHud } from '@/components/game/GameHud';
import { Chip, LevelSelector, ScreenHeader, SectionTitle, ActionCard } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { WeeklyProgress } from '@/components/WeeklyProgress';
import type { IconName } from '@/constants/learning';
import { colors, levelColors, shadow } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { logoutUser } from '@/lib/api';
import * as cache from '@/lib/cache';
import { getProfileStats } from '@/lib/study';
import type { ProfileStats } from '@/lib/study-types';
import { userMessage } from '@/lib/errors';
import { parseStudyMinutes } from '@/lib/forms';
import { INTERFACE_LANGUAGE_NAMES, INTERFACE_LANGUAGES, useI18n } from '@/i18n';
import { getSoundSettings, onSoundSettingsChange, setSoundSettings } from '@/lib/sound';
import { getGoal, LEARNING_GOALS, setGoal, setStudyTime, type Goal } from '@/lib/progress';

const NEW_PER_DAY = [10, 20, 30, 50] as const;
const REVIEW_LIMITS = [50, 100, 200, null] as const;

export default function ProfileScreen() {
  const { username, points, prefs, setPrefs, achievements, unlocked, setInterfaceLanguage } = useGame();
  const { t, interfaceLanguage, formatNumber, formatDate } = useI18n();
  const [stats, setStats] = useState<ProfileStats | null>(() => cache.peek<ProfileStats>('profile'));
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setStats(await getProfileStats());
    } catch {
      // se mantiene lo último cargado
    }
  }, []);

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

  function logout() {
    Alert.alert(t('profile.logoutConfirm'), '', [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.logout'), style: 'destructive', onPress: () => logoutUser().catch((e) => Alert.alert(t('profile.logoutFailed'), userMessage(e, 'logout'))) },
    ]);
  }

  const level = prefs.currentLevel ?? stats?.current_level ?? 'A2';
  const name = stats?.username || username;
  const hours = stats ? Math.floor(stats.study_minutes / 60) : 0;
  const minutes = stats ? stats.study_minutes % 60 : 0;

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('profile.title')} />
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        {/* Cabecera del alumno */}
        <View style={[styles.hero, { backgroundColor: levelColors[level] }]}>
          <View style={styles.avatar} accessibilityLabel={t('profile.avatarOf', { name })}>
            <Text style={styles.avatarText}>{(name || '?').slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.heroSub}>{level} · {t(`levels.${level}`)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.xp}>{t('common.xp', { count: stats?.xp ?? points })}</Text>
            <Text style={styles.heroSub}>{stats ? t('profile.weeklyXp', { count: stats.weekly_xp }) : ''}</Text>
          </View>
        </View>
        <GameHud />

        {/* Estadísticas */}
        <View style={styles.grid}>
          <Stat icon="fire" color={colors.accent} value={formatNumber(stats?.streak ?? 0)} label={t('profile.stats.streak')} />
          <Stat icon="trophy-outline" color={colors.gold} value={stats?.best_streak ?? 0} label={t('profile.stats.bestStreak')} />
          <Stat icon="cards-outline" color={colors.sky} value={formatNumber(stats?.words_learned ?? 0)} label={t('profile.stats.wordsLearned')} />
          <Stat icon="check-decagram" color={colors.success} value={stats?.words_mastered ?? 0} label={t('profile.stats.mastered')} />
          <Stat icon="brain" color={colors.caution} value={formatNumber(stats?.reviews ?? 0)} label={t('profile.stats.reviews')} />
          <Stat icon="map-marker-path" color={colors.primary} value={stats?.nodes_completed ?? 0} label={t('profile.stats.nodes')} />
          <Stat icon="fountain-pen-tip" color="#C2410C" value={stats?.writings ?? 0} label={t('profile.stats.writings')} />
          <Stat icon="microphone" color="#BE185D" value={stats?.speaking_attempts ?? 0} label={t('profile.stats.speaking')} />
          <Stat icon="bullseye-arrow" color={colors.primaryDark} value={stats?.accuracy !== null && stats?.accuracy !== undefined ? `${stats.accuracy} %` : '—'} label={t('profile.stats.accuracy')} />
          <Stat icon="timer-outline" color={colors.muted} value={hours > 0 ? t('profile.stats.hoursMinutes', { h: String(hours), m: String(minutes) }) : t('profile.stats.minutesOnly', { m: String(minutes) })} label={t('profile.stats.studyTime')} />
        </View>

        <WeeklyProgress />

        <SectionTitle title={t('profile.badges', { have: String(unlocked.length), total: String(achievements.length) })} />
        <BadgeGrid />

        {/* Ajustes */}
        <SectionTitle title={t('settings.title')} />
        <Card style={{ gap: 12 }}>
          <Text style={styles.prefLabel}>{t('settings.language')}</Text>
          <View style={styles.row} accessibilityRole="radiogroup">
            {INTERFACE_LANGUAGES.map((lang) => (
              <Chip key={lang} label={INTERFACE_LANGUAGE_NAMES[lang]} selected={interfaceLanguage === lang}
                onPress={() => setInterfaceLanguage(lang).catch(() => {})} />
            ))}
          </View>
          <Text style={styles.small}>{t('settings.languageHint')}</Text>
          <Text style={styles.prefLabel}>{t('settings.currentLevel')}</Text>
          <LevelSelector value={level} onChange={(l) => setPrefs({ currentLevel: l }).catch(() => {})} />
          {/* Test de nivel: propone un nivel; solo cambia si el alumno lo confirma en el resultado */}
          <Button title={t('loop.diagnostic.retake')} variant="secondary" icon="compass-outline" onPress={() => router.push('/diagnostic')} />
          <Text style={styles.small}>{t('loop.diagnostic.retakeHint')}</Text>
          <Text style={styles.prefLabel}>{t('settings.newPerDay')}</Text>
          <View style={styles.row}>
            {NEW_PER_DAY.map((n) => (
              <Chip key={n} label={String(n)} selected={prefs.dailyNewCards === n} onPress={() => setPrefs({ dailyNewCards: n }).catch(() => {})} />
            ))}
          </View>
          <Text style={styles.prefLabel}>{t('settings.reviewLimit')}</Text>
          <View style={styles.row}>
            {REVIEW_LIMITS.map((n) => (
              <Chip key={String(n)} label={n === null ? t('settings.noLimit') : String(n)} selected={prefs.dailyReviewLimit === n}
                onPress={() => setPrefs({ dailyReviewLimit: n }).catch(() => {})} />
            ))}
          </View>
          <Text style={styles.small}>{t('settings.reviewLimitHint')}</Text>
          <View style={styles.switchRow}>
            <Text style={styles.prefLabel}>{t('settings.showIpa')}</Text>
            <Switch
              value={prefs.showIpa}
              onValueChange={(v) => setPrefs({ showIpa: v }).catch(() => {})}
              trackColor={{ true: colors.primary, false: colors.border }}
              accessibilityLabel={t('settings.showIpa')}
            />
          </View>
        </Card>

        <GoalCard />

        <ActionCard icon="bell-outline" color="#0E7490" title={t('preBeta.notif.title')} subtitle={t('preBeta.notif.hubSubtitle')}
          onPress={() => router.push('/reminders' as Href)} />
        <ActionCard icon="chart-line" color="#15803D" title={t('preBeta.pstats.title')} subtitle={t('preBeta.pstats.hubSubtitle')}
          onPress={() => router.push('/pstats' as Href)} />
        <SoundSettingsCard />

        <Card style={styles.menu}>
          <MenuRow icon="chart-line" label={t('progress.menu.progress')} href="/progress" />
          <MenuRow icon="heart-outline" label={t('profile.menu.shop')} href="/shop" />
          <MenuRow icon="trophy-outline" label={t('profile.menu.league')} href="/league" />
          <MenuRow icon="shield-account-outline" label={t('profile.menu.privacy')} href="/privacy" />
          <MenuRow icon="lifebuoy" label={t('help.title')} href={'/help' as Href} />
          <MenuRow icon="information-outline" label={t('profile.menu.about')} href="/about" last />
        </Card>

        <Button title={t('profile.logout')} variant="secondary" onPress={logout} icon="logout" />
        {stats && <Text style={[styles.small, { textAlign: 'center' }]}>{t('profile.memberSince', { date: formatDate(stats.member_since, 'monthYear') })}</Text>}
      </ScrollView>
    </View>
  );
}

function MenuRow({ icon, label, href, last }: { icon: IconName; label: string; href: Href; last?: boolean }) {
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="button"
      style={({ pressed }) => [styles.menuRow, !last && styles.menuDivider, pressed && { backgroundColor: colors.selected }]}>
      <MaterialCommunityIcons name={icon} size={22} color={colors.primary} />
      <Text style={styles.menuLabel}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
  );
}

function Stat({ icon, color, value, label }: { icon: IconName; color: string; value: number | string; label: string }) {
  return (
    <View style={styles.stat} accessibilityLabel={`${label}: ${value}`}>
      <MaterialCommunityIcons name={icon} size={22} color={color} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, padding: 16, ...shadow },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.accent },
  avatarText: { fontSize: 26, fontWeight: '900', color: colors.primaryDark },
  name: { color: colors.cream, fontWeight: '900', fontSize: 20 },
  heroSub: { color: colors.cream, opacity: 0.85, fontSize: 12 },
  xp: { color: colors.cream, fontWeight: '900', fontSize: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 18, padding: 12, gap: 2, borderWidth: 1, borderColor: colors.border },
  statValue: { fontSize: 20, fontWeight: '900', color: colors.text },
  statLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  prefLabel: { fontWeight: '800', color: colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  small: { color: colors.muted, fontSize: 12 },
  dateInput: { borderWidth: 2, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, color: colors.text, minWidth: 130, backgroundColor: colors.bg },
  menu: { padding: 0, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16 },
  menuDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  menuLabel: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 16 },
});

/** Perfil → Ajustes → Sonido y vibración (guardado en el dispositivo). */
function SoundSettingsCard() {
  const { t } = useI18n();
  const [sound, setSound] = useState(getSoundSettings);
  useEffect(() => onSoundSettingsChange(setSound), []);
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.prefLabel} accessibilityRole="header">{t('settings.soundTitle')}</Text>
      <View style={styles.switchRow}>
        <Text style={styles.prefLabel}>{t('settings.soundEffects')}</Text>
        <Switch
          value={sound.sfx}
          onValueChange={(v) => setSoundSettings({ sfx: v })}
          trackColor={{ true: colors.primary, false: colors.border }}
          accessibilityLabel={t('settings.soundEffects')}
        />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.prefLabel}>{t('settings.vibration')}</Text>
        <Switch
          value={sound.haptics}
          onValueChange={(v) => setSoundSettings({ haptics: v })}
          trackColor={{ true: colors.primary, false: colors.border }}
          accessibilityLabel={t('settings.vibration')}
        />
      </View>
      <Text style={styles.small}>{t('settings.soundHint')}</Text>
    </Card>
  );
}

/**
 * Perfil → Objetivo: por qué aprendes (ajusta misiones, conversaciones y plan), nivel y fecha opcionales
 * (solo planificación: «Quedan N semanas») y tiempo disponible (el plan semanal reparte esos minutos).
 */
function GoalCard() {
  const { t } = useI18n();
  const [g, setG] = useState<Goal | null | undefined>(undefined);
  const [dateText, setDateText] = useState('');
  const [custom, setCustom] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    getGoal().then((x) => { setG(x); setDateText(x.target_date ? x.target_date.split('-').reverse().join('/') : ''); }, () => setG(null));
  }, []);
  async function save(next: Partial<Goal>) {
    if (!g) return;
    const merged = { ...g, ...next };
    try {
      const r = await setGoal(merged.goal, merged.level, merged.target_date);
      setG({ ...r, minutes_week: g.minutes_week });
      setMsg(t('usage.goals.saved'));
    } catch {
      setMsg(t('usage.goals.invalidDate'));
    }
  }
  async function saveTime(minutesWeek: number | null) {
    try {
      const r = await setStudyTime(minutesWeek);
      setG(r);
      setMsg(t('usage.goals.saved'));
    } catch (e) {
      setMsg(userMessage(e, 'saveGoal'));
    }
  }
  function saveDate() {
    const m = dateText.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!dateText.trim()) return save({ target_date: null });
    if (!m) return setMsg(t('usage.goals.invalidDate'));
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (Number.isNaN(Date.parse(iso))) return setMsg(t('usage.goals.invalidDate'));
    save({ target_date: iso });
  }
  if (g === undefined) return <Card><ActivityIndicator color={colors.primary} /></Card>;
  if (g === null) return null;
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.prefLabel} accessibilityRole="header">{t('progress.goal.title')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {LEARNING_GOALS.map((x) => (
          <Chip key={x} label={t(`progress.goal.options.${x}`)} selected={g.goal === x} onPress={() => save({ goal: g.goal === x ? null : x })} />
        ))}
      </View>
      <Text style={styles.small}>{t('progress.goal.hint')}</Text>
      <Text style={styles.prefLabel}>{t('usage.goals.level')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label={t('usage.goals.noLevel')} selected={!g.level} onPress={() => save({ level: null })} />
        {(['A2', 'B1', 'B2', 'C1'] as const).map((l) => <Chip key={l} label={l} selected={g.level === l} onPress={() => save({ level: l })} />)}
      </View>
      <Text style={styles.prefLabel}>{t('usage.goals.targetDate')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={dateText} onChangeText={setDateText} placeholder={t('usage.goals.datePlaceholder')} keyboardType="numbers-and-punctuation" maxLength={10}
          onSubmitEditing={saveDate} onBlur={saveDate} style={styles.dateInput} accessibilityLabel={t('usage.goals.targetDate')}
          placeholderTextColor={colors.muted} />
        {!!g.target_date && <Button title={t('usage.goals.clearDate')} variant="ghost" onPress={() => { setDateText(''); save({ target_date: null }); }} />}
      </View>
      <Text style={styles.small}>
        {g.weeks_left !== null ? t('usage.goals.weeksLeft', { count: g.weeks_left }) : t('usage.goals.dateHint')}
      </Text>
      <Text style={styles.prefLabel}>{t('usage.goals.studyQuestion')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[15, 30, 45, 60].map((d) => (
          <Chip key={d} label={t('usage.goals.perDay', { n: String(d) })} selected={g.minutes_week === d * 7} onPress={() => saveTime(d * 7)} />
        ))}
        <Chip label={t('usage.goals.noTime')} selected={g.minutes_week === null} onPress={() => saveTime(null)} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={custom} onChangeText={setCustom} placeholder={t('usage.goals.custom')} keyboardType="number-pad" maxLength={4}
          style={styles.dateInput} accessibilityLabel={t('usage.goals.custom')} placeholderTextColor={colors.muted}
          onSubmitEditing={() => { const n = parseStudyMinutes(custom); if (n === null) setMsg(t('forms.studyTimeRange')); else saveTime(n); }} />
        <Text style={styles.small}>{t('usage.goals.perWeek', { n: custom || '…' })}</Text>
      </View>
      {g.minutes_week !== null && <Text style={styles.small}>{t('usage.goals.perWeek', { n: String(g.minutes_week) })}</Text>}
      {msg && <Text style={styles.small} accessibilityLiveRegion="polite">{msg}</Text>}
    </Card>
  );
}
