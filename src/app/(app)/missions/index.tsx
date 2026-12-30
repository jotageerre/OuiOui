// Missions: situaciones reales que combinan las actividades de siempre (escucha, lectura, Parler, Écrire, Conversation).
// Arriba, los Scénarios (misiones largas con contexto persistente); ?kind=scenario muestra solo esos.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, EmptyState } from '@/components/kit';
import { Button, ProgressBar } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, levelColors, radius } from '@/constants/theme';
import { getMissions, type MissionSummary } from '@/lib/experiences';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function MissionsScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<MissionSummary[] | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { kind } = useLocalSearchParams<{ kind?: string }>();

  const load = useCallback(async () => {
    try {
      setItems(await getMissions());
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!items) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }
  if (items.length === 0) return <EmptyState title={t('nav.screens.missions')} message={t('explore.missions.empty')} />;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.primary} />}>
      {[
        { key: 'scenario', title: t('usage.scenario.section'), hint: t('usage.scenario.sectionHint'), list: items.filter((m) => m.kind === 'scenario') },
        { key: 'mission', title: t('nav.screens.missions'), hint: t('explore.missions.intro'), list: kind === 'scenario' ? [] : items.filter((m) => m.kind !== 'scenario') },
      ].filter((g) => g.list.length > 0).map((g) => (
      <View key={g.key} style={{ gap: 12 }}>
      <Text style={styles.section} accessibilityRole="header">{g.title}</Text>
      <Text style={styles.muted}>{g.hint}</Text>
      {g.list.map((m) => (
        <Pressable key={m.id} onPress={() => router.push({ pathname: '/missions/[id]', params: { id: String(m.id) } })}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]} accessibilityRole="button"
          accessibilityLabel={`${m.title_fr}. ${m.description}`}>
          <View style={styles.head}>
            <View style={[styles.icon, { backgroundColor: levelColors[m.level] }]}>
              <MaterialCommunityIcons name={m.icon as IconName} size={24} color={colors.cream} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{m.title_fr}</Text>
              <Text style={styles.meta}>{m.kind === 'scenario' ? `${t('usage.scenario.badge')} · ` : ''}{m.level} · {t('explore.missions.steps', { count: m.steps })} · +{m.xp_reward} XP</Text>
            </View>
            {m.completed_once && <MaterialCommunityIcons name="check-decagram" size={24} color={colors.success} accessibilityLabel={t('explore.missions.completed')} />}
          </View>
          <Text style={styles.body} numberOfLines={3}>{m.description}</Text>
          {m.recommended && <Text style={styles.recommended}>{t('explore.missions.recommended')}</Text>}
          {m.status === 'in_progress' && m.done_steps > 0 && (
            <View style={{ gap: 4 }}>
              <ProgressBar value={m.done_steps / m.steps} color={colors.primary} height={6} />
              <Text style={styles.meta}>{t('explore.missions.progress', { done: String(m.done_steps), total: String(m.steps) })}</Text>
            </View>
          )}
        </Pressable>
      ))}
      </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  section: { fontWeight: '900', fontSize: 20, color: colors.primaryDark, marginTop: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '900', fontSize: 17, color: colors.text },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  body: { color: colors.text, lineHeight: 20 },
  recommended: { color: colors.success, fontWeight: '800', fontSize: 12 },
});
