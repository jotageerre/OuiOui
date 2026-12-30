// Una escucha: se oye el guion (voz del dispositivo), se responde y, al comprobar, aparece la transcripción.
import { useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FeedbackLink } from '@/components/FeedbackLink';
import { QuestionView } from '@/components/alaune/QuestionView';
import { Button, Card } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { listeningById } from '@/content/listening';
import { useI18n } from '@/i18n';
import { loadReading, saveReading, score, type Answer } from '@/lib/alaune';
import { recordStudy } from '@/lib/daily-goal';
import { recordActivity } from '@/lib/practice-xp';
import { blockSfxFor, playSound } from '@/lib/sound';
import { frenchVoiceStatus, speakFrenchChecked } from '@/lib/tts';
import { VoiceMissingNotice } from '@/components/VoiceMissingNotice';

const nowMs = () => Date.now();

export default function ListeningActivityScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const { addXp } = useGame();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activity = id ? listeningById(id) : undefined;
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [checked, setChecked] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [best, setBest] = useState<number | null>(null);
  const [voiceMissing, setVoiceMissing] = useState(false);
  useEffect(() => { if (activity) loadReading(userId).then((p) => setBest(p[activity.id]?.best ?? null)); }, [activity, userId]);
  useEffect(() => () => void Speech.stop(), []);

  if (!activity) return <View style={styles.screen}><Text style={styles.muted}>{t('preBeta.listen.notFound')}</Text></View>;
  const result = score(activity.questions, answers);
  const complete = activity.questions.every((q) => answers[q.id] !== undefined);
  const play = async (slow: boolean) => {
    blockSfxFor(30000);
    setVoiceMissing((await speakFrenchChecked(activity.script_fr, { rate: slow ? 0.65 : 0.9 })) === 'missing');
  };

  async function check() {
    setChecked(true);
    setShowScript(true);
    playSound(result.percent >= 70 ? 'correct' : 'incorrect');
    recordStudy(userId, 0, 1).catch(() => {});
    const p = await saveReading(userId, activity!.id, result.percent, nowMs());
    setBest(p[activity!.id].best);
    const day = new Date(nowMs()).toISOString().slice(0, 10).replace(/-/g, '');
    const reward = await recordActivity(userId, 'reading', `${activity!.id}:${day}`, { score: result.percent });
    if (reward && reward.xp > 0) addXp(reward.xp);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title} accessibilityRole="header">{activity.title_fr}</Text>
      <Text style={styles.muted}>{activity.title_es} · {activity.level}</Text>
      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title={t('preBeta.listen.play')} icon="play" style={{ flex: 1 }} onPress={() => play(false)} testID="listen-play" />
          <Button title={t('preBeta.listen.playSlow')} icon="turtle" variant="secondary" style={{ flex: 1 }} onPress={() => play(true)} testID="listen-slow" />
        </View>
        <Button title={t('preBeta.listen.stop')} variant="ghost" onPress={() => Speech.stop()} />
        <Text style={styles.muted}>{t('preBeta.listen.ttsNote')}</Text>
      </Card>
      {voiceMissing && <VoiceMissingNotice onRetry={async () => { await frenchVoiceStatus(true); play(false); }} />}
      <Button title={showScript ? t('preBeta.listen.hideScript') : t('preBeta.listen.showScript')} variant="secondary" onPress={() => setShowScript((v) => !v)} testID="listen-toggle" />
      {showScript && (
        <Card style={{ gap: 6 }}>
          <Text style={styles.h}>{t('preBeta.listen.scriptTitle')}</Text>
          <Text style={styles.text} testID="listen-script">{activity.script_fr}</Text>
          {activity.vocab.map((v) => <Text key={v.fr} style={styles.body}><Text style={styles.strong}>{v.fr}</Text> — {v.es}</Text>)}
        </Card>
      )}
      <Text style={styles.h} accessibilityRole="header">{t('preBeta.alaune.questions')}</Text>
      {activity.questions.map((q, i) => (
        <QuestionView key={q.id} index={i + 1} q={q} answer={answers[q.id]} checked={checked}
          onAnswer={(a) => !checked && setAnswers((cur) => ({ ...cur, [q.id]: a }))} />
      ))}
      <FeedbackLink screen="listening/[id]" item={activity.id} level={activity.level} category="audio" />
      {!checked ? (
        <Button title={t('preBeta.alaune.check')} icon="check" onPress={check} disabled={!complete} testID="listen-check" />
      ) : (
        <Card style={{ gap: 6, alignItems: 'center' }}>
          <Text style={styles.score} testID="listen-score">{t('preBeta.alaune.score', { correct: result.correct, total: result.total })}</Text>
          {best !== null && <Text style={styles.muted}>{t('preBeta.alaune.best', { n: best })}</Text>}
          <Button title={t('preBeta.alaune.again')} variant="secondary" onPress={() => { setAnswers({}); setChecked(false); setShowScript(false); }} />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 56 },
  title: { fontSize: 22, fontWeight: '900', color: colors.primaryDark },
  h: { fontWeight: '900', fontSize: 17, color: colors.text },
  text: { fontSize: 16, lineHeight: 25, color: colors.text },
  body: { color: colors.text, lineHeight: 21 },
  strong: { fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, lineHeight: 20 },
  score: { fontSize: 22, fontWeight: '900', color: colors.primaryDark },
});
