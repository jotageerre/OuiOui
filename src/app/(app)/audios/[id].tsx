// Detalle de «Mis audios»: actividad, transcripción original del reconocimiento de voz, texto enviado (si el alumno lo editó),
// nota y corrección completa. Un borrador sin enviar se puede revisar y mandar a corregir desde aquí.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, EmptyState } from '@/components/kit';
import { LoadError } from '@/components/LoadError';
import { SpeakingEvaluationView } from '@/components/SpeakingEvaluation';
import { TranscriptReview } from '@/components/TranscriptReview';
import { Button, Card } from '@/components/ui';
import { colors, levelColors } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { AiError, promptLoginIfNeeded } from '@/lib/ai';
import { evaluateSpeakingDraft, getMyAudio } from '@/lib/study';
import type { AudioDetail } from '@/lib/study-types';

export default function AudioDetailScreen() {
  const { t, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [audio, setAudio] = useState<AudioDetail | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState<unknown>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getMyAudio(String(id)).then((a) => { setAudio(a); setText(a?.final ?? ''); setLoadFailed(null); }, (e) => setLoadFailed(e ?? true));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function send() {
    if (!audio || audio.kind !== 'draft') return;
    setSending(true);
    setError(null);
    try {
      const res = await evaluateSpeakingDraft(audio.id, text);
      // El borrador se convierte en intento: se abre el nuevo con su corrección
      if (res.attempt_id) router.replace({ pathname: '/audios/[id]', params: { id: res.attempt_id } });
      else load();
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('server_error');
      promptLoginIfNeeded(err);
      setError(err.friendly);
    } finally {
      setSending(false);
    }
  }

  if (audio === undefined && loadFailed) return <View style={{ padding: 16 }}><LoadError error={loadFailed} onRetry={load} /></View>;
  if (audio === undefined) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  if (audio === null) return <EmptyState title={t('speaking.history.notFound')} message="" />;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <View style={styles.head}>
        <Text style={[styles.level, { backgroundColor: levelColors[audio.level] }]}>{audio.level}</Text>
        <Text style={styles.title}>{audio.title}</Text>
      </View>
      <Text style={styles.meta}>
        {formatDate(audio.created_at, 'dayMonthYear')}
        {audio.origin ? ` · ${t('speaking.history.origin', { name: audio.origin })}` : ''}
        {audio.duration_s ? ` · ${t('speaking.history.seconds', { count: Math.round(audio.duration_s) })}` : ''}
      </Text>
      <Text style={styles.instruction}>{audio.instruction}</Text>

      {audio.kind === 'draft' ? (
        <TranscriptReview value={text} onChange={setText} original={audio.original} onSend={send} sending={sending} error={error}
          onSelfAssess={undefined} />
      ) : (
        <>
          <Card style={{ gap: 6 }}>
            <Text style={styles.label}>{audio.edited ? t('speaking.history.original') : t('speaking.history.originalOnly')}</Text>
            <Text style={styles.text} selectable>« {audio.original} »</Text>
          </Card>
          {audio.edited && (
            <Card style={{ gap: 6 }}>
              <Text style={styles.label}>{t('speaking.history.final')}</Text>
              <Text style={styles.text} selectable>« {audio.final} »</Text>
            </Card>
          )}
          {audio.evaluation ? (
            <SpeakingEvaluationView evaluation={audio.evaluation} attemptId={audio.id} />
          ) : (
            <Banner tone="warn" message={t('speaking.history.pending')} />
          )}
          <Text style={styles.meta}>{t('speaking.review.textOnly')}</Text>
        </>
      )}
      {audio.kind === 'attempt' && audio.prompt_id ? (
        <Button title={t('misc.tryAgain')} variant="secondary" icon="microphone"
          onPress={() => router.push({ pathname: '/speaking/[id]', params: { id: String(audio.prompt_id) } })} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { color: colors.cream, fontWeight: '900', fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  title: { flex: 1, fontWeight: '900', color: colors.text, fontSize: 17 },
  meta: { color: colors.muted, fontSize: 12 },
  instruction: { color: colors.muted, lineHeight: 20 },
  label: { fontWeight: '900', color: colors.text },
  text: { fontSize: 16, color: colors.primaryDark, fontWeight: '700', lineHeight: 24 },
});
