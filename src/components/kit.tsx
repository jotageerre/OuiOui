// Kit visual de OuiOui para las pantallas principales: cabeceras, chips,
// indicadores, avisos, barras de puntuación y botón de audio.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '@/constants/learning';
import { colors, levelColors, radius, shadow } from '@/constants/theme';
import { playFrench, type AudioRef } from '@/lib/audio';
import { LEVELS, type Level } from '@/lib/types';
import { Mascot } from './Mascot';
import { useI18n } from '@/i18n';

// ------------------------------------------------------------- cabecera
export function ScreenHeader({ title, subtitle, right, compact }: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  compact?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + (compact ? 6 : 12) }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {subtitle && <Text style={styles.headerSubtitle} numberOfLines={2}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

// ------------------------------------------------------------- indicadores
export function StatPill({ icon, value, color, label }: { icon: IconName; value: string | number; color: string; label: string }) {
  return (
    <View style={styles.pill} accessibilityLabel={`${label}: ${value}`}>
      <MaterialCommunityIcons name={icon} size={18} color={color} />
      <Text style={styles.pillText}>{value}</Text>
    </View>
  );
}

// ------------------------------------------------------------- chips
export function Chip({ label, selected, onPress, icon, color = colors.primary, disabled }: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: color, borderColor: color },
        pressed && { opacity: 0.8 },
        disabled && { opacity: 0.4 },
      ]}
    >
      {icon && <MaterialCommunityIcons name={icon} size={16} color={selected ? colors.cream : color} />}
      <Text style={[styles.chipText, selected && { color: colors.cream }]}>{label}</Text>
    </Pressable>
  );
}

export function LevelSelector({ value, onChange }: { value: Level; onChange: (level: Level) => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('path.levelGroup')}>
      {LEVELS.map((l) => (
        <Chip key={l} label={l} selected={value === l} onPress={() => onChange(l)} color={levelColors[l]} />
      ))}
    </View>
  );
}

// ------------------------------------------------------------- títulos y avisos
export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {action}
    </View>
  );
}

export function Banner({ tone = 'info', icon, title, message, action }: {
  tone?: 'info' | 'warn' | 'error' | 'success';
  icon?: IconName;
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  const palette = {
    info: { bg: colors.selectedBg, fg: colors.primaryDark, icon: 'information-outline' as IconName },
    warn: { bg: colors.warningBg, fg: colors.warning, icon: 'alert-outline' as IconName },
    error: { bg: colors.errorBg, fg: colors.error, icon: 'alert-circle-outline' as IconName },
    success: { bg: colors.successBg, fg: colors.success, icon: 'check-circle' as IconName },
  }[tone];
  return (
    <View style={[styles.banner, { backgroundColor: palette.bg }]} accessibilityRole="alert">
      <MaterialCommunityIcons name={icon ?? palette.icon} size={22} color={palette.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        {title && <Text style={[styles.bannerTitle, { color: palette.fg }]}>{title}</Text>}
        <Text style={[styles.bannerText, { color: palette.fg }]}>{message}</Text>
        {action}
      </View>
    </View>
  );
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Mascot size={84} mood="idle" />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{message}</Text>
      {action}
    </View>
  );
}

// ------------------------------------------------------------- puntuaciones
export function ScoreBar({ label, value, color = colors.primary }: { label: string; value: number; color?: string }) {
  const { t } = useI18n();
  const width = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.timing(width, { toValue: value, duration: 700, useNativeDriver: false }).start();
  }, [value, width]);
  return (
    <View style={styles.score} accessibilityLabel={t('path.scoreA11y', { label, value: String(value) })}>
      <View style={styles.scoreHead}>
        <Text style={styles.scoreLabel}>{label}</Text>
        <Text style={styles.scoreValue}>{value}</Text>
      </View>
      <View style={styles.scoreTrack}>
        <Animated.View
          style={[styles.scoreFill, { backgroundColor: color, width: width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]}
        />
      </View>
    </View>
  );
}

// ------------------------------------------------------------- audio
export function AudioButton({ text, url, audioRef, size = 22, label, slow, style }: {
  text: string;
  url?: string | null;
  audioRef?: AudioRef;
  size?: number;
  label?: string;
  slow?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  async function play() {
    setBusy(true);
    try {
      await playFrench(text, { url, ref: audioRef, slow });
    } finally {
      setTimeout(() => setBusy(false), 600);
    }
  }
  return (
    <Pressable
      onPress={play}
      hitSlop={8}
      style={({ pressed }) => [styles.audio, { width: size + 22, height: size + 22, borderRadius: (size + 22) / 2 }, pressed && { opacity: 0.7 }, style]}
      accessibilityRole="button"
      accessibilityLabel={label ?? t('common.listenTo', { text })}
    >
      <MaterialCommunityIcons name={slow ? 'tortoise' : 'volume-high'} size={size} color={busy ? colors.accent : colors.primary} />
    </Pressable>
  );
}

// ------------------------------------------------------------- tarjeta de acción
export function ActionCard({ icon, color, title, subtitle, onPress, badge, style }: {
  icon: IconName;
  color: string;
  title: string;
  subtitle?: string;
  onPress: () => void;
  badge?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}${subtitle ? `. ${subtitle}` : ''}`}
      style={({ pressed }) => [styles.action, pressed && { transform: [{ scale: 0.98 }] }, style]}
    >
      <View style={[styles.actionIcon, { backgroundColor: color }]}>
        <MaterialCommunityIcons name={icon} size={26} color={colors.cream} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.actionTitle}>{title}</Text>
        {subtitle && <Text style={styles.actionSubtitle} numberOfLines={2}>{subtitle}</Text>}
      </View>
      {badge ? <Text style={[styles.badge, { backgroundColor: color }]}>{badge}</Text> : (
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: colors.bg,
  },
  headerTitle: { fontSize: 28, fontWeight: '900', color: colors.text },
  headerSubtitle: { color: colors.muted, marginTop: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.card,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillText: { fontWeight: '900', color: colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipText: { fontWeight: '800', color: colors.text },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  sectionTitle: { fontSize: 19, fontWeight: '900', color: colors.text },
  banner: { flexDirection: 'row', gap: 10, borderRadius: radius, padding: 12, alignItems: 'flex-start' },
  bannerTitle: { fontWeight: '900' },
  bannerText: { lineHeight: 20 },
  empty: { alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 19, fontWeight: '900', color: colors.text, textAlign: 'center' },
  emptyText: { color: colors.muted, textAlign: 'center', lineHeight: 20 },
  score: { gap: 4 },
  scoreHead: { flexDirection: 'row', justifyContent: 'space-between' },
  scoreLabel: { fontWeight: '800', color: colors.text, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  scoreValue: { fontWeight: '900', color: colors.text },
  scoreTrack: { height: 10, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden' },
  scoreFill: { height: '100%', borderRadius: 5 },
  audio: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.selectedBg },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
    shadowOpacity: 0.06,
    elevation: 1,
  },
  actionIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { fontWeight: '900', color: colors.text, fontSize: 16 },
  actionSubtitle: { color: colors.muted, marginTop: 2 },
  badge: { color: colors.cream, fontWeight: '900', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
});
