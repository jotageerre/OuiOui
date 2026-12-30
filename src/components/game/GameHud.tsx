// Indicador de vidas, gemas y racha. Al pulsarlo abre «Vidas y gemas».
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, space } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { formatWait, minutesUntil } from '@/lib/game-format';
import { useI18n } from '@/i18n';

/** Fecha actual que se actualiza cada `ms` (para las cuentas atrás). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function GameHud({ compact }: { compact?: boolean }) {
  const { game } = useGame();
  const { t, formatNumber } = useI18n();
  const now = useNow();
  if (!game) return null;
  const mins = game.hearts < game.hearts_max ? minutesUntil(game.next_heart_at, now) : null;
  const heartsText = `${game.hearts}/${game.hearts_max}`;
  const a11y = t('game.a11yHud', {
    hearts: String(game.hearts), max: String(game.hearts_max), gems: game.gems, streak: game.streak,
    next: mins !== null ? t('game.a11yHudNext', { wait: formatWait(mins) }) : '',
  });

  return (
    <Pressable
      onPress={() => router.push('/shop')}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint={t('game.a11yHudHint')}
    >
      <View style={styles.pill}>
        <Text style={styles.icon}>❤️</Text>
        <Text style={[styles.value, game.hearts === 0 && { color: colors.error }]}>{heartsText}</Text>
        {!compact && mins !== null && <Text style={styles.sub}>· {formatWait(mins)}</Text>}
      </View>
      <View style={styles.pill}>
        <Text style={styles.icon}>💎</Text>
        <Text style={styles.value}>{formatNumber(game.gems)}</Text>
      </View>
      <View style={styles.pill}>
        <Text style={styles.icon}>🔥</Text>
        <Text style={styles.value}>{game.streak}</Text>
        {game.streak_freezes > 0 && <Text style={styles.sub}>· 🧊{game.streak_freezes}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', minHeight: 44, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  icon: { fontSize: 15 },
  value: { color: colors.text, fontWeight: '800', fontSize: 15 },
  sub: { color: colors.muted, fontWeight: '600', fontSize: 13 },
});
