// Préparer le DELF: un examen por nivel, en Entraînement (feedback y reintentos) o Examen blanc (con tiempo y
// resultados al final). Preparación y simulación: OuiOui no certifica (se dice siempre en pantalla).
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { Button } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { getDelfOverview, startDelfAttempt, type DelfMode, type DelfOverviewItem } from '@/lib/delf-api';
import { useI18n } from '@/i18n';
import { track } from '@/lib/analytics';
import { loadErrorMessage } from '@/lib/errors';

export default function DelfHome() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<DelfOverviewItem[] | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await getDelfOverview());
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function open(examId: number, mode: DelfMode) {
    setBusy(`${examId}-${mode}`);
    try {
      const a = await startDelfAttempt(examId, mode);
      track('delf_started', { level: a.exam.level, mode: a.mode });
      router.push({ pathname: '/delf/[id]', params: { id: a.id } });
    } catch (e) {
      setFailed(e ?? true);
    } finally {
      setBusy(null);
    }
  }

  if (!items) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.primary} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <Banner tone="info" message={t('usage.delf.disclaimer')} />
      <Button title={t('usage.delf.v2.history')} variant="secondary" icon="chart-line" onPress={() => router.push('/delf/history' as Href)} />
      {items.map(({ exam, in_progress, last }) => (
        <View key={exam.id} style={styles.card}>
          <View style={styles.head}>
            <Text style={[styles.level, { backgroundColor: levelColors[exam.level] }]}>{exam.level}</Text>
            <Text style={styles.title} numberOfLines={2}>{exam.title}</Text>
          </View>
          <Text style={styles.meta}>
            {(['listening', 'reading', 'writing', 'speaking'] as const).map((p) => `${t(`usage.delf.parts.${p}`)} · ${
              p === 'speaking' && exam.minutes.speaking_prep
                ? t('usage.delf.v2.withPrep', { n: String(exam.minutes[p]), prep: String(exam.minutes.speaking_prep) })
                : t('usage.delf.minutes', { n: String(exam.minutes[p]) })}`).join('\n')}
          </Text>
          {last && (
            <Text style={styles.last}>
              {last.total !== null && last.estimation
                ? t('usage.delf.last', { total: String(last.total), estimation: t(`usage.delf.estimation.${last.estimation}`) })
                : t('usage.delf.lastNoTotal')}
            </Text>
          )}
          {last && (
            <Button title={t('usage.delf.review')} variant="ghost" icon="chart-box-outline"
              onPress={() => router.push({ pathname: '/delf/[id]', params: { id: last.id } })} />
          )}
          {(['training', 'mock'] as const).map((mode) => (
            <View key={mode} style={{ gap: 4 }}>
              <Button
                title={`${mode === 'training' ? t('usage.delf.training') : t('usage.delf.mock')} · ${in_progress?.mode === mode ? t('usage.delf.resume') : t('usage.delf.start')}`}
                variant={mode === 'mock' ? 'primary' : 'secondary'} icon={mode === 'mock' ? 'timer-outline' : 'school-outline'}
                loading={busy === `${exam.id}-${mode}`} onPress={() => open(exam.id, mode)} />
              <Text style={styles.small}>{mode === 'training' ? t('usage.delf.trainingHint') : t('usage.delf.mockHint')}</Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  level: { color: colors.cream, fontWeight: '900', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  title: { flex: 1, color: colors.primaryDark, fontWeight: '900', fontSize: 18 },
  meta: { color: colors.muted, lineHeight: 20 },
  last: { color: colors.text, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 12 },
});
