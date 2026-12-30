// Progreso semanal: barras por día (lunes → domingo) y meta de puntos
import { StyleSheet, Text, View } from 'react-native';
import { colors, WEEKLY_GOAL } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { Card } from './ui';
import { type MessageKey, useI18n } from '@/i18n';

const BAR_MAX = 72; // altura máxima de barra en px

export function WeeklyProgress() {
  const { t } = useI18n();
  const { weekly } = useGame();
  const total = weekly.reduce((sum, d) => sum + d.points, 0);
  const max = Math.max(...weekly.map((d) => d.points), 1);
  const today = new Date().toISOString().slice(0, 10);
  const goalPct = Math.min(total / WEEKLY_GOAL, 1) * 100;

  return (
    <Card>
      <Text style={styles.title}>{t('path.weekly.title')}</Text>

      {/* Barras por día; la de hoy en rojo */}
      <View style={styles.bars}>
        {weekly.map((d, i) => (
          <View key={d.day} style={styles.col}>
            <Text style={styles.value}>{d.points || ''}</Text>
            <View
              style={[
                styles.bar,
                { height: 6 + (d.points / max) * BAR_MAX },
                d.day === today ? styles.today : null,
              ]}
            />
            <Text style={styles.label}>{t(`path.weekly.days.d${i}` as MessageKey)}</Text>
          </View>
        ))}
      </View>

      {/* Meta semanal */}
      <Text style={styles.goalText}>
        {t('path.weekly.goal', { total: String(total), goal: String(WEEKLY_GOAL) })} {total >= WEEKLY_GOAL ? '🔥' : ''}
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${goalPct}%` }]} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontWeight: '800', fontSize: 16, color: colors.text },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 12 },
  col: { alignItems: 'center', flex: 1 },
  value: { fontSize: 10, color: colors.muted, marginBottom: 2 },
  bar: { width: 18, borderRadius: 6, backgroundColor: colors.sky },
  today: { backgroundColor: colors.accent },
  label: { marginTop: 4, color: colors.muted, fontWeight: '600' },
  goalText: { marginTop: 14, color: colors.text, fontWeight: '600' },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.border, marginTop: 6, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.gold },
});
