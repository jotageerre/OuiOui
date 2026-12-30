// Histoires: historias ramificadas declarativas (el motor es único; cada historia son datos).
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { Button } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, radius } from '@/constants/theme';
import { getStories, type StorySummary } from '@/lib/experiences';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function StoriesScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<StorySummary[] | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setItems(await getStories());
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.muted}>{t('explore.stories.intro')}</Text>
      {!!failed && (
        <>
          <Banner tone="error" message={loadErrorMessage(failed)} />
          <Button title={t('common.retry')} onPress={load} icon="refresh" />
        </>
      )}
      {!items && !failed && <ActivityIndicator color={colors.primary} />}
      {items?.map((s) => (
        <Pressable key={s.id} onPress={() => router.push({ pathname: '/stories/[id]', params: { id: String(s.id) } })}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${s.title_fr}. ${s.description}`}>
          <MaterialCommunityIcons name={s.icon as IconName} size={30} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.title}>{s.title_fr}</Text>
            <Text style={styles.body} numberOfLines={3}>{s.description}</Text>
            <Text style={styles.meta}>
              {s.level} · +{s.xp_reward} XP{s.completed_once ? ` · ${t('explore.stories.completed')}` : s.started ? ` · ${t('explore.stories.continue')}` : ''}
            </Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  card: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: radius, padding: 14, borderWidth: 1, borderColor: colors.border },
  title: { fontWeight: '900', fontSize: 17, color: colors.text },
  body: { color: colors.text, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
});
