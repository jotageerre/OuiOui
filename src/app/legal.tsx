// Política de privacidad y términos (BORRADOR). Ruta pública: se puede leer antes de registrarse.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LegalDocs, type LegalDocKind } from '@/components/LegalDocs';
import { colors, space, type } from '@/constants/theme';
import { useI18n } from '@/i18n';

export default function LegalScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const kind: LegalDocKind = doc === 'privacy' || doc === 'terms' ? doc : 'all';
  const title = kind === 'privacy' ? t('help.privacy') : kind === 'terms' ? t('help.terms') : t('privacy.legalTitle');
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.bar}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={8}
          style={styles.back} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
        <LegalDocs doc={kind} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, minHeight: 52 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: type.heading,
  content: { padding: space.lg },
});
