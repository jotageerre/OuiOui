// Evaluación de una respuesta oral (la misma tarjeta en el resultado de Parler y en el detalle de «Mis audios»):
// nota, tarea, gramática y léxico, puntos fuertes, errores con su corrección, versión mejorada y consejo.
// La IA solo recibe TEXTO: no hay nota de pronunciación ni de fluidez acústica.
import { StyleSheet, Text, View } from 'react-native';
import { AudioButton, Banner, ScoreBar, SectionTitle } from '@/components/kit';
import { SaveFavorite, SaveSentences } from '@/components/SaveFavorite';
import { Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import type { SpeakingEvaluation as Evaluation } from '@/lib/study-types';

/** Nota global = media de tarea, gramática y léxico (la misma que guarda «Mis audios»). */
export const overallScore = (e: Pick<Evaluation, 'task_completion' | 'grammar' | 'vocabulary'>) =>
  Math.round((e.task_completion + e.grammar + e.vocabulary) / 3);

export function SpeakingEvaluationView({ evaluation: ev, attemptId }: { evaluation: Evaluation; attemptId?: string | null }) {
  const { t } = useI18n();
  const ref = attemptId ? `speaking:${attemptId}` : null;
  const overall = overallScore(ev);
  return (
    <>
      <Banner tone={ev.task_achieved ? 'success' : 'warn'} title={ev.task_achieved ? t('speaking.taskDone') : t('speaking.taskAlmost')}
        message={ev.task_feedback_es} />
      <Card style={{ gap: 10 }}>
        <View accessible accessibilityLabel={`${t('speaking.review.overall')}: ${t('speaking.review.overallValue', { value: overall })}`}>
          <ScoreBar label={t('speaking.review.overall')} value={overall} />
        </View>
        <ScoreBar label={t('speaking.task')} value={ev.task_completion} />
        <ScoreBar label={t('speaking.grammar')} value={ev.grammar} />
        <ScoreBar label={t('speaking.vocabulary')} value={ev.vocabulary} />
      </Card>
      {ev.strengths.map((s) => <Text key={s} style={styles.bullet}>✓ {s}</Text>)}
      {ev.errors.length > 0 && <SectionTitle title={t('speaking.toImprove')} />}
      {ev.errors.map((e, i) => (
        <View key={i} style={styles.error}>
          <Text style={styles.wrong}>{e.original}</Text>
          <Text style={styles.right}>→ {e.correction}</Text>
          <Text style={styles.muted}>{e.explanation_es}</Text>
          <SaveFavorite kind="correction" text={e.correction} detail={e.original} source="speaking" refId={ref} label={t('personal.favorites.saveCorrection')} />
        </View>
      ))}
      <SectionTitle title={t('speaking.sayItLike')} action={<AudioButton text={ev.improved_version} size={20} />} />
      <Card><SaveSentences text={ev.improved_version} source="speaking" refId={ref} /></Card>
      <Text style={styles.bullet}>{t('common.tip', { text: ev.tip_es })}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted, lineHeight: 20 },
  bullet: { color: colors.text, lineHeight: 22 },
  error: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 2, borderWidth: 1, borderColor: colors.border },
  wrong: { color: colors.error, textDecorationLine: 'line-through', fontWeight: '700' },
  right: { color: colors.success, fontWeight: '900' },
});
