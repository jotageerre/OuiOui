// Liga semanal: grupo de 20–30 alumnos de la misma liga, ordenado por XP de la semana.
// Solo se ve nombre de usuario, inicial y XP (nunca el email).
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View, type ListRenderItem } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNow } from '@/components/game/GameHud';
import { Banner } from '@/components/kit';
import { Button } from '@/components/ui';
import { colors, radii, space, type } from '@/constants/theme';
import * as cache from '@/lib/cache';
import { formatWait } from '@/lib/game-format';
import { celebratePromotionOnce, getLeague, type LeagueData, type LeagueMember } from '@/lib/league';
import { playSound } from '@/lib/sound';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

const AVATAR_COLORS = [colors.primary, colors.secondary, colors.success, colors.caution, colors.primaryDark, colors.sky];
const TIER_COLORS: Record<string, string> = {
  bronze: '#8C5A2B', argent: '#5F6B7A', or: '#8A6A00', saphir: '#1D4ED8', rubis: '#B91C1C', diamant: '#0E7490',
};

export default function LeagueScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const now = useNow(60_000);
  const [data, setData] = useState<LeagueData | null>(() => cache.peek<LeagueData>('league'));
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const league = await getLeague();
      setData(league);
      setError(null);
      celebratePromotionOnce(league.last_result, () => playSound('league_promoted'));
    } catch (e) {
      setError(loadErrorMessage(e));
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const renderItem = useCallback<ListRenderItem<LeagueMember>>(({ item }) => <MemberRow m={item} />, []);

  if (!data) {
    return (
      <View style={styles.centered}>
        {error ? (
          <>
            <Text style={styles.muted}>{error}</Text>
            <Button title={t('common.retry')} onPress={load} icon="refresh" />
          </>
        ) : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  const minsLeft = Math.max(Math.ceil((new Date(data.ends_at).getTime() - now) / 60000), 0);
  const tierColor = TIER_COLORS[data.tier.slug] ?? colors.primary;
  const last = data.last_result;

  const header = (
    <View style={{ gap: space.md, marginBottom: space.sm }}>
      <View style={[styles.hero, { borderColor: tierColor }]}>
        <MaterialCommunityIcons name="shield-crown-outline" size={40} color={tierColor} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.tier, { color: tierColor }]}>{t('game.league.name', { name: data.tier.name })}</Text>
          <Text style={styles.muted}>{minsLeft > 48 * 60 ? t('game.league.endsInDays', { count: Math.round(minsLeft / 1440) }) : t('game.league.endsIn', { wait: formatWait(minsLeft) })}</Text>
        </View>
        <Text style={styles.myXp}>{t('common.xp', { count: data.my_xp })}</Text>
      </View>
      <TierLadder tiers={data.tiers} current={data.tier.id} />
      {last && (
        <Banner
          tone={last.outcome === 'promoted' ? 'success' : last.outcome === 'relegated' ? 'warn' : 'info'}
          message={t('game.league.lastWeek', { rank: String(last.rank), tier: last.tier_name, outcome: t(`game.league.outcome.${last.outcome}`) })}
        />
      )}
      {data.joined ? (
        <Text style={styles.muted}>
          {data.relegate > 0
            ? t('game.league.rulesRelegate', { promote: String(data.promote), relegate: String(data.relegate) })
            : t('game.league.rules', { promote: String(data.promote) })}
        </Text>
      ) : (
        <Banner tone="info" message={t('game.league.join')} />
      )}
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      data={data.members}
      keyExtractor={(m) => String(m.rank)}
      renderItem={renderItem}
      ListHeaderComponent={header}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}
      initialNumToRender={15}
      windowSize={7}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    />
  );
}

const MemberRow = memo(function MemberRow({ m }: { m: LeagueMember }) {
  const { t } = useI18n();
  const zoneIcon = m.zone === 'promote' ? 'arrow-up-bold' : m.zone === 'relegate' ? 'arrow-down-bold' : null;
  return (
    <View
      style={[styles.row, m.is_me && styles.me]}
      accessibilityLabel={t('game.league.a11yRow', {
        rank: String(m.rank), name: m.username + (m.is_me ? t('game.league.you') : ''), xp: m.xp,
        zone: m.zone === 'promote' ? t('game.league.zonePromote') : m.zone === 'relegate' ? t('game.league.zoneRelegate') : '',
      })}
    >
      <Text style={styles.rank}>{m.rank}</Text>
      <View style={[styles.avatar, { backgroundColor: AVATAR_COLORS[m.color % AVATAR_COLORS.length] }]}>
        <Text style={styles.avatarText}>{m.initial}</Text>
      </View>
      <Text style={styles.name} numberOfLines={1}>{m.username}{m.is_me ? t('game.league.you') : ''}</Text>
      {zoneIcon && <MaterialCommunityIcons name={zoneIcon} size={18} color={m.zone === 'promote' ? colors.success : colors.error} />}
      <Text style={styles.xp}>{t('common.xp', { count: m.xp })}</Text>
    </View>
  );
});

function TierLadder({ tiers, current }: { tiers: { id: number; slug: string; name: string }[]; current: number }) {
  const { t } = useI18n();
  return (
    <View style={styles.ladder} accessibilityLabel={t('game.league.a11yLadder', { all: tiers.map((x) => x.name).join(', '), current: tiers.find((x) => x.id === current)?.name ?? '' })}>
      {tiers.map((t) => (
        <View key={t.id} style={[styles.step, t.id === current && { backgroundColor: TIER_COLORS[t.slug] }]}>
          <Text style={[styles.stepText, t.id === current && { color: colors.onPrimary }]} numberOfLines={1}>{t.name}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl, backgroundColor: colors.background },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderWidth: 2, borderRadius: radii.large, padding: space.lg },
  tier: { ...type.title },
  myXp: { ...type.heading },
  muted: { ...type.body, color: colors.muted },
  ladder: { flexDirection: 'row', gap: space.xs },
  step: { flex: 1, paddingVertical: 6, borderRadius: radii.small, backgroundColor: colors.locked, alignItems: 'center' },
  stepText: { fontSize: 11, fontWeight: '800', color: colors.lockedText },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.md,
    backgroundColor: colors.surface, borderRadius: radii.medium, marginBottom: space.xs, borderWidth: 1, borderColor: colors.border,
  },
  me: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.selected },
  rank: { width: 24, textAlign: 'center', fontWeight: '900', color: colors.text },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPrimary, fontWeight: '900' },
  name: { flex: 1, ...type.body, fontWeight: '700' },
  xp: { fontWeight: '800', color: colors.text },
});
