// Vidas, gemas y racha: estado, cómo funcionan y compras con gemas (sin dinero real).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNow } from '@/components/game/GameHud';
import { Button, Card, ProgressBar } from '@/components/ui';
import { colors, space, type } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { buyStreakFreeze, GameError, refillHeartWithGems } from '@/lib/game';
import { formatWait, gemReasonLabel, minutesUntil } from '@/lib/game-format';
import type { GameStatus } from '@/lib/types';
import { useI18n } from '@/i18n';
import { playSound } from '@/lib/sound';

export default function ShopScreen() {
  const { t, formatNumber, formatDate } = useI18n();
  const { game, refreshGame, setGame } = useGame();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const [buying, setBuying] = useState<'freeze' | 'heart' | null>(null);

  useFocusEffect(useCallback(() => { refreshGame(); }, [refreshGame]));

  async function buy(kind: 'freeze' | 'heart', run: () => Promise<GameStatus>) {
    if (buying) return; // sin doble envío
    setBuying(kind);
    try {
      setGame(await run());
      if (kind === 'heart') playSound('life_recovered');
    } catch (e) {
      Alert.alert(t('game.shop.failed'), e instanceof GameError ? e.message : t('game.shop.checkConnection'));
    } finally {
      setBuying(null);
    }
  }

  if (!game) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>{t('game.shop.needConnection')}</Text>
        <Button title={t('common.retry')} onPress={() => refreshGame()} icon="refresh" />
      </View>
    );
  }

  const mins = game.hearts < game.hearts_max ? minutesUntil(game.next_heart_at, now) : null;
  const goalPct = Math.min(game.today_xp / Math.max(game.daily_goal_xp, 1), 1);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refreshGame(); setRefreshing(false); }} />}
    >
      {/* Vidas */}
      <Card style={styles.card}>
        <Text style={styles.big} accessibilityLabel={t('game.a11yHearts', { count: game.hearts })}>❤️ {game.hearts}/{game.hearts_max}</Text>
        <Text style={styles.muted}>
          {mins !== null ? t('game.shop.nextHeart', { wait: formatWait(mins) }) : t('game.shop.full')}
          {t('game.shop.heartsRule', { wait: formatWait(game.heart_regen_minutes) })}
        </Text>
        {game.hearts < game.hearts_max && (
          <>
            <Button title={t('game.outOfHearts.practice')} icon="heart-plus-outline" disabled={game.recoveries_left === 0}
              onPress={() => router.push({ pathname: '/session', params: { mode: 'recovery', title: t('game.outOfHearts.recoverTitle') } })} />
            <Button title={t('game.shop.recoverOne', { cost: String(game.heart_refill_cost) })} variant="secondary"
              loading={buying === 'heart'} disabled={game.gems < game.heart_refill_cost}
              onPress={() => buy('heart', refillHeartWithGems)} />
          </>
        )}
      </Card>

      {/* Racha */}
      <Card style={styles.card}>
        <Text style={styles.big}>{t('game.shop.streakDays', { count: game.streak })}</Text>
        <Text style={styles.muted}>
          {t('game.shop.best', { count: game.best_streak })}{' '}
          {game.active_today ? t('game.shop.activeToday') : t('game.shop.studyToday')}
        </Text>
        <Text style={styles.heading}>{t('game.shop.freezeTitle', { have: String(game.streak_freezes), max: String(game.streak_freeze_max) })}</Text>
        <Text style={styles.muted}>
          {t('game.shop.freezeBody')}
        </Text>
        {game.frozen_days.length > 0 && (
          <Text style={styles.muted}>{t('game.shop.frozenRecent', { days: game.frozen_days.map((d) => formatDate(d, 'weekdayDayMonth')).join(', ') })}</Text>
        )}
        <Button
          title={t('game.shop.buyFreeze', { cost: String(game.streak_freeze_cost) })}
          variant="secondary"
          icon="snowflake"
          loading={buying === 'freeze'}
          disabled={game.streak_freezes >= game.streak_freeze_max || game.gems < game.streak_freeze_cost}
          onPress={() => buy('freeze', buyStreakFreeze)}
        />
      </Card>

      {/* Gemas */}
      <Card style={styles.card}>
        <Text style={styles.big}>💎 {formatNumber(game.gems)}</Text>
        <Text style={styles.heading}>{t('game.shop.dailyGoal', { done: String(Math.min(game.today_xp, game.daily_goal_xp)), goal: String(game.daily_goal_xp) })}</Text>
        <ProgressBar value={goalPct} color={colors.success} />
        <Text style={styles.muted}>
          {t('game.shop.gemsBody')}
        </Text>
        {game.recent_gems.length > 0 && (
          <View style={styles.list}>
            {game.recent_gems.map((g, i) => (
              <View key={`${g.at}-${i}`} style={styles.row}>
                <Text style={styles.rowLabel}>{gemReasonLabel(g.reason)}</Text>
                <Text style={[styles.rowValue, { color: g.amount > 0 ? colors.success : colors.muted }]}>
                  {g.amount > 0 ? '+' : ''}{g.amount}
                </Text>
              </View>
            ))}
          </View>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md, backgroundColor: colors.background },
  card: { gap: space.sm },
  big: { ...type.title, fontSize: 26 },
  heading: { ...type.heading, marginTop: space.sm },
  muted: { ...type.body, color: colors.muted },
  list: { marginTop: space.sm, gap: space.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 28, alignItems: 'center' },
  rowLabel: { ...type.body },
  rowValue: { fontWeight: '800', fontSize: 16 },
});
