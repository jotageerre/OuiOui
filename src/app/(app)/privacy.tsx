// Perfil → Privacidad y datos: qué guarda OuiOui, textos legales (borrador) y eliminar la cuenta.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, space, type } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { isAnalyticsEnabled, loadAnalyticsPreference, setAnalyticsEnabled } from '@/lib/analytics';
import { exportMyData } from '@/lib/data-export';
import { loadErrorMessage } from '@/lib/errors';

const ITEMS: { key: 'account' | 'learning' | 'writing' | 'speaking' | 'ai' | 'noTracking' | 'league'; icon: IconName }[] = [
  { key: 'account', icon: 'account-outline' },
  { key: 'learning', icon: 'chart-line' },
  { key: 'writing', icon: 'fountain-pen-tip' },
  { key: 'speaking', icon: 'microphone-outline' },
  { key: 'ai', icon: 'robot-outline' },
  { key: 'noTracking', icon: 'eye-off-outline' },
  { key: 'league', icon: 'trophy-outline' },
];

export default function PrivacyScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState(isAnalyticsEnabled());
  const [exporting, setExporting] = useState(false);
  useEffect(() => { loadAnalyticsPreference().then(setStats); }, []);

  async function doExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const r = await exportMyData();
      if (r === 'unavailable') Alert.alert(t('dataExport.button'), t('dataExport.shareUnavailable'));
    } catch (e) {
      Alert.alert(t('dataExport.button'), loadErrorMessage(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
      <Stack.Screen options={{ title: t('privacy.title') }} />
      <Text style={styles.lead}>{t('privacy.lead')}</Text>
      <Card style={{ gap: space.md }}>
        {ITEMS.map((d) => (
          <View key={d.key} style={styles.row}>
            <MaterialCommunityIcons name={d.icon} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t(`privacy.items.${d.key}.title`)}</Text>
              <Text style={styles.text}>{t(`privacy.items.${d.key}.text`)}</Text>
            </View>
          </View>
        ))}
      </Card>

      <Card style={styles.menu}>
        <MenuRow icon="shield-account-outline" label={t('help.privacy')} onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })} />
        <MenuRow icon="file-document-outline" label={t('help.terms')} onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })} />
        <MenuRow icon="download-outline" label={exporting ? t('dataExport.working') : t('dataExport.button')} onPress={doExport} />
        <MenuRow icon="delete-outline" label={t('privacy.deleteAccount')} danger onPress={() => router.push('/delete-account')} last />
      </Card>
      <Text style={styles.text}>{t('dataExport.hint')}</Text>

      {/* Estadísticas anónimas: se pueden desactivar (preferencia guardada en el móvil) */}
      <Card style={styles.toggle}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>{t('analyticsPref.title')}</Text>
          <Text style={styles.text}>{t('analyticsPref.text')}</Text>
        </View>
        <Switch value={stats} onValueChange={(v) => { setStats(v); void setAnalyticsEnabled(v); }}
          accessibilityLabel={t('analyticsPref.title')} trackColor={{ true: colors.primary, false: colors.border }} />
      </Card>
    </ScrollView>
  );
}

function MenuRow({ icon, label, onPress, danger, last }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.menuRow, !last && styles.divider, pressed && { backgroundColor: colors.selected }]}>
      <MaterialCommunityIcons name={icon} size={22} color={danger ? colors.secondary : colors.primary} />
      <Text style={[styles.menuLabel, danger && { color: colors.secondary }]}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  lead: { ...type.body, color: colors.muted },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  title: type.heading,
  text: { ...type.body, color: colors.muted },
  menu: { padding: 0, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.lg },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  menuLabel: { flex: 1, ...type.body, fontWeight: '700' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
