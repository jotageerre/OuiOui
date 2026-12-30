// Insignias: medalla individual, cuadrícula de todas y modal de "nueva insignia"
import { useEffect, useState } from 'react';
import { Animated, Modal, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import type { Achievement } from '@/lib/types';
import { Button } from './ui';
import { useI18n } from '@/i18n';

// Medalla circular con emoji; gris y con candado si está bloqueada
export function Badge({ achievement, unlocked, size = 64 }: { achievement: Achievement; unlocked: boolean; size?: number }) {
  return (
    <View
      style={[
        styles.medal,
        { width: size, height: size, borderRadius: size / 2 },
        unlocked ? styles.medalOn : styles.medalOff,
      ]}
    >
      <Text style={{ fontSize: size * 0.5, opacity: unlocked ? 1 : 0.35 }}>{unlocked ? achievement.icon : '🔒'}</Text>
    </View>
  );
}

// Todas las insignias del catálogo, conseguidas o no
export function BadgeGrid() {
  const { achievements, unlocked } = useGame();
  return (
    <View style={styles.grid}>
      {achievements.map((a) => {
        const isUnlocked = unlocked.includes(a.id);
        return (
          <View key={a.id} style={styles.item}>
            <Badge achievement={a} unlocked={isUnlocked} />
            <Text style={[styles.name, !isUnlocked && styles.locked]}>{a.title}</Text>
            <Text style={styles.desc}>{a.description}</Text>
          </View>
        );
      })}
    </View>
  );
}

// Modal que celebra cada insignia nueva (las muestra de una en una)
export function BadgeModal() {
  const { t } = useI18n();
  const { badgeQueue, dismissBadge } = useGame();
  const badge = badgeQueue[0];
  const scale = useState(() => new Animated.Value(0))[0];

  // Animación de "rebote" al aparecer
  useEffect(() => {
    if (!badge) return;
    scale.setValue(0);
    Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  }, [badge, scale]);

  return (
    <Modal visible={!!badge} transparent animationType="fade" onRequestClose={dismissBadge}>
      <View style={styles.overlay}>
        {badge && (
          <Animated.View style={[styles.modal, { transform: [{ scale }] }]}>
            <Text style={styles.modalLabel}>{t('path.badge.newBadge')}</Text>
            <Badge achievement={badge} unlocked size={110} />
            <Text style={styles.modalTitle}>{badge.title}</Text>
            <Text style={styles.modalDesc}>{badge.description}</Text>
            <Button title={t('path.badge.ok')} variant="primary" onPress={dismissBadge} />
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  medal: { alignItems: 'center', justifyContent: 'center', borderWidth: 4 },
  medalOn: { backgroundColor: '#FFF4CC', borderColor: colors.gold },
  medalOff: { backgroundColor: '#EEF1F6', borderColor: colors.border },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  item: { width: '30%', flexGrow: 1, alignItems: 'center' },
  name: { fontWeight: '700', color: colors.text, marginTop: 6, textAlign: 'center' },
  locked: { color: colors.muted },
  desc: { fontSize: 11, color: colors.muted, textAlign: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(19,32,74,0.6)', alignItems: 'center', justifyContent: 'center' },
  modal: {
    width: '80%',
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  modalLabel: { color: colors.accent, fontWeight: '800', fontSize: 16, marginBottom: 8 },
  modalTitle: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 8 },
  modalDesc: { color: colors.muted, textAlign: 'center' },
});
