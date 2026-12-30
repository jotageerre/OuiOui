// COMPOSITOR de expresión libre: texto + dictado continuo + contador + ayudas + borrador + evaluación con IA.
// Se usa en «Décris l'image» y en las preguntas de opinión de À la une (mismo evaluador).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MicIndicator } from '@/components/cartes/parts';
import { FeedbackLink } from '@/components/FeedbackLink';
import { Button, Card, ProgressBar } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { lessonForConcept } from '@/content/tenses';
import { EXPRESSION_HELP } from '@/content/expression-help';
import type { ExpressionActivity } from '@/content/expression';
import { IMAGE_ASSETS } from '@/content/expression-images';
import { useGame } from '@/context/GameContext';
import { useI18n } from '@/i18n';
import { aiErrorMessage } from '@/lib/ai';
import { recordStudy } from '@/lib/daily-goal';
import { CONTINUOUS_STT_AVAILABLE, useContinuousSpeech } from '@/lib/cartes/speech';
import { InvalidEvaluation, evaluateExpression } from '@/lib/expression/api';
import { appendDictation, canSubmit, CRITERIA_MAX, progressOf, type ExpressionResult } from '@/lib/expression/core';
import { addAttempt, clearDraft, loadDraft, newAttemptId, saveDraft } from '@/lib/expression/store';
import { playSound } from '@/lib/sound';

const nowMs = () => Date.now();
const NOTICE_KEY = 'ouioui:cartes:voice-notice:v1';
type Modality = 'text' | 'dictation' | 'mixed';

