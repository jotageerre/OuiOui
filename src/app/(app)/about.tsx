// Acerca de OuiOui: versión, soporte (pendiente), IA, sonido y licencias de código abierto.
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '@/components/ui';
import { colors, space, type } from '@/constants/theme';
import { useI18n } from '@/i18n';

// Dependencias principales y su licencia (consultadas en node_modules/*/package.json). Nombres propios: no se traducen.
const LICENSES: [string, string][] = [
  ['React / React Native', 'MIT'],
  ['Expo SDK / Expo Router', 'MIT'],
  ['Supabase JS', 'MIT'],
  ['React Navigation', 'MIT'],
  ['Reanimated · Gesture Handler · Screens · Safe Area Context', 'MIT'],
  ['@react-native-async-storage/async-storage', 'MIT'],
  ['@expo/vector-icons', 'MIT · Material Design Icons (pictogrammers.com)'],
  ['react-native-url-polyfill', 'MIT'],
  ['ts-fsrs (FSRS → SQL)', 'MIT'],
];

export default function AboutScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? '—';
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
      <Stack.Screen options={{ title: t('about.title') }} />
      <View style={styles.hero}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logo} accessibilityIgnoresInvertColors accessible={false} importantForAccessibility="no" />
        <Text style={styles.name}>{t('common.appName')}</Text>
        <Text style={styles.muted}>{t('about.version', { version })}</Text>
      </View>

      <Card style={styles.card}>
        <Text style={styles.h}>{t('about.support')}</Text>
        <Text style={styles.body}>{t('about.supportText')}</Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h}>{t('about.contentTitle')}</Text>
        <Text style={styles.body}>{t('about.contentText')}</Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h}>{t('about.soundTitle')}</Text>
        <Text style={styles.body}>{t('about.soundText')}</Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h}>{t('about.licenses')}</Text>
        {LICENSES.map(([lib, lic]) => (
          <View key={lib} style={styles.row}>
            <Text style={[styles.body, { flex: 1 }]}>{lib}</Text>
            <Text style={styles.lic}>{lic}</Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  hero: { alignItems: 'center', gap: space.xs, marginBottom: space.sm },
  logo: { width: 88, height: 88, borderRadius: 22 },
  name: type.title,
  muted: { ...type.body, color: colors.muted },
  card: { gap: space.sm },
  h: type.heading,
  body: type.body,
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', paddingVertical: 2 },
  lic: { ...type.caption, color: colors.text, maxWidth: '45%' },
});
