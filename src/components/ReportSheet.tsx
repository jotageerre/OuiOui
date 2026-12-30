// «⋯ → Reportar problema»: hoja inferior con motivos. El servidor guarda el reporte
// (límite diario) y oculta el contenido generado por IA reportado.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, space, type } from '@/constants/theme';
import { reportContent, type ReportReason, type ReportTarget } from '@/lib/report';
import { Chip } from './kit';
import { Button } from './ui';
import { useI18n } from '@/i18n';
import { userMessage } from '@/lib/errors';

const REASONS: ReportReason[] = ['wrong_answer', 'translation', 'audio', 'unclear', 'ai_error', 'offensive', 'other'];

export function ReportSheet({ visible, target, onClose }: {
  visible: boolean;
  target: { type: ReportTarget; id: string | number } | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ok' | string | null>(null);

  function close() {
    setReason(null);
    setComment('');
    setResult(null);
    onClose();
  }

  async function send() {
    if (!target || !reason || busy) return;
    setBusy(true);
    try {
      await reportContent(target.type, String(target.id), reason, comment);
      setResult('ok');
    } catch (e) {
      setResult(userMessage(e, 'sendReport'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('common.close')} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
        <Text style={styles.title} accessibilityRole="header">{t('session.report.title')}</Text>
        {result === 'ok' ? (
          <>
            <Text style={styles.body}>{t('session.report.thanks')}</Text>
            <Button title={t('common.close')} onPress={close} />
          </>
        ) : (
          <>
            <View style={styles.reasons}>
              {REASONS.map((r) => (
                <Chip key={r} label={t(`session.report.reasons.${r}`)} selected={reason === r} onPress={() => setReason(r)} />
              ))}
            </View>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder={t('session.report.comment')}
              placeholderTextColor={colors.muted}
              maxLength={300}
              multiline
              style={styles.input}
              accessibilityLabel={t('session.report.comment')}
            />
            {result && <Text style={styles.error}>{result}</Text>}
            <Button title={t('session.report.send')} onPress={send} loading={busy} disabled={!reason} />
            <Button title={t('common.cancel')} variant="ghost" onPress={close} />
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: radii.large, borderTopRightRadius: radii.large, padding: space.lg, gap: space.sm },
  title: type.title,
  body: type.body,
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    minHeight: 72, maxHeight: 140, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.medium,
    padding: space.md, fontSize: 16, color: colors.text, textAlignVertical: 'top',
  },
  error: { color: colors.error, fontWeight: '600' },
});