export function Composer({ activity, userId }: { activity: ExpressionActivity; userId: string }) {
  const { t } = useI18n();
  const { addXp } = useGame();
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [dictating, setDictating] = useState(false);
  const [typedSome, setTypedSome] = useState(false);
  const [usedDictation, setUsedDictation] = useState(false);
  const [showHelps, setShowHelps] = useState(false);
  const [helpsUsed, setHelpsUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExpressionResult | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [micError, setMicError] = useState(false);
  const attemptId = useRef('');
  const submitted = useRef<string | null>(null);

  // Borrador: se recupera al abrir y se guarda mientras se escribe (con un pequeño retardo)
  useEffect(() => {
    loadDraft(activity.id, userId).then((d) => {
      if (d) { setText(d.text); setHelpsUsed(d.helpsUsed); setUsedDictation(d.usedDictation); setNote(t('preBeta.expr.draftRestored')); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity.id, userId]);
  useEffect(() => {
    const id = setTimeout(() => { saveDraft(activity.id, userId, { text, helpsUsed, usedDictation, savedAt: nowMs() }); }, 600);
    return () => clearTimeout(id);
  }, [text, helpsUsed, usedDictation, activity.id, userId]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);
  // Salir de la pantalla o ir a segundo plano apaga el dictado
  const micOn = dictating && appActive && !micError && !result;
  useEffect(() => () => setDictating(false), []);

  const onSpeech = useCallback((r: { hypotheses: { transcript: string }[]; isFinal: boolean }) => {
    const best = r.hypotheses[0]?.transcript ?? '';
    if (r.isFinal) { setText((cur) => appendDictation(cur, best)); setInterim(''); } else setInterim(best);
  }, []);
  useContinuousSpeech({ active: micOn, resetKey: 0, onResult: onSpeech, onError: (e) => { if (e === 'not-allowed' || e === 'service-not-allowed' || e === 'unavailable') { setMicError(true); setDictating(false); } } });

  async function toggleDictation() {
    if (dictating) { setDictating(false); setInterim(''); return; }
    let seen: string | null = null;
    try { seen = await AsyncStorage.getItem(NOTICE_KEY); } catch { /* se muestra el aviso */ }
    if (seen !== '1') {
      const ok = await new Promise<boolean>((resolve) => Alert.alert(t('preBeta.cartes.voiceNoticeTitle'), t('preBeta.cartes.voiceNotice'), [
        { text: t('preBeta.cartes.notNow'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('preBeta.cartes.voiceStart'), onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) }));
      if (!ok) return;
      AsyncStorage.setItem(NOTICE_KEY, '1').catch(() => {});
    }
    setMicError(false); setUsedDictation(true); setDictating(true);
  }

  const p = progressOf(text, activity);
  const modality: Modality = usedDictation && typedSome ? 'mixed' : usedDictation ? 'dictation' : 'text';
  const submittable = canSubmit(text, activity) && !busy;
  const missing = Math.max(0, activity.min_words - p.words);

  async function submit() {
    if (!submittable) return;
    setDictating(false); setInterim(''); setBusy(true); setError(null);
    // Si el texto cambió desde el último intento fallido, es otra petición (otro id)
    if (!attemptId.current || (submitted.current !== null && submitted.current !== text)) attemptId.current = newAttemptId();
    submitted.current = text;
    try {
      const res = await evaluateExpression({ activityId: activity.id, attemptId: attemptId.current, text, modality, helpsUsed });
      setResult(res.result);
      recordStudy(userId, 0, 1).catch(() => {});
      if (res.xp > 0) addXp(res.xp);
      playSound('correct');
      await addAttempt(userId, { id: attemptId.current, activityId: activity.id, at: nowMs(), modality, helpsUsed, words: p.words, text, result: res.result });
      await clearDraft(activity.id, userId);
    } catch (e) {
      setError(e instanceof InvalidEvaluation ? t('preBeta.expr.invalid') : `${t('preBeta.expr.failed')} ${aiErrorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function retry() { setResult(null); attemptId.current = newAttemptId(); submitted.current = null; }

  const asset = activity.image && IMAGE_ASSETS[activity.image.asset];
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title} accessibilityRole="header">{activity.title_fr}</Text>
      {asset ? <Image source={asset} style={styles.image} accessible accessibilityLabel={activity.image!.alt_es} resizeMode="cover" /> : null}
      <Text style={styles.instructions}>{activity.instructions_fr}</Text>
      <Text style={styles.muted}>{activity.instructions_es}</Text>
      {activity.topic_fr && <Text style={styles.topic}>{activity.topic_fr}</Text>}

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>{t('preBeta.expr.guide')}</Text>
        {activity.kind === 'image' && <Text style={styles.muted}>{t('preBeta.expr.qHint')}</Text>}
        {activity.questions.map((q, i) => (
          <View key={i} style={{ gap: 1 }}>
            <Text style={styles.q}>{q.fr}</Text>
            <Text style={styles.muted}>{t(`preBeta.expr.qType.${q.type}` as 'preBeta.expr.qType.visible')} · {q.es}</Text>
          </View>
        ))}
        <Text style={styles.label}>{t('preBeta.expr.vocab')}: <Text style={styles.body}>{activity.vocab.map((v) => `${v.fr} (${v.es})`).join(' · ')}</Text></Text>
        <Text style={styles.label}>{t('preBeta.expr.goals')}: <Text style={styles.body}>{activity.grammar_goals.join(' · ')}</Text></Text>
      </Card>

      <Button title={showHelps ? t('preBeta.expr.helpsHide') : t('preBeta.expr.helpsShow')} variant="secondary" icon="lightbulb-on-outline"
        onPress={() => { setShowHelps((v) => !v); setHelpsUsed(true); }} />
      {showHelps && (
        <Card style={{ gap: 8 }}>
          <Text style={styles.muted}>{t('preBeta.expr.helpsNote')}</Text>
          {EXPRESSION_HELP.map((g) => (
            <View key={g.id}>
              <Text style={styles.label}>{t(`preBeta.expr.helpGroups.${g.id}` as 'preBeta.expr.helpGroups.start')}</Text>
              <Text style={styles.body}>{g.fr.join('  ·  ')}</Text>
            </View>
          ))}
        </Card>
      )}

      {!result && (
        <>
          <TextInput value={text} onChangeText={(v) => { setText(v); setTypedSome(true); }} placeholder={t('preBeta.expr.placeholder')} placeholderTextColor={colors.muted}
            multiline textAlignVertical="top" style={styles.input} autoCapitalize="sentences" spellCheck={false} maxLength={2400}
            accessibilityLabel={t('preBeta.expr.placeholder')} testID="expr-input" editable={!busy} />
          {interim ? <Text style={styles.interim}>{t('preBeta.expr.heard', { text: interim })}</Text> : null}

          <View accessibilityLabel={`${t('preBeta.expr.words', { n: p.words })}. ${t('preBeta.expr.minimum', { n: activity.min_words })}. ${t('preBeta.expr.recommended', { n: activity.rec_words })}`}>
            <ProgressBar value={p.minRatio} color={p.reachedMin ? colors.success : colors.primary} />
            <View style={styles.counterRow}>
              <Text style={[styles.counter, p.reachedMin && { color: colors.success }]} testID="expr-count">{t('preBeta.expr.words', { n: p.words })}</Text>
              <Text style={styles.muted}>{t('preBeta.expr.minimum', { n: activity.min_words })} · {t('preBeta.expr.recommended', { n: activity.rec_words })}{p.reachedRec ? ' ✓' : ''} · {t('preBeta.expr.maximum', { n: activity.max_words })}</Text>
            </View>
            <Text style={styles.small}>{t('preBeta.expr.repeatNote')}</Text>
            {!p.reachedMin && text.length > 0 && <Text style={styles.small}>{t('preBeta.expr.needMore', { n: missing })}</Text>}
            {p.overMax && <Text style={[styles.small, { color: colors.error }]}>{t('preBeta.expr.tooLong', { n: activity.max_words })}</Text>}
          </View>

          {CONTINUOUS_STT_AVAILABLE ? (
            <View style={{ gap: 8 }}>
              <MicIndicator phase={micError ? 'error' : dictating ? 'listening' : 'paused'} on={micOn} />
              <Button title={dictating ? t('preBeta.expr.dictatePause') : usedDictation ? t('preBeta.expr.dictateResume') : t('preBeta.expr.dictate')}
                icon={dictating ? 'pause' : 'microphone'} variant="secondary" onPress={toggleDictation} testID="expr-dictate" />
              <Text style={styles.small}>{t('preBeta.expr.dictateHint')}</Text>
            </View>
          ) : <Text style={styles.small}>{t('preBeta.expr.dictateUnavailable')}</Text>}

          {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          {note && !error && <Text style={styles.small} accessibilityLiveRegion="polite">{note}</Text>}
          <Button title={busy ? t('preBeta.expr.submitting') : t('preBeta.expr.submit')} icon="check-decagram-outline" onPress={submit} disabled={!submittable} loading={busy} testID="expr-submit" />
          <Text style={styles.small}>{t('preBeta.expr.aiNote')}</Text>
        </>
      )}

      {result && <ResultView result={result} text={text} activity={activity} onRetry={retry} />}
      <FeedbackLink screen="expression/[id]" item={activity.id} level={activity.level} category="ai_evaluation" />
    </ScrollView>
  );
}

function ResultView({ result, text, activity, onRetry }: { result: ExpressionResult; text: string; activity: ExpressionActivity; onRetry: () => void }) {
  const { t } = useI18n();
  const [example, setExample] = useState(false);
  const errors = result.errors.filter((e) => e.severity === 'error');
  const styleNotes = result.errors.filter((e) => e.severity === 'style');
  return (
    <View style={{ gap: 12 }} testID="expr-result">
      <Card style={{ gap: 8, alignItems: 'center' }}>
        <Text style={styles.label}>{t('preBeta.expr.result.total')}</Text>
        <Text style={styles.total} accessibilityLabel={t('preBeta.expr.result.outOf', { n: result.total })}>{t('preBeta.expr.result.outOf', { n: result.total })}</Text>
        {result.unrelated && <Text style={styles.error}>{t('preBeta.expr.result.unrelated')}</Text>}
        {result.level_feedback ? <Text style={styles.body}>{result.level_feedback}</Text> : null}
      </Card>
      <Card style={{ gap: 8 }}>
        {(Object.keys(CRITERIA_MAX) as (keyof typeof CRITERIA_MAX)[]).map((k) => (
          <View key={k} accessibilityLabel={`${t(`preBeta.expr.criteria.${k}` as 'preBeta.expr.criteria.grammar')}: ${result.criteria[k]}/${CRITERIA_MAX[k]}`}>
            <View style={styles.counterRow}><Text style={styles.body}>{t(`preBeta.expr.criteria.${k}` as 'preBeta.expr.criteria.grammar')}</Text><Text style={styles.strong}>{result.criteria[k]}/{CRITERIA_MAX[k]}</Text></View>
            <ProgressBar value={result.criteria[k] / CRITERIA_MAX[k]} color={colors.primary} />
          </View>
        ))}
      </Card>

      {result.strengths.length > 0 && <Block title={t('preBeta.expr.result.positives')}>{result.strengths.map((s, i) => <Text key={i} style={styles.body}>✓ {s}</Text>)}</Block>}

      {errors.length > 0 && (
        <Block title={t('preBeta.expr.result.errors')}>
          {errors.map((e, i) => (
            <View key={i} style={styles.err}>
              <Text style={styles.wrong}>{t('preBeta.expr.result.wrote', { text: e.original })}</Text>
              <Text style={styles.right}>→ {e.correction}</Text>
              <Text style={styles.body}>{e.explanation}</Text>
              {e.concept && lessonForConcept(e.concept) ? (
                <Button title={t('preBeta.expr.result.lesson')} variant="ghost" onPress={() => router.push({ pathname: '/tenses/[id]', params: { id: lessonForConcept(e.concept)!.id } } as unknown as Href)} />
              ) : null}
            </View>
          ))}
        </Block>
      )}
      {styleNotes.length > 0 && (
        <Block title={t('preBeta.expr.result.style')}>
          {styleNotes.map((e, i) => (<View key={i} style={styles.err}><Text style={styles.body}>{e.original} → <Text style={styles.strong}>{e.correction}</Text></Text><Text style={styles.muted}>{e.explanation}</Text></View>))}
        </Block>
      )}

      <Block title={t('preBeta.expr.result.original')}><Text style={styles.body}>{text}</Text></Block>
      <Block title={t('preBeta.expr.result.corrected')}><Text style={styles.body}>{result.corrected_text}</Text></Block>
      <Block title={t('preBeta.expr.result.improved')}><Text style={styles.body}>{result.improved_version}</Text></Block>
      {result.alternative_vocabulary.length > 0 && <Block title={t('preBeta.expr.result.vocab')}>{result.alternative_vocabulary.map((v, i) => <Text key={i} style={styles.body}><Text style={styles.strong}>{v.word}</Text> — {v.note}</Text>)}</Block>}
      {result.connectors.length > 0 && <Block title={t('preBeta.expr.result.connectors')}><Text style={styles.body}>{result.connectors.join(' · ')}</Text></Block>}
      {result.missing_elements.length > 0 && <Block title={t('preBeta.expr.result.missing')}><Text style={styles.body}>{result.missing_elements.join(' · ')}</Text></Block>}
      {result.grammar_tips.length > 0 && <Block title={t('preBeta.expr.result.tips')}>{result.grammar_tips.map((g, i) => <Text key={i} style={styles.body}>• {g}</Text>)}</Block>}
      {result.related_exercises.length > 0 && (
        <Block title={t('preBeta.expr.result.related')}>
          {result.related_exercises.map((r, i) => (
            <View key={i}>
              <Text style={styles.body}>{r.suggestion}</Text>
              {lessonForConcept(r.concept) ? <Button title={t('preBeta.expr.result.lesson')} variant="ghost" onPress={() => router.push({ pathname: '/tenses/[id]', params: { id: lessonForConcept(r.concept)!.id } } as unknown as Href)} /> : null}
            </View>
          ))}
        </Block>
      )}
      <Button title={example ? t('preBeta.expr.result.example') : t('preBeta.expr.result.showExample')} variant="secondary" onPress={() => setExample((v) => !v)} />
      {example && <Block title={t('preBeta.expr.result.example')}><Text style={styles.body}>{activity.example_response}</Text></Block>}
      <Button title={t('preBeta.expr.retry')} icon="restart" onPress={onRetry} />
      <Text style={styles.small}>{t('preBeta.expr.aiNote')}</Text>
    </View>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <Card style={{ gap: 6 }}><Text style={styles.h} accessibilityRole="header">{title}</Text>{children}</Card>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 56 },
  title: { fontSize: 22, fontWeight: '900', color: colors.primaryDark },
  image: { width: '100%', height: 220, borderRadius: radius, backgroundColor: colors.border },
  instructions: { fontSize: 16, fontWeight: '800', color: colors.text },
  topic: { fontSize: 17, fontWeight: '900', color: colors.primaryDark, backgroundColor: colors.selected, padding: 12, borderRadius: radius },
  h: { fontWeight: '900', fontSize: 16, color: colors.text },
  q: { fontWeight: '800', color: colors.primaryDark },
  label: { fontWeight: '800', color: colors.text },
  body: { color: colors.text, lineHeight: 21 },
  strong: { fontWeight: '900', color: colors.text },
  muted: { color: colors.muted, lineHeight: 20, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  error: { color: colors.error, fontWeight: '700', lineHeight: 20 },
  input: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.border, padding: 14, fontSize: 17, color: colors.text, minHeight: 180, lineHeight: 24 },
  interim: { color: colors.muted, fontStyle: 'italic' },
  counterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  counter: { fontWeight: '900', fontSize: 16, color: colors.text },
  total: { fontSize: 40, fontWeight: '900', color: colors.primaryDark },
  err: { gap: 2, paddingVertical: 4, borderBottomWidth: 1, borderColor: colors.border },
  wrong: { color: colors.error, fontWeight: '700' },
  right: { color: colors.success, fontWeight: '800' },
});
