// Una actividad de À la une: texto original, vocabulario, preguntas con explicación, resumen y pregunta de opinión.
import { type Href, router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { readingById } from '@/content/alaune';
import { useI18n } from '@/i18n';
import { loadReading, saveReading, score, type Answer } from '@/lib/alaune';
import { recordStudy } from '@/lib/daily-goal';
import { recordActivity } from '@/lib/practice-xp';
import { blockSfxFor, playSound } from '@/lib/sound';
import { openVoiceSettings, speakFrenchChecked } from '@/lib/tts';
import { useGame } from '@/context/GameContext';
import { FeedbackLink } from '@/components/FeedbackLink';
import { QuestionView } from '@/components/alaune/QuestionView';

const nowMs = () => Date.now();

export default function AlaUneActivity() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const { addXp } = useGame();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activity = id ? readingById(id) : undefined;
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [checked, setChecked] = useState(false);
  const [best, setBest] = useState<number | null>(null);
  useEffect(() => { if (activity) loadReading(userId).then((p) => setBest(p[activity.id]?.best ?? null)); }, [activity, userId]);
  useEffect(() => () => void Speech.stop(), []);

  if (!activity) return <View style={styles.screen}><Text style={styles.muted}>{t('preBeta.alaune.notFound')}</Text></View>;
  const result = score(activity.questions, answers);
  const complete = activity.questions.every((q) => answers[q.id] !== undefined);

  async function check() {
    setChecked(true);
    playSound(result.percent >= 70 ? 'correct' : 'incorrect');
    recordStudy(userId, 0, 1).catch(() => {});
    const p = await saveReading(userId, activity!.id, result.percent, nowMs());
    setBest(p[activity!.id].best);
    // Una vez por actividad y día (referencia idempotente): repetir la misma lectura no da más XP
    const day = new Date(nowMs()).toISOString().slice(0, 10).replace(/-/g, '');
    const reward = await recordActivity(userId, 'reading', `${activity!.id}:${day}`, { score: result.percent });
    if (reward && reward.xp > 0) addXp(reward.xp);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title} accessibilityRole="header">{activity.title_fr}</Text>
      <Text style={styles.muted}>{activity.title_es} · {activity.level}</Text>
      <Text style={styles.note}>{t('preBeta.alaune.original')}</Text>
      <Card style={{ gap: 8 }}>
        <Text style={styles.text}>{activity.text_fr}</Text>
        <Button title={t('preBeta.cartes.listen')} variant="ghost" icon="volume-high"
          onPress={async () => {
            blockSfxFor(6000);
            if ((await speakFrenchChecked(activity.text_fr, { rate: 0.85 })) === 'missing')
              Alert.alert(t('preBeta.listen.noVoiceTitle'), t('preBeta.listen.noVoiceBody'), [{ text: t('preBeta.listen.noVoiceSettings'), onPress: openVoiceSettings }, { text: t('common.cancel'), style: 'cancel' }]);
          }} />
      </Card>
      <Card style={{ gap: 4 }}>
        <Text style={styles.h}>{t('preBeta.alaune.vocab')}</Text>
        {activity.vocab.map((v) => <Text key={v.fr} style={styles.body}><Text style={styles.strong}>{v.fr}</Text> — {v.es}</Text>)}
      </Card>

      <Text style={styles.h} accessibilityRole="header">{t('preBeta.alaune.questions')}</Text>
      {activity.questions.map((q, i) => (
        <QuestionView key={q.id} index={i + 1} q={q} answer={answers[q.id]} checked={checked}
          onAnswer={(a) => !checked && setAnswers((cur) => ({ ...cur, [q.id]: a }))} />
      ))}

      {!checked ? (
        <Button title={t('preBeta.alaune.check')} icon="check" onPress={check} disabled={!complete} testID="alaune-check" />
      ) : (
        <Card style={{ gap: 6, alignItems: 'center' }}>
          <Text style={styles.score} testID="alaune-score">{t('preBeta.alaune.score', { correct: result.correct, total: result.total })}</Text>
          {best !== null && <Text style={styles.muted}>{t('preBeta.alaune.best', { n: best })}</Text>}
          <Button title={t('preBeta.alaune.again')} variant="secondary" onPress={() => { setAnswers({}); setChecked(false); }} />
        </Card>
      )}

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>{t('preBeta.alaune.summary')}</Text>
        <Text style={styles.strong}>{activity.summary_prompt_fr}</Text>
        <Text style={styles.muted}>{t('preBeta.alaune.summaryHint')}</Text>
      </Card>
      <FeedbackLink screen="alaune/[id]" item={activity.id} level={activity.level} />
      <Button title={t('preBeta.alaune.opinion')} icon="comment-text-outline"
        onPress={() => router.push({ pathname: '/expression/[id]', params: { id: activity.opinion_id } } as unknown as Href)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 56 },
  title: { fontSize: 22, fontWeight: '900', color: colors.primaryDark },
  h: { fontWeight: '900', fontSize: 17, color: colors.text },
  text: { fontSize: 17, lineHeight: 27, color: colors.text },
  body: { color: colors.text, lineHeight: 21 },
  strong: { fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, lineHeight: 20 },
  note: { color: colors.muted, backgroundColor: colors.selected, padding: 10, borderRadius: 12, lineHeight: 19, fontSize: 13 },
  score: { fontSize: 22, fontWeight: '900', color: colors.primaryDark },
});
