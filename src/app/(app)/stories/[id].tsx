// Lector de historias: texto en francés (con audio y traducción opcional), preguntas de comprensión
// corregidas en el servidor y decisiones que cambian el desarrollo. El servidor valida cada paso.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { SpeakButton } from '@/components/SpeakButton';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { getStory, storyAnswer, storyChoose, type StoryState } from '@/lib/experiences';
import { playSound } from '@/lib/sound';
import { useI18n } from '@/i18n';
import { loadErrorMessage, userMessage } from '@/lib/errors';

export default function StoryScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { refreshGame } = useGame();
  const { id } = useLocalSearchParams<{ id: string }>();
  const storyId = Number(id);
  const [st, setSt] = useState<StoryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showTr, setShowTr] = useState(false);
  const [answer, setAnswer] = useState<{ picked: number; correct: boolean; answer: number; explanation: string } | null>(null);

  const load = useCallback(async (restart = false) => {
    try {
      setSt(await getStory(storyId, restart));
      setAnswer(null);
      setError(null);
    } catch (e) {
      setError(loadErrorMessage(e));
    }
  }, [storyId]);
  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  async function choose(i: number) {
    if (busy) return;
    setBusy(true);
    try {
      const next = await storyChoose(storyId, i);
      setSt(next);
      setAnswer(null);
      setShowTr(false);
      if (next.node.end) {
        playSound('lesson_complete');
        refreshGame();
      }
    } catch (e) {
      setError(userMessage(e, 'continueStory'));
    } finally {
      setBusy(false);
    }
  }

  async function answerQuestion(i: number) {
    if (busy || answer) return;
    setBusy(true);
    try {
      const r = await storyAnswer(storyId, i);
      setAnswer({ picked: i, ...r });
      setSt((s) => (s ? { ...s, answered: true } : s));
      playSound(r.correct ? 'correct' : 'incorrect');
    } catch (e) {
      setError(userMessage(e, 'checkAnswer'));
    } finally {
      setBusy(false);
    }
  }

  if (!st) return error ? <View style={styles.content}><Banner tone="error" message={error} /><Button title={t('common.retry')} onPress={() => load()} icon="refresh" /></View>
    : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  const n = st.node;
  const needsAnswer = !!n.question && !st.answered;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: st.title_fr }} />
      {error && <Banner tone="error" message={error} />}
      <View style={styles.card}>
        <Text style={styles.text}>{n.text_fr}</Text>
        <View style={styles.row}>
          <SpeakButton text={n.text_fr} size={22} />
          {n.translation && (
            <Pressable onPress={() => setShowTr((v) => !v)} accessibilityRole="button" style={styles.link}>
              <Text style={styles.linkText}>{showTr ? t('explore.stories.hideTranslation') : t('explore.stories.showTranslation')}</Text>
            </Pressable>
          )}
        </View>
        {showTr && n.translation && <Text style={styles.translation}>{n.translation}</Text>}
      </View>

      {/* Pregunta de comprensión */}
      {n.question && (
        <View style={styles.card}>
          <Text style={styles.question}>{n.question.prompt}</Text>
          {n.question.options.map((o, i) => {
            const isRight = answer && i === answer.answer;
            const isWrong = answer && i === answer.picked && !answer.correct;
            return (
              <Pressable key={o} onPress={() => answerQuestion(i)} disabled={!!answer || st.answered}
                style={[styles.option, isRight && { borderColor: colors.success }, isWrong && { borderColor: colors.error }]}
                accessibilityRole="button" accessibilityState={{ selected: answer?.picked === i }}>
                <Text style={styles.optionText}>{o}</Text>
              </Pressable>
            );
          })}
          {answer && (
            <Text style={[styles.feedback, { color: answer.correct ? colors.success : colors.error }]}>
              {answer.correct ? t('explore.stories.correct') : t('explore.stories.wrong')} {answer.explanation}
            </Text>
          )}
        </View>
      )}

      {/* Decisiones o final */}
      {n.end ? (
        <View style={[styles.card, { borderColor: colors.success }]}>
          <Text style={styles.end}>{t('explore.stories.theEnd')}</Text>
          {n.ending && <Text style={styles.text}>{n.ending}</Text>}
          {!!st.xp && st.xp > 0 && <Text style={styles.xp}>{t('explore.stories.xpEarned', { xp: String(st.xp) })}</Text>}
          <Button title={t('explore.stories.restart')} variant="secondary" icon="restart" onPress={() => load(true)} />
          <Button title={t('common.back')} onPress={() => router.back()} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Text style={styles.question}>{needsAnswer ? t('explore.stories.answerFirst') : t('explore.stories.whatDoYouDo')}</Text>
          {n.choices?.map((c, i) => (
            <Pressable key={c.fr} onPress={() => choose(i)} disabled={busy || needsAnswer}
              style={({ pressed }) => [styles.choice, (needsAnswer || busy) && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}
              accessibilityRole="button" accessibilityLabel={`${c.fr}. ${c.label}`}>
              <Text style={styles.choiceFr}>{c.fr}</Text>
              <Text style={styles.choiceLabel}>{c.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border },
  text: { color: colors.text, fontSize: 17, lineHeight: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: 40, justifyContent: 'center' },
  linkText: { color: colors.primary, fontWeight: '800' },
  translation: { color: colors.muted, fontStyle: 'italic', lineHeight: 21 },
  question: { fontWeight: '900', color: colors.text },
  option: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 12, padding: 12, minHeight: 48, justifyContent: 'center' },
  optionText: { color: colors.text, fontWeight: '600' },
  feedback: { fontWeight: '700', lineHeight: 20 },
  choice: { backgroundColor: colors.card, borderRadius: 14, padding: 14, borderWidth: 1.5, borderColor: colors.primary, gap: 2 },
  choiceFr: { fontWeight: '800', color: colors.text },
  choiceLabel: { color: colors.muted, fontSize: 13 },
  end: { fontSize: 22, fontWeight: '900', color: colors.success },
  xp: { fontWeight: '900', color: colors.gold },
});
