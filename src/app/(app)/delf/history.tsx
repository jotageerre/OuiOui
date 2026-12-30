// «Mes examens»: historial de exámenes terminados. Cada intento se compara SOLO con el anterior del mismo nivel y
// modo (un examen blanco cronometrado y un entrenamiento con feedback no son comparables). Tendencias por prueba con
// la regla del servidor: con menos de 3 notas «Datos insuficientes» (nunca una tendencia inventada).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { Button } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { DELF_PARTS, type DelfHistoryGroup, type DelfTrend, getDelfHistory } from '@/lib/delf-api';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

const TREND_ICON: Record<DelfTrend['trend'], string> = { up: '↗', stable: '→', down: '↘', insufficient: '·' };

export default function DelfHistory() {
  const { t, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const [groups, setGroups] = useState<DelfHistoryGroup[] | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setGroups(await getDelfHistory());
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!groups) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.hint}>{t('usage.delf.v2.historyHint')}</Text>
      {groups.length === 0 && <Banner tone="info" message={t('usage.delf.v2.noHistory')} />}
      {groups.map((g) => (
        <View key={`${g.level}-${g.mode}`} style={styles.card}>
          <View style={styles.head}>
            <Text style={[styles.level, { backgroundColor: levelColors[g.level] }]}>{g.level}</Text>
            <Text style={styles.title}>{g.mode === 'mock' ? t('usage.delf.mock') : t('usage.delf.training')}</Text>
          </View>

          {g.attempts.map((x) => (
            <View key={x.id} style={styles.attempt}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.item}>{x.exam_title}</Text>
                <Text style={styles.meta}>{formatDate(x.finished_at)}</Text>
                <Text style={styles.meta}>
                  {x.total === null ? t('usage.delf.v2.noTotal')
                    : x.previous_total !== null && x.delta_total !== null
                      ? t('usage.delf.v2.vsPrevious', { prev: String(x.previous_total), total: String(x.total), delta: signed(x.delta_total) })
                      : t('usage.delf.v2.firstOfLevel')}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={styles.total}>{x.total !== null ? `${x.total} / 100` : '—'}</Text>
                <Button title={t('usage.delf.review')} variant="ghost" onPress={() => router.push({ pathname: '/delf/[id]', params: { id: x.id } })} />
              </View>
            </View>
          ))}

          <Text style={styles.kicker}>{t('usage.delf.v2.trendTitle')}</Text>
          {(['total', ...DELF_PARTS] as const).map((k) => {
            const tr = g.trends[k];
            return (
              <View key={k} style={styles.trendRow}>
                <Text style={styles.trendLabel}>{k === 'total' ? t('usage.delf.total') : t(`usage.delf.parts.${k}`)}</Text>
                <Text style={[styles.trend, tr.trend === 'up' && { color: colors.success }, tr.trend === 'down' && { color: colors.error }]}>
                  {TREND_ICON[tr.trend]} {t(`usage.delf.v2.trend.${tr.trend}`)}{tr.delta !== null && tr.trend !== 'insufficient' ? ` (${signed(tr.delta)})` : ''}
                </Text>
              </View>
            );
          })}
          <Text style={styles.small}>{t('usage.delf.v2.trendRule')}</Text>
        </View>
      ))}
      <Text style={styles.small}>{t('usage.delf.disclaimer')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  hint: { color: colors.muted, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  level: { color: colors.cream, fontWeight: '900', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  title: { flex: 1, color: colors.primaryDark, fontWeight: '900', fontSize: 18 },
  attempt: { flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  item: { color: colors.text, fontWeight: '800' },
  meta: { color: colors.muted, lineHeight: 19 },
  total: { color: colors.primary, fontWeight: '900', fontSize: 16 },
  kicker: { color: colors.muted, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  trendRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  trendLabel: { color: colors.text, flex: 1 },
  trend: { color: colors.text, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
});
