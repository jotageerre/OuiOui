// Piezas de Cartes express: barra de acentos, indicador de micrófono y pila de tarjetas.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { useReduceMotion } from '@/lib/motion';
import type { VoicePhase } from '@/lib/cartes/voice-flow';

export const FRENCH_CHARS = ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'ü', 'œ'] as const;

export function AccentBar({ onPick }: { onPick: (ch: string) => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.accents} accessibilityLabel={t('preBeta.cartes.accents')}>
      {FRENCH_CHARS.map((ch) => (
        <Pressable key={ch} onPress={() => onPick(ch)} style={styles.accentKey} accessibilityRole="button" accessibilityLabel={ch}>
          <Text style={styles.accentText}>{ch}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const MIC_LABEL: Record<VoicePhase, 'ready' | 'listening' | 'processing' | 'paused' | 'error' | 'off'> = {
  ready: 'ready', listening: 'listening', processing: 'processing', correct: 'processing', incorrect: 'processing',
  uncertain: 'listening', transitioning: 'processing', paused: 'paused', completed: 'off', error: 'error',
};

/** Indicador SIEMPRE visible del estado del micrófono (icono + texto: no depende solo del color). */
export function MicIndicator({ phase, on }: { phase: VoicePhase; on: boolean }) {
  const { t } = useI18n();
  const reduce = useReduceMotion();
  const [pulse] = useState(() => new Animated.Value(0));
  const live = on && (phase === 'listening' || phase === 'processing' || phase === 'uncertain');
  useEffect(() => {
    if (!live || reduce) { pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [live, reduce, pulse]);
  const key = on ? MIC_LABEL[phase] : 'off';
  const label = t(`preBeta.cartes.mic.${key}` as 'preBeta.cartes.mic.ready');
  const color = key === 'error' ? colors.error : live ? colors.success : colors.muted;
  return (
    <View style={styles.micRow} accessibilityRole="text" accessibilityLabel={t('preBeta.cartes.micA11y', { state: label })} accessibilityLiveRegion="polite">
      <View style={styles.micWrap}>
        {live && !reduce && (
          <Animated.View style={[styles.micPulse, { borderColor: color, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] }) }] }]} />
        )}
        <MaterialCommunityIcons name={live ? 'microphone' : key === 'error' ? 'microphone-off' : 'microphone-outline'} size={26} color={color} />
      </View>
      <Text style={[styles.micText, { color }]}>{label}</Text>
    </View>
  );
}

/** Tarjeta principal con dos tarjetas «de relleno» detrás (pila de pendientes). */
export function CardStack({ remaining, children, anim }: { remaining: number; children: React.ReactNode; anim: Animated.Value }) {
  return (
    <View style={styles.stack}>
      {remaining > 2 && <View style={[styles.ghost, { top: 16, left: 24, right: 24 }]} />}
      {remaining > 1 && <View style={[styles.ghost, { top: 8, left: 12, right: 12 }]} />}
      <Animated.View style={[styles.main, { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  accents: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  accentKey: { minWidth: 40, height: 44, borderRadius: 10, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  accentText: { color: colors.primaryDark, fontWeight: '800', fontSize: 18 },
  micRow: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'center', minHeight: 44 },
  micWrap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  micPulse: { position: 'absolute', width: 36, height: 36, borderRadius: 18, borderWidth: 2 },
  micText: { fontWeight: '800', fontSize: 14 },
  stack: { minHeight: 200, justifyContent: 'center' },
  ghost: { position: 'absolute', bottom: 0, height: 170, backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, opacity: 0.7 },
  main: { backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 24, minHeight: 170, alignItems: 'center', justifyContent: 'center', gap: 10 },
});
