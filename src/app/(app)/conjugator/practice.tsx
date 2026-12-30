// PRACTICAR ESTE VERBO: ejercicios generados por el conjugador (nunca por IA) con explicación en cada respuesta.
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AccentBar } from '@/components/cartes/parts';
import { Button, Card, ProgressBar } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { lessonForConcept } from '@/content/tenses';
import { useI18n } from '@/i18n';
import { validateAnswer } from '@/lib/cartes/validate';
import { findVerb } from '@/lib/conjugation/engine';
import { practiceSet, type PracticeExercise } from '@/lib/conjugation/practice';
import { recordStudy } from '@/lib/daily-goal';
import { recordActivity } from '@/lib/practice-xp';
import { useGame } from '@/context/GameContext';
import { playSound } from '@/lib/sound';
import { useAuth } from '@/context/AuthContext';

export default function VerbPracticeScreen() {
  const { t } = useI18n();
  const { addXp } = useGame();
  const { verb: verbParam } = useLocalSearchParams<{ verb?: string }>();
  const verb = verbParam ? findVerb(verbParam) : null;
  const [round, setRound] = useState(1);
  const exercises = useMemo<PracticeExercise[]>(() => (verb ? practiceSet(verb, round * 7919 + verb.inf.length, 8) : []), [verb, round]);
  const [idx, setIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<null | { ok: boolean }>(null);
  const [score, setScore] = useState(0);

  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const finished = !!verb && exercises.length > 0 && idx >= exercises.length;
  useEffect(() => {
    if (!finished || !verb) return;
    // Una ronda terminada = una actividad del día; el servidor decide el XP (referencia idempotente por verbo, día y ronda)
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    recordStudy(userId, 0, 1).catch(() => {});
    recordActivity(userId, 'verb_practice', `${verb.inf}:${day}:${round}`, { passed: score }).then((r) => { if (r && r.xp > 0) addXp(r.xp); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  if (!verb) return <View style={styles.screen}><Text style={styles.muted}>{t('preBeta.conj.notFound', { q: verbParam ?? '' })}</Text></View>;
  const done = idx >= exercises.length;
  const ex = exercises[idx];

  function check() {
    if (!ex || result) return;
    // Ortografía estricta (un acento cambia el tiempo: mange ≠ mangé); se normalizan mayúsculas, puntuación y apóstrofos
    const ok = ex.kind === 'type'
      ? ex.answers.some((a) => validateAnswer(typed, { fr: a }, { source: 'text' }).verdict === 'correct')
      : picked === ex.correct;
    setResult({ ok });
    if (ok) setScore((s) => s + 1);
    playSound(ok ? 'correct' : 'incorrect');
  }

  function next() {
    setIdx((i) => i + 1); setTyped(''); setPicked(null); setResult(null);
  }

  if (done) {
    return (
      <View style={styles.screen}>
        <Card style={{ gap: 10, alignItems: 'center' }}>
          <Text style={styles.title}>{t('preBeta.verbPractice.done')}</Text>
          <Text style={styles.big}>{t('preBeta.verbPractice.score', { n: score, total: exercises.length })}</Text>
        </Card>
        <Button title={t('preBeta.verbPractice.again')} onPress={() => { setRound((r) => r + 1); setIdx(0); setScore(0); setTyped(''); setPicked(null); setResult(null); }} />
        <Button title={t('preBeta.conj.toCards')} variant="secondary" onPress={() => router.push({ pathname: '/cartes', params: { verb: verb.inf } } as unknown as Href)} />
        <Button title={t('preBeta.verbPractice.toLesson')} variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  const lesson = lessonForConcept(ex.concept);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title} accessibilityRole="header">{t('preBeta.verbPractice.title', { verb: verb.inf })}</Text>
      <ProgressBar value={idx / exercises.length} color={colors.success} />
      <Card style={{ gap: 10 }}>
        <Text style={styles.prompt}>{ex.prompt}</Text>
        {ex.kind === 'type' ? (
          <>
            <TextInput value={typed} onChangeText={setTyped} editable={!result} autoCapitalize="none" autoCorrect={false} spellCheck={false}
              placeholder={t('preBeta.verbPractice.typeHere')} placeholderTextColor={colors.muted} style={styles.input} onSubmitEditing={check}
              accessibilityLabel={t('preBeta.verbPractice.typeHere')} testID="vp-input" />
            {!result && <AccentBar onPick={(ch) => setTyped((v) => v + ch)} />}
          </>
        ) : (
          <View style={{ gap: 8 }}>
            {ex.options.map((o, i) => (
              <Button key={`${o}-${i}`} title={o} variant={picked === i ? 'primary' : 'secondary'} onPress={() => !result && setPicked(i)} />
            ))}
          </View>
        )}
      </Card>
      {result && (
        <View style={[styles.feedback, { borderColor: result.ok ? colors.success : colors.error }]} accessibilityLiveRegion="polite">
          <Text style={[styles.fbTitle, { color: result.ok ? colors.success : colors.error }]}>{result.ok ? t('preBeta.verbPractice.correct') : t('preBeta.verbPractice.incorrect')}</Text>
          {!result.ok && ex.kind === 'type' && <Text style={styles.line}>{t('preBeta.verbPractice.answerWas', { answer: ex.answers[0] })}</Text>}
          {!result.ok && ex.kind === 'choice' && <Text style={styles.line}>{t('preBeta.verbPractice.answerWas', { answer: ex.options[ex.correct] })}</Text>}
          <Text style={styles.line}>{ex.explain}</Text>
          {!result.ok && lesson && (
            <Button title={t('preBeta.cartes.seeLesson')} variant="ghost" onPress={() => router.push({ pathname: '/tenses/[id]', params: { id: lesson.id } } as unknown as Href)} />
          )}
        </View>
      )}
      {result ? <Button title={t('preBeta.verbPractice.next')} onPress={next} testID="vp-next" /> : (
        <Button title={t('preBeta.verbPractice.check')} onPress={check} disabled={ex.kind === 'type' ? !typed.trim() : picked === null} testID="vp-check" />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 16, gap: 12 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  title: { fontSize: 20, fontWeight: '900', color: colors.primaryDark },
  big: { fontSize: 24, fontWeight: '900', color: colors.success },
  prompt: { fontSize: 20, fontWeight: '800', color: colors.text, lineHeight: 28 },
  muted: { color: colors.muted },
  line: { color: colors.text, lineHeight: 21 },
  input: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.border, padding: 12, fontSize: 18, color: colors.text, minHeight: 52 },
  feedback: { borderWidth: 2, borderRadius: radius, padding: 12, gap: 6, backgroundColor: colors.card },
  fbTitle: { fontWeight: '900', fontSize: 16 },
});
