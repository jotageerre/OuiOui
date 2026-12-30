// Ruta inexistente (enlace antiguo, deep link inválido o corrupto): pantalla propia en lugar de la de Expo Router.
// No se muestra ni se registra la ruta pedida (podría llevar datos): solo que ocurrió.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { track } from '@/lib/analytics';

export default function NotFoundScreen() {
  const { t } = useI18n();
  useEffect(() => { track('route_not_found'); }, []);
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <MaterialCommunityIcons name="map-marker-question-outline" size={64} color={colors.primary} />
      <Text style={styles.title} accessibilityRole="header">{t('notFound.title')}</Text>
      <Text style={styles.body}>{t('notFound.body')}</Text>
      <View style={{ alignSelf: 'stretch' }}>
        <Button title={t('notFound.home')} icon="home-outline" onPress={() => router.replace('/')} testID="not-found-home" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  body: { color: colors.muted, fontSize: 16, lineHeight: 22, textAlign: 'center' },
});
