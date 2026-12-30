// Mascota de OuiOui: el pájaro del logo con una pequeña animación según el momento.
// Por ahora usa el icono existente; la prop `mood` deja preparado el cambio a
// ilustraciones o cosméticos propios en el futuro.
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { colors, shadow } from '@/constants/theme';
import { useI18n } from '@/i18n';

export type MascotMood = 'happy' | 'cheer' | 'oops' | 'idle';

interface Props {
  mood?: MascotMood;
  size?: number;
  message?: string;
}

export function Mascot({ mood = 'idle', size = 96, message }: Props) {
  const { t } = useI18n();
  const anim = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    anim.setValue(0);
    const animation =
      mood === 'oops'
        ? Animated.sequence([0, 1, 2, 3].map((i) => Animated.timing(anim, { toValue: i % 2 ? -1 : 1, duration: 70, useNativeDriver: true })))
        : Animated.spring(anim, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true });
    animation.start(() => {
      if (mood === 'oops') Animated.timing(anim, { toValue: 0, duration: 70, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    });
  }, [mood, anim]);

  const transform =
    mood === 'oops'
      ? [{ translateX: anim.interpolate({ inputRange: [-1, 1], outputRange: [-6, 6] }) }]
      : [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }];

  return (
    <View style={styles.wrap}>
      <Animated.View style={{ transform }}>
        <Image
          source={require('@/assets/images/logo.png')}
          style={[styles.image, { width: size, height: size, borderRadius: size * 0.24 }]}
          accessibilityIgnoresInvertColors
          accessibilityLabel={t('path.mascot')}
        />
      </Animated.View>
      {message && (
        <View style={styles.bubble}>
          <Text style={styles.bubbleText}>{message}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 10 },
  image: { ...shadow },
  bubble: {
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 280,
  },
  bubbleText: { color: colors.text, fontWeight: '700', textAlign: 'center' },
});
