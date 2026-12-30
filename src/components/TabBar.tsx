// Barra de navegación inferior de OuiOui: 5 destinos, el activo resaltado con
// una píldora azul y la insignia roja de repasos pendientes en "Repasar".
import { MaterialCommunityIcons } from '@expo/vector-icons';
// Expo Router incluye React Navigation; el tipo no se reexporta públicamente (import solo de tipos)
import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '@/constants/learning';
import { colors, shadow } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { t } from '@/i18n/core';

const TABS: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  index: { get label() { return t('nav.tabs.index'); }, icon: 'map-marker-path', iconActive: 'map-marker-path' },
  vocabulary: { get label() { return t('nav.tabs.vocabulary'); }, icon: 'cards-outline', iconActive: 'cards' },
  review: { get label() { return t('nav.tabs.review'); }, icon: 'brain', iconActive: 'brain' },
  practice: { get label() { return t('nav.tabs.practice'); }, icon: 'pencil-box-multiple-outline', iconActive: 'pencil-box-multiple' },
  profile: { get label() { return t('nav.tabs.profile'); }, icon: 'account-circle-outline', iconActive: 'account-circle' },
};

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { reviewCounts } = useGame();
  const due = (reviewCounts?.review ?? 0) + (reviewCounts?.learning ?? 0);

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <TabItem
            key={route.key}
            label={tab.label}
            icon={focused ? tab.iconActive : tab.icon}
            focused={focused}
            badge={route.name === 'review' && due > 0 ? (due > 99 ? '99+' : String(due)) : undefined}
            onPress={onPress}
          />
        );
      })}
    </View>
  );
}

function TabItem({ label, icon, focused, badge, onPress }: {
  label: string;
  icon: IconName;
  focused: boolean;
  badge?: string;
  onPress: () => void;
}) {
  const scale = useState(() => new Animated.Value(focused ? 1 : 0))[0];
  useEffect(() => {
    Animated.spring(scale, { toValue: focused ? 1 : 0, friction: 7, useNativeDriver: true }).start();
  }, [focused, scale]);

  return (
    <Pressable
      onPress={onPress}
      style={styles.item}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={badge ? t('nav.tabBadge', { label, count: String(badge) }) : label}
    >
      <View style={styles.iconWrap}>
        <Animated.View style={[styles.pillBg, { opacity: scale, transform: [{ scaleX: scale.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]} />
        <MaterialCommunityIcons name={icon} size={24} color={focused ? colors.cream : colors.muted} />
        {badge && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.label, focused && styles.labelActive]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
    paddingHorizontal: 6,
    ...shadow,
    shadowOffset: { width: 0, height: -2 },
    elevation: 12,
  },
  item: { flex: 1, alignItems: 'center', gap: 3, minHeight: 52 },
  iconWrap: { width: 58, height: 32, alignItems: 'center', justifyContent: 'center' },
  pillBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 16, backgroundColor: colors.primary },
  label: { fontSize: 11, fontWeight: '700', color: colors.muted },
  labelActive: { color: colors.primary, fontWeight: '900' },
  badge: {
    position: 'absolute',
    top: -4,
    right: 4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.card,
  },
  badgeText: { color: colors.cream, fontSize: 11, fontWeight: '900' },
});
