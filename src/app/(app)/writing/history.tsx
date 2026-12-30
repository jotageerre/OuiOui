// Mes écrits: historial de textos con su nota; abrir, comparar y volver a escribir
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '@/components/kit';
import { LoadError } from '@/components/LoadError';
import { Button } from '@/components/ui';
import { colors, levelColors } from '@/constants/theme';
import { scoreBand } from '@/lib/srs';
import { getWritingHistory } from '@/lib/study';
import type { WritingHistoryItem } from '@/lib/study-types';
import { useI18n } from '@/i18n';

const BAND = { great: colors.success, good: colors.primary, fair: colors.caution, low: colors.accent } as const;

export default function WritingHistoryScreen() {
  const { t, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<WritingHistoryItem[] | null>(null);
  const [loadFailed, setLoadFailed] = useState<unknown>(null);
  const load = useCallback(() => {
    getWritingHistory().then((x) => { setItems(x); setLoadFailed(null); }, (e) => setLoadFailed(e ?? true));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!items && loadFailed) return <View style={{ padding: 16 }}><LoadError error={loadFailed} onRetry={load} /></View>;
  if (!items) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.id}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      ListEmptyComponent={
        <EmptyState title={t('writing.history.emptyTitle')} message={t('writing.history.emptyBody')}
          action={<Button title={t('writing.history.goWrite')} onPress={() => router.navigate('/practice')} icon="fountain-pen-tip" />} />
      }
      renderItem={({ item }) => (
        <Pressable onPress={() => router.push({ pathname: '/writing/result/[id]', params: { id: item.id } })}
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <View style={styles.head}>
            <Text style={[styles.level, { backgroundColor: levelColors[item.level] }]}>{item.level}</Text>
            <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
            {item.overall_score !== null ? (
              <Text style={[styles.score, { color: BAND[scoreBand(item.overall_score)] }]}>{item.overall_score}</Text>
            ) : (
              <Text style={styles.pending}>{t('writing.history.pending')}</Text>
            )}
          </View>
          <Text style={styles.excerpt} numberOfLines={2}>{item.excerpt}</Text>
          <Text style={styles.meta}>{formatDate(item.created_at, 'dayMonthYear')} · {t('common.words', { count: item.word_count })}</Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  item: { backgroundColor: colors.card, borderRadius: 18, padding: 14, gap: 6, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { color: colors.cream, fontWeight: '900', fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  title: { flex: 1, fontWeight: '900', color: colors.text },
  score: { fontWeight: '900', fontSize: 18 },
  pending: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  excerpt: { color: colors.text, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 12 },
});
