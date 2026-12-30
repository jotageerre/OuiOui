// Aviso cuando el dispositivo no tiene voz francesa: explica cómo instalarla y abre los ajustes. No se usa otra voz.
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { openVoiceSettings } from '@/lib/tts';

export function VoiceMissingNotice({ onRetry }: { onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <View accessibilityLiveRegion="polite" testID="voice-missing"><Card style={{ gap: 8 }}>
      <Text style={styles.h} accessibilityRole="header">{t('preBeta.listen.noVoiceTitle')}</Text>
      <Text style={styles.body}>{t('preBeta.listen.noVoiceBody')}</Text>
      <Button title={t('preBeta.listen.noVoiceSettings')} icon="cog-outline" variant="secondary" onPress={openVoiceSettings} testID="voice-settings" />
      {onRetry && <Button title={t('preBeta.listen.noVoiceRetry')} variant="ghost" onPress={onRetry} testID="voice-retry" />}
    </Card></View>
  );
}

const styles = StyleSheet.create({
  h: { fontWeight: '900', fontSize: 16, color: colors.text },
  body: { color: colors.text, lineHeight: 21 },
});
