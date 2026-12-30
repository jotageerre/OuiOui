// Resultado de Écrire: nota, criterios, errores explicados, versión corregida,
// versión natural, 3 consejos y recomendación de repaso. Sin IA: texto guardado
// y guía de autorrevisión.
import { localizeRow } from '@/i18n/content';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StructuresCard } from '@/components/exercises/StructuresCard';
import { CorrectiveCta } from '@/components/progress/CorrectiveCta';
import { AudioButton, Banner, ScoreBar, SectionTitle } from '@/components/kit';
import { Mascot } from '@/components/Mascot';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { AiError, parseAiCode, promptLoginIfNeeded, type AiErrorCode } from '@/lib/ai';
import { AI_UNAVAILABLE_NOW } from '@/lib/ai-errors';
import { practiceTopic } from '@/lib/navigation';
import { scoreBand, scoreTitle } from '@/lib/srs';
import { evaluateWriting, getWritingSubmission } from '@/lib/study';
import type { WritingSubmission } from '@/lib/study-types';
import { supabase } from '@/lib/supabase';
import { SaveFavorite, SaveSentences } from '@/components/SaveFavorite';
import { useI18n } from '@/i18n';
import { NextStepCard } from '@/components/progress/NextStepCard';


const BAND_COLOR = { great: colors.success, good: colors.primary, fair: colors.caution, low: colors.accent } as const;

export default function WritingResultScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ id: string; ai?: string; nodeDone?: string }>();
  const insets = useSafeAreaInsets();
  const [sub, setSub] = useState<WritingSubmission | null>(null);
  const [aiCode, setAiCode] = useState<AiErrorCode | null>(parseAiCode(params.ai));
  const [retrying, setRetrying] = useState(false);
  const [topic, setTopic] = useState<{ id: number; title: string; label: string } | null>(null);

  const load = useCallback(async () => {
    const s = await getWritingSubmission(params.id);
    setSub(s);
    // Tema recomendado a partir del concepto que propone la evaluación
    const concept = s.evaluation?.result.next_exercise?.concept;
    if (concept) {
      const { data: raw } = await supabase.from('learning_concepts').select('label, topic_slug, i18n').eq('key', concept).maybeSingle();
      const data = raw ? localizeRow(raw, ['label']) : null;
      if (data?.topic_slug) {
        const { data: rawTopic } = await supabase.from('grammar_topics').select('id, title, i18n').eq('slug', data.topic_slug).maybeSingle();
        const t = rawTopic ? localizeRow(rawTopic, ['title']) : null;
        if (t) setTopic({ id: t.id, title: t.title, label: data.label });
      }
    }
  }, [params.id]);

  useEffect(() => {
    void Promise.resolve().then(load).catch(() => {});
  }, [load]);

  async function retry() {
    setRetrying(true);
    try {
      await evaluateWriting(params.id);
      setAiCode(null);
      await load();
    } catch (e) {
      promptLoginIfNeeded(e);
      setAiCode(e instanceof AiError ? e.code : 'server_error');
    } finally {
      setRetrying(false);
    }
  }

  if (!sub) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: t('nav.screens.writingResult') }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const ev = sub.evaluation;
  const rewrite = () => router.replace({ pathname: '/writing/[id]', params: { id: String(sub.prompt.id), previousId: sub.id } });

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: sub.prompt.title }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        {params.nodeDone === '1' && <Banner tone="success" message={t('writing.result.nodeDone')} />}

        {ev ? (
          <>
            <View style={styles.hero}>
              <Mascot mood={ev.overall_score >= 70 ? 'cheer' : 'happy'} size={84} />
              <Text style={styles.title}>{scoreTitle(ev.overall_score)}</Text>
              <BigScore value={ev.overall_score} />
              {ev.result.level_feedback ? <Text style={styles.muted}>{ev.result.level_feedback}</Text> : null}
            </View>

            <Card style={{ gap: 12 }}>
              <ScoreBar label={t('writing.result.task')} value={ev.task_completion} color={BAND_COLOR[scoreBand(ev.task_completion)]} />
              <ScoreBar label={t('writing.result.grammar')} value={ev.grammar} color={BAND_COLOR[scoreBand(ev.grammar)]} />
              <ScoreBar label={t('writing.result.vocabulary')} value={ev.vocabulary} color={BAND_COLOR[scoreBand(ev.vocabulary)]} />
              <ScoreBar label={t('writing.result.coherence')} value={ev.coherence} color={BAND_COLOR[scoreBand(ev.coherence)]} />
              <ScoreBar label={t('writing.result.orthography')} value={ev.orthography} color={BAND_COLOR[scoreBand(ev.orthography)]} />
            </Card>

            {ev.result.strengths.length > 0 && (
              <>
                <SectionTitle title={t('writing.result.strengths')} />
                {ev.result.strengths.map((s) => <Text key={s} style={styles.bullet}>• {s}</Text>)}
              </>
            )}

            {ev.result.errors.length > 0 && (
              <>
                <SectionTitle title={t('writing.result.errors')} />
                {ev.result.errors.map((e, i) => (
                  <View key={i} style={styles.error}>
                    <Text style={styles.wrong}>{e.original}</Text>
                    <View style={styles.arrowRow}>
                      <MaterialCommunityIcons name="arrow-right" size={18} color={colors.success} />
                      <Text style={styles.right}>{e.correction}</Text>
                    </View>
                    <Text style={styles.explanation}>{e.explanation_es}</Text>
                    <SaveFavorite kind="correction" text={e.correction} detail={e.original} source="writing" refId={`writing:${sub.id}`}
                      label={t('personal.favorites.saveCorrection')} />
                  </View>
                ))}
              </>
            )}

            {/* Mini sesión con los conceptos fallados en este texto */}
            <CorrectiveCta source="writing" refId={sub.id} />
            <NextStepCard />

            {/* Estructuras detectadas en el texto (sin IA) */}
            <StructuresCard used={ev.result.structures?.used.map((u) => u.label)} issues={ev.result.structures?.issues} />

            <SectionTitle title={t('writing.result.corrected')} />
            <Card><Text style={styles.text}>{ev.result.corrected_text}</Text></Card>

            <SectionTitle title={t('writing.result.natural')} action={<AudioButton text={ev.result.natural_version} size={20} label={t('writing.result.listenNatural')} />} />
            <Card><SaveSentences text={ev.result.natural_version} source="writing" refId={`writing:${sub.id}`} /></Card>

            <SectionTitle title={t('writing.result.tips', { count: ev.result.priority_tips.length })} />
            {ev.result.priority_tips.map((tip, i) => (
              <View key={tip} style={styles.tip}>
                <Text style={styles.tipNumber}>{i + 1}</Text>
                <Text style={styles.tipText}>{tip}</Text>
              </View>
            ))}

            {topic && (
              <Banner tone="info" icon="target" title={t('writing.result.recommended')} message={`${topic.label} · ${topic.title}`}
                action={<Button title={t('writing.result.practiceFive')} onPress={() => practiceTopic(topic.id, topic.title)} icon="play" />} />
            )}

            {sub.previous && (
              <Card style={{ gap: 6 }}>
                <Text style={styles.boxTitle}>{t('writing.result.compared')}</Text>
                <Text style={styles.muted}>
                  {t('writing.result.beforeAfter', { before: String(sub.previous.overall_score ?? '—'), now: String(ev.overall_score) })}
                  {sub.previous.overall_score !== null ? ` (${ev.overall_score - sub.previous.overall_score >= 0 ? '+' : ''}${ev.overall_score - sub.previous.overall_score})` : ''}
                </Text>
              </Card>
            )}
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <Mascot mood="happy" size={84} />
              <Text style={styles.title}>{t('writing.result.saved')}</Text>
              <Text style={styles.muted}>{t('writing.result.savedWords', { words: t('common.words', { count: sub.word_count }) })}</Text>
            </View>
            <Banner
              tone={aiCode && AI_UNAVAILABLE_NOW.has(aiCode) ? 'info' : 'warn'}
              message={aiCode ? new AiError(aiCode).friendly : t('writing.result.notReady')}
              action={!aiCode || new AiError(aiCode).retryable ? <Button title={t('writing.result.retry')} onPress={retry} loading={retrying} icon="refresh" /> : undefined}
            />
            <SectionTitle title={t('writing.result.selfCheck')} />
            <Card style={{ gap: 6 }}>
              {sub.prompt.objectives.map((o) => <Text key={o} style={styles.bullet}>☐ {o}</Text>)}
              <Text style={styles.bullet}>☐ {t('writing.result.checkAgreement')}</Text>
              <Text style={styles.bullet}>☐ {t('writing.result.checkAccents')}</Text>
            </Card>
            <SectionTitle title={t('writing.result.yourText')} />
            <Card><Text style={styles.text}>{sub.text}</Text></Card>
          </>
        )}

        <Button title={t('writing.result.rewrite')} onPress={rewrite} variant="primary" icon="pencil-outline" />
        <Button title={t('writing.result.myTexts')} onPress={() => router.replace('/writing/history')} variant="secondary" icon="history" />
        <Text style={styles.note}>{t('writing.result.aiDisclaimer')}</Text>
      </ScrollView>
    </View>
  );
}

