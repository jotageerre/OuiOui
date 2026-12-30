// Hoja inferior con el detalle de un nodo y el botón para empezarlo
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nodeKinds } from '@/constants/learning';
import { colors, radius } from '@/constants/theme';
import type { PathNode } from '@/lib/types';
import { Button, ProgressBar } from '../ui';
import { useI18n } from '@/i18n';

interface Props {
  node: PathNode | null;
  onClose: () => void;
  onStart: (node: PathNode) => void;
}

export function NodeSheet({ node, onClose, onStart }: Props) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  if (!node) return null;
  const kind = nodeKinds[node.kind];
  const locked = node.status === 'locked';
  const done = node.status === 'completed' || node.status === 'perfect';

  const action =
    node.kind === 'grammar' ? t(done ? 'path.sheet.reviewRule' : 'path.sheet.seeRule')
    : node.kind === 'writing' ? t(done ? 'path.sheet.rewrite' : 'path.sheet.write')
    : node.kind === 'speaking' ? t(done ? 'path.sheet.speakAgain' : 'path.sheet.speak')
    : t(done ? 'path.sheet.practiceAgain' : node.status === 'in_progress' ? 'path.sheet.continue' : 'path.sheet.start');
  const meta =
    node.kind === 'writing' ? t('path.sheet.metaWriting')
    : node.kind === 'speaking' ? t('path.sheet.metaSpeaking')
    : t('path.sheet.metaSession');

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.close')} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={[styles.icon, { backgroundColor: locked ? colors.locked : kind.color }]}>
            <MaterialCommunityIcons name={locked ? 'lock' : kind.icon} size={28} color={locked ? colors.lockedText : colors.cream} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.kind}>{kind.label}</Text>
            <Text style={styles.title}>{node.title}</Text>
          </View>
        </View>

        {node.description && <Text style={styles.desc}>{node.description}</Text>}

        {locked ? (
          <Text style={styles.locked}>{t('path.sheet.locked')}</Text>
        ) : (
          <>
            {(done || node.mastery > 0) && (
              <View style={styles.mastery}>
                <Text style={styles.masteryText}>
                  {node.status === 'perfect' ? t('path.sheet.perfect') : done ? t('path.sheet.completed') : ''}{t('path.sheet.mastery', { value: String(node.mastery) })}
                </Text>
                <ProgressBar value={node.mastery / 100} color={colors.primary} />
              </View>
            )}
            <Text style={styles.meta}>{meta}</Text>
            <Button title={action} onPress={() => onStart(node)} variant="primary" icon="arrow-right" />
          </>
        )}
        <Button title={t('common.close')} variant="ghost" onPress={onClose} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(19,32,74,0.45)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingTop: 10,
    gap: 10,
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  kind: { color: colors.muted, fontWeight: '800', textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  title: { color: colors.text, fontWeight: '900', fontSize: 22 },
  desc: { color: colors.text },
  locked: { color: colors.muted, backgroundColor: colors.card, padding: 12, borderRadius: radius, overflow: 'hidden' },
  mastery: { gap: 6 },
  masteryText: { color: colors.text, fontWeight: '700' },
  meta: { color: colors.muted },
});
