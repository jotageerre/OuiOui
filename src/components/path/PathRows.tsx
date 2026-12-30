// Filas del mapa de aprendizaje: la altura de cada fila viene calculada en path-layout (rowHeight)
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { nodeKinds } from '@/constants/learning';
import { colors, radius, shadow } from '@/constants/theme';
import { ROW_HEIGHT } from '@/lib/path-layout';
import type { PathNode } from '@/lib/types';
import { useI18n } from '@/i18n';
import { useReduceMotion } from '@/lib/motion';

const NODE_SIZE = 74;


// --------------------------------------------------------------- sección
export const SectionHeader = memo(function SectionHeader({ number, title, description, height = ROW_HEIGHT.section }: {
  number: number;
  title: string;
  description: string | null;
  height?: number;
}) {
  const { t } = useI18n();
  return (
    <View style={[styles.section, { height }]} accessibilityRole="header">
      <Text style={styles.sectionKicker}>{t('misc.section', { n: String(number) })}</Text>
      <Text style={styles.sectionTitle} numberOfLines={2}>{title}</Text>
      {description && <Text style={styles.sectionDesc} numberOfLines={2}>{description}</Text>}
    </View>
  );
});

// ---------------------------------------------------------------- unidad
export const UnitBanner = memo(function UnitBanner({ number, title, description, done, total, color }: {
  number: number;
  title: string;
  description: string | null;
  done: number;
  total: number;
  color: string;
}) {
  const { t } = useI18n();
  const complete = done === total;
  return (
    <View style={{ height: ROW_HEIGHT.unit, justifyContent: 'center' }}>
      <View style={[styles.unit, { backgroundColor: color }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.unitKicker}>{t('misc.unit', { n: String(number) })}</Text>
          <Text style={styles.unitTitle} numberOfLines={2}>{title}</Text>
          {description && <Text style={styles.unitDesc} numberOfLines={1}>{description}</Text>}
        </View>
        <View style={styles.unitBadge} accessibilityLabel={t('path.unitProgress', { done: String(done), total: String(total) })}>
          {complete ? (
            <MaterialCommunityIcons name="crown" size={22} color={colors.gold} />
          ) : (
            <Text style={styles.unitCount}>{done}/{total}</Text>
          )}
        </View>
      </View>
    </View>
  );
});

// ---------------------------------------------------- unidad sin contenido
export const SoonCard = memo(function SoonCard({ number, title, description, height = ROW_HEIGHT.soon }: {
  number: number;
  title: string;
  description: string | null;
  height?: number;
}) {
  const { t } = useI18n();
  return (
    <View style={{ height, justifyContent: 'center' }}>
      <View style={styles.soon}>
        <MaterialCommunityIcons name="timer-sand" size={22} color={colors.lockedText} />
        <View style={{ flex: 1 }}>
          <Text style={styles.soonTitle} numberOfLines={2}>{t('misc.unitTitle', { n: String(number), title })}</Text>
          <Text style={styles.soonDesc} numberOfLines={1}>{description ?? t('misc.comingSoon')}</Text>
        </View>
        <Text style={styles.soonTag}>{t('path.soon')}</Text>
      </View>
    </View>
  );
});

// ------------------------------------------------------------------ nodo
export const NodeBubble = memo(function NodeBubble({ node, offset, isNext, onPress, height = ROW_HEIGHT.node }: {
  node: PathNode;
  offset: number;
  isNext: boolean;
  onPress: (node: PathNode) => void;
  height?: number;
}) {
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const amplitude = Math.min(width * 0.26, 120);
  const kind = nodeKinds[node.kind];
  const locked = node.status === 'locked';
  const done = node.status === 'completed' || node.status === 'perfect';
  const bg = locked ? colors.locked : kind.color;
  const isMilestone = node.kind === 'review' || node.kind === 'challenge' || node.kind === 'exam';

  // Pulso suave en el nodo recomendado
  const pulse = useState(() => new Animated.Value(0))[0];
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (!isNext) return;
    if (reduceMotion) { pulse.setValue(1); return; }   // «Reducir movimiento»: halo fijo
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isNext, pulse, reduceMotion]);

  return (
    <View style={[styles.nodeRow, { height }]}>
      <View style={{ transform: [{ translateX: offset * amplitude }], alignItems: 'center' }}>
        {isNext && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.halo,
              { borderColor: colors.accent, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.8] }) },
              { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] },
            ]}
          />
        )}
        <Pressable
          onPress={() => onPress(node)}
          accessibilityRole="button"
          accessibilityLabel={t('path.a11yNode', { kind: kind.label, title: node.title, status: t(`path.status.${node.status}`) })}
          style={({ pressed }) => [
            styles.node,
            isMilestone && styles.milestone,
            { backgroundColor: bg, borderBottomColor: locked ? '#AEB9CC' : 'rgba(0,0,0,0.25)' },
            done && styles.nodeDone,
            pressed && styles.nodePressed,
          ]}
        >
          <MaterialCommunityIcons name={locked ? 'lock' : kind.icon} size={30} color={locked ? colors.lockedText : colors.cream} />
          {done && (
            <View style={[styles.statusBadge, node.status === 'perfect' && styles.statusPerfect]}>
              <MaterialCommunityIcons
                name={node.status === 'perfect' ? 'crown' : 'check-bold'}
                size={14}
                color={node.status === 'perfect' ? colors.primaryDark : colors.cream}
              />
            </View>
          )}
        </Pressable>
        <Text style={[styles.nodeTitle, locked && styles.nodeTitleLocked]} numberOfLines={2}>
          {node.title}
        </Text>
        {isNext && (
          <View style={styles.startTag}>
            <Text style={styles.startText}>{node.status === 'in_progress' ? t('misc.continueTag') : t('misc.startTag')}</Text>
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  section: { justifyContent: 'flex-end', paddingBottom: 8 },
  sectionKicker: { color: colors.accent, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1, fontSize: 12 },
  sectionTitle: { color: colors.text, fontWeight: '900', fontSize: 24 },
  sectionDesc: { color: colors.muted },

  unit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...shadow,
  },
  unitKicker: { color: colors.cream, opacity: 0.85, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8 },
  unitTitle: { color: colors.cream, fontWeight: '900', fontSize: 19 },
  unitDesc: { color: colors.cream, opacity: 0.85, fontSize: 13 },
  unitBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitCount: { color: colors.cream, fontWeight: '900' },

  soon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.locked,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  soonTitle: { color: colors.lockedText, fontWeight: '800' },
  soonDesc: { color: colors.lockedText, fontSize: 12 },
  soonTag: { color: colors.lockedText, fontWeight: '800', fontSize: 12 },

  nodeRow: { alignItems: 'center', justifyContent: 'center' },
  node: {
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 6,
  },
  // Repasos, desafíos y exámenes: cuadrado redondeado para distinguirlos como hitos
  milestone: { borderRadius: 24 },
  nodeDone: { borderWidth: 4, borderColor: colors.gold, borderBottomWidth: 6 },
  nodePressed: { transform: [{ translateY: 3 }], borderBottomWidth: 3 },
  halo: {
    position: 'absolute',
    top: -8,
    width: NODE_SIZE + 16,
    height: NODE_SIZE + 16,
    borderRadius: (NODE_SIZE + 16) / 2,
    borderWidth: 4,
  },
  statusBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPerfect: { backgroundColor: colors.gold },
  nodeTitle: { marginTop: 6, fontWeight: '800', color: colors.text, fontSize: 13, maxWidth: 150, textAlign: 'center' },
  nodeTitleLocked: { color: colors.lockedText },
  startTag: {
    position: 'absolute',
    top: -14,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  startText: { color: colors.cream, fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
});