function BigScore({ value }: { value: number }) {
  const { t } = useI18n();
  const anim = useState(() => new Animated.Value(0))[0];
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(Math.round(v)));
    Animated.timing(anim, { toValue: value, duration: 900, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [anim, value]);
  return (
    <Text style={[styles.big, { color: BAND_COLOR[scoreBand(value)] }]} accessibilityLabel={t('writing.result.scoreA11y', { value: String(value) })}>
      {shown}<Text style={styles.over}> / 100</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  hero: { alignItems: 'center', gap: 6 },
  title: { fontSize: 28, fontWeight: '900', color: colors.primaryDark },
  big: { fontSize: 52, fontWeight: '900' },
  over: { fontSize: 20, color: colors.muted },
  muted: { color: colors.muted, textAlign: 'center', lineHeight: 20 },
  bullet: { color: colors.text, lineHeight: 22 },
  error: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 4, borderWidth: 1, borderColor: colors.border },
  wrong: { color: colors.error, textDecorationLine: 'line-through', fontWeight: '700' },
  arrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  right: { color: colors.success, fontWeight: '900', flex: 1 },
  explanation: { color: colors.muted, lineHeight: 20 },
  text: { color: colors.text, lineHeight: 24, fontSize: 16 },
  tip: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  tipNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, color: colors.cream, textAlign: 'center', lineHeight: 28, fontWeight: '900', overflow: 'hidden' },
  tipText: { flex: 1, color: colors.text, lineHeight: 22 },
  boxTitle: { fontWeight: '900', color: colors.text },
  note: { color: colors.muted, textAlign: 'center', fontSize: 12 },
});
