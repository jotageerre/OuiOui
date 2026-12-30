// Botón 🔊 que lee un texto francés con la voz del dispositivo
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { blockSfxFor } from '@/lib/sound';
import { speechDurationMs } from '@/lib/sound-core';

export function SpeakButton({ text, color = colors.primary, size = 22 }: { text: string; color?: string; size?: number }) {
  const { t } = useI18n();
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => void Speech.stop(), []);

  function speak() {
    Speech.stop();
    blockSfxFor(speechDurationMs(text));
    Speech.speak(text, {
      language: 'fr-FR',
      rate: 0.9,
      onStart: () => setSpeaking(true),
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  }

  return (
    <Pressable onPress={speak} hitSlop={8} style={styles.button} accessibilityRole="button" accessibilityLabel={t('common.listenTo', { text })}>
      <MaterialCommunityIcons name="volume-high" size={size} color={speaking ? colors.accent : color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
