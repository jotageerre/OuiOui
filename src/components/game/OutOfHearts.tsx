// Sin vidas: qué puede hacer el alumno. Nunca bloquea el estudio, solo la ruta nueva.
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { colors, space, type } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { GameError, refillHeartWithGems } from '@/lib/game';
import { formatWait, minutesUntil } from '@/lib/game-format';
import { Mascot } from '../Mascot';
import { Button, Card } from '../ui';
import { useNow } from './GameHud';
import { useI18n } from '@/i18n';
import { playSound } from '@/lib/sound';

export function OutOfHearts({ onRecovered }: { onRecovered?: () => void }) {
  const { t } = useI18n();
  const { game, setGame } = useGame();
  const now = useNow();
  const [buying, setBuying] = useState(false);
  const mins = game ? minutesUntil(game.next_heart_at, now) : null;
  const cost = game?.heart_refill_cost ?? 20;
  const canBuy = !!game && game.gems >= cost;

  async function buy() {
    if (buying) return;
    setBuying(true);
    try {
      const g = await refillHeartWithGems();
      setGame(g);
      playSound('life_recovered');
      onRecovered?.();
    } catch (e) {
      Alert.alert(t('game.outOfHearts.buyFailed'), e instanceof GameError ? e.message : t('game.outOfHearts.tryAgain'));
    } finally {
      setBuying(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Mascot mood="oops" size={100} />
      <Text style={styles.title} accessibilityRole="header">{t('game.outOfHearts.title')}</Text>
      <Text style={styles.body}>
        {mins !== null ? t('game.outOfHearts.nextIn', { wait: formatWait(mins) }) : ''}
        {t('game.outOfHearts.meanwhile')}
      </Text>

      <Card style={styles.card}>
        <Text style={styles.cardTitle}>{t('game.outOfHearts.recoverTitle')}</Text>
        <Text style={styles.cardBody}>
          {t('game.outOfHearts.recoverBody')}
          {game ? t('game.outOfHearts.recoveriesLeft', { count: game.recoveries_left }) : ''}
        </Text>
        <Button
          title={t('game.outOfHearts.practice')}
          icon="heart-plus-outline"
          disabled={game?.recoveries_left === 0}
          onPress={() => router.replace({ pathname: '/session', params: { mode: 'recovery', title: t('game.outOfHearts.recoverTitle') } })}
        />
        <Button
          title={t('game.outOfHearts.useGems', { cost: String(cost) })}
          variant="secondary"
          icon="diamond-stone"
          loading={buying}
          disabled={!canBuy}
          accessibilityHint={canBuy ? undefined : t('game.outOfHearts.needGems', { cost: String(cost), gems: String(game?.gems ?? 0) })}
          onPress={buy}
        />
      </Card>
      <Button title={t('common.back')} variant="ghost" onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.md, padding: space.xl },
  title: { ...type.title, textAlign: 'center' },
  body: { ...type.body, color: colors.muted, textAlign: 'center' },
  card: { alignSelf: 'stretch', gap: space.xs },
  cardTitle: type.heading,
  cardBody: { ...type.body, color: colors.muted },
});
