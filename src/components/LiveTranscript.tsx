// Transcripción provisional mientras se graba (experimental, development build con EXPO_PUBLIC_ENABLE_LIVE_STT=1).
// En Expo Go no se muestra nada. La corrección siempre usa la transcripción final (Whisper).
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { LIVE_STT, useLiveTranscript } from '@/lib/live-stt';
import { useI18n } from '@/i18n';

export const liveSttOn = LIVE_STT === 'on';

export function LiveTranscript({ active }: { active: boolean }) {
  const { t } = useI18n();
  const live = useLiveTranscript(active && liveSttOn);
  if (!liveSttOn || !active) return null;
  if (live.error) return <Text style={styles.note}>{t('usage.liveStt.unavailable')}</Text>;
  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      <Text style={styles.count}>{t('usage.liveStt.provisional', { n: String(live.words) })}</Text>
      {!!live.text && <Text style={styles.text} numberOfLines={4}>{live.text}</Text>}
      <Text style={styles.note}>{t('usage.liveStt.hint')}</Text>
    </View>
  );
}

/** Etiqueta del texto de Whisper cuando el experimento está activo. */
export function FinalTranscriptTag() {
  const { t } = useI18n();
  if (!liveSttOn) return null;
  return <Text style={styles.tag}>{t('usage.liveStt.final')}</Text>;
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', padding: 10, gap: 4 },
  count: { color: colors.primaryDark, fontWeight: '900' },
  text: { color: colors.muted, fontStyle: 'italic', lineHeight: 20 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  tag: { alignSelf: 'flex-start', color: colors.success, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
});
