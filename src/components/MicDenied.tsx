// Micrófono denegado: qué pasa, cómo activarlo (botón a Ajustes) y qué se puede hacer mientras tanto.
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { openAppSettings } from '@/lib/mic';
import { Button } from './ui';

export function MicDenied({ alternative }: { alternative: 'speaking' | 'conversation' }) {
  const { t } = useI18n();
  return (
    <View style={styles.box} accessibilityRole="alert" testID="mic-denied">
      <Text style={styles.title}>{t('mic.deniedTitle')}</Text>
      <Text style={styles.body}>{t('mic.denied')}</Text>
      <Button title={t('mic.openSettings')} icon="cog-outline" variant="secondary" onPress={openAppSettings} testID="mic-open-settings" />
      <Text style={styles.small}>{alternative === 'conversation' ? t('mic.alternativeConversation') : t('mic.alternativeSpeaking')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.warningBg, borderRadius: radius, padding: 14, gap: 8 },
  title: { color: colors.warning, fontWeight: '900', fontSize: 16 },
  body: { color: colors.text, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 13, lineHeight: 18 },
});
