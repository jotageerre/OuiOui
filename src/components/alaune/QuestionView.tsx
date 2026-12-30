// Pregunta de comprensión (opción múltiple o verdadero/falso) con corrección y explicación; la usan lecturas y escuchas.
import { StyleSheet, Text, View } from 'react-native';
import type { ReadingQuestion } from '@/content/alaune';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { isCorrect, type Answer } from '@/lib/alaune';

export function QuestionView({ index, q, answer, checked, onAnswer }: { index: number; q: ReadingQuestion; answer: Answer; checked: boolean; onAnswer: (a: Answer) => void }) {
  const { t } = useI18n();
  const ok = checked && isCorrect(q, answer);
  const prompt = q.kind === 'tf' ? q.statement_fr : q.q_fr;
  const promptEs = q.kind === 'tf' ? q.statement_es : q.q_es;
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.strong}>{index}. {prompt}</Text>
      <Text style={styles.muted}>{promptEs}</Text>
      {q.kind === 'tf' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([true, false] as const).map((v) => (
            <Button key={String(v)} title={v ? t('preBeta.alaune.true') : t('preBeta.alaune.false')} variant={answer === v ? 'primary' : 'secondary'} style={{ flex: 1 }}
              onPress={() => onAnswer(v)} testID={`q-${q.id}-${v ? 't' : 'f'}`} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          {q.options.map((o, i) => <Button key={o} title={o} variant={answer === i ? 'primary' : 'secondary'} onPress={() => onAnswer(i)} testID={`q-${q.id}-${i}`} />)}
        </View>
      )}
      {checked && (
        <View style={[styles.feedback, { borderColor: ok ? colors.success : colors.error }]} accessibilityLiveRegion="polite">
          <Text style={{ fontWeight: '900', color: ok ? colors.success : colors.error }}>{ok ? t('preBeta.alaune.right') : t('preBeta.alaune.wrong')}</Text>
          <Text style={styles.body}>{q.explain}</Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  strong: { fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, lineHeight: 20 },
  body: { color: colors.text, lineHeight: 21 },
  feedback: { borderWidth: 2, borderRadius: radius, padding: 10, gap: 2, backgroundColor: colors.card },
});
