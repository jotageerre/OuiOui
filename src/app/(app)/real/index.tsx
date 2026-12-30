// Français réel: textos auténticos breves (noticias, diálogos, cultura) servidos desde el backend.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { Button } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { getRealContent, type RealItem } from '@/lib/experiences';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function RealListScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<RealItem[] | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setItems(await getRealContent());
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.muted}>{t('explore.real.intro')}</Text>
      {!!failed && <><Banner tone="error" message={loadErrorMessage(failed)} /><Button title={t('common.retry')} onPress={load} icon="refresh" /></>}
      {!items && !failed && <ActivityIndicator color={colors.primary} />}
      {items?.map((r) => (
        <Pressable key={r.id} onPress={() => router.push({ pathname: '/real/[id]', params: { id: String(r.id) } })}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${r.title_fr}. ${r.summary}`}>
          <View style={styles.row}>
            <Text style={[styles.level, { backgroundColor: levelColors[r.level as 'A2' | 'B1' | 'B2' | 'C1'] ?? colors.primary }]}>{r.level}</Text>
            <Text style={styles.kind}>{t(`explore.real.kinds.${r.kind}`)}</Text>
            {r.done && <Text style={styles.done}>✓ {t('explore.real.done')}</Text>}
          </View>
          <Text style={styles.title}>{r.title_fr}</Text>
          <Text style={styles.body}>{r.summary}</Text>
          <Text style={styles.meta}>{t('explore.real.questions', { count: r.questions })}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 6, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { color: colors.cream, fontWeight: '900', fontSize: 12, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  kind: { color: colors.muted, fontWeight: '800', fontSize: 12 },
  done: { color: colors.success, fontWeight: '800', fontSize: 12 },
  title: { fontWeight: '900', fontSize: 17, color: colors.text },
  body: { color: colors.text, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
});
