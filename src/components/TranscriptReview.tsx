// Revisión de la transcripción de Parler antes de evaluar: ver, editar, volver a grabar o enviar para corregir.
// Nada de esto llama a la IA; solo «Enviar para corregir» gasta un uso (lo hace el padre, tras la confirmación).
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { Banner } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { countWords } from '@/lib/words';

export const MAX_REVIEW_CHARS = 2000;

interface Props {
  /** texto actual (controlado por el padre, que lo conserva aunque falle el envío) */
  value: string;
  onChange: (text: string) => void;
  /** lo que reconoció el STT, para saber si se ha editado */
  original: string;
  onRerecord?: () => void;
  onSend: () => void;
  sending?: boolean;
  /** error de la última evaluación: el texto sigue aquí */
  error?: string | null;
  /** oferta de autoevaluación cuando no hay IA disponible */
  onSelfAssess?: () => void;
}

export function TranscriptReview({ value, onChange, original, onRerecord, onSend, sending, error, onSelfAssess }: Props) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [empty, setEmpty] = useState(false);
  const edited = value.trim() !== original.trim();

  function send() {
    if (!value.trim()) return setEmpty(true);
    setEmpty(false);
    setEditing(false);
    onSend();
  }

  return (
    <View style={styles.wrap} testID="transcript-review">
      <Text style={styles.title} accessibilityRole="header">{t('speaking.review.title')}</Text>
      <Text style={styles.hint}>{t('speaking.review.hint')}</Text>
      <Card style={{ gap: 8 }}>
        {editing ? (
          <TextInput
            value={value} onChangeText={(v) => { onChange(v.slice(0, MAX_REVIEW_CHARS)); setEmpty(false); }}
            multiline autoFocus autoCapitalize="sentences" autoCorrect={false} spellCheck={false} editable={!sending}
            style={styles.input} textAlignVertical="top" maxLength={MAX_REVIEW_CHARS} placeholderTextColor={colors.muted}
            accessibilityLabel={t('speaking.review.textLabel')} testID="transcript-input"
          />
        ) : (
          <Text style={styles.text} selectable testID="transcript-text">{value || '—'}</Text>
        )}
        <Text style={styles.meta}>
          {t('common.words', { count: countWords(value) })}{edited ? ` · ${t('speaking.review.youEdited')}` : ''}
        </Text>
      </Card>
      {empty && <Banner tone="warn" message={t('speaking.review.emptyText')} />}
      {error && <Banner tone="warn" message={error} />}
      {error && <Text style={styles.meta}>{t('speaking.review.kept')}</Text>}
      <Text style={styles.meta}>{t('speaking.review.textOnly')}</Text>
      <AiCreditsIndicator />
      <Button title={sending ? t('speaking.review.sending') : t('speaking.review.send')} onPress={send} variant="primary" icon="send"
        loading={sending} disabled={sending} testID="transcript-send" />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title={editing ? t('speaking.review.doneEditing') : t('speaking.review.edit')} onPress={() => setEditing((e) => !e)}
            variant="secondary" icon={editing ? 'check' : 'pencil-outline'} disabled={sending} testID="transcript-edit" />
        </View>
        {onRerecord && (
          <View style={styles.flex}>
            <Button title={t('speaking.review.rerecord')} onPress={onRerecord} variant="secondary" icon="microphone" disabled={sending} testID="transcript-rerecord" />
          </View>
        )}
      </View>
      {onSelfAssess && <Button title={t('speaking.review.selfAssess')} onPress={onSelfAssess} variant="ghost" />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  title: { fontSize: 18, fontWeight: '900', color: colors.text },
  hint: { color: colors.muted, lineHeight: 20 },
  text: { fontSize: 17, color: colors.primaryDark, fontWeight: '700', lineHeight: 25 },
  input: {
    minHeight: 140, maxHeight: 320, fontSize: 17, lineHeight: 25, color: colors.text, backgroundColor: colors.bg, borderRadius: radius,
    padding: 12, borderWidth: 1, borderColor: colors.primary,
  },
  meta: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
