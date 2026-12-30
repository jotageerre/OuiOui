// SHADOWING: escuchar → 3, 2, 1 → repetir. Se graba como en Parler, Whisper transcribe (evaluate-speaking, sin IA
// de evaluación para este tipo) y el servidor compara palabra a palabra con la frase original: palabras reconocidas,
// omisiones y sustituciones. NO hay nota de pronunciación (la transcripción no permite medirla).
// Nivel 3: primero se oye la réplica anterior. Nivel 4: una sola escucha.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { LoadError } from '@/components/LoadError';
import { Button } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { AiError } from '@/lib/ai';
import { getShadowing, getShadowingFeedback, type ShadowFeedback, type ShadowItem } from '@/lib/delf-api';
import { blockSfxFor, suppressSfx } from '@/lib/sound';
import { speechDurationMs } from '@/lib/sound-core';
import { evaluateSpeaking, newRecordingId } from '@/lib/study';
import { useI18n } from '@/i18n';
import { track } from '@/lib/analytics';
import { NextStepCard } from '@/components/progress/NextStepCard';
import { FinalTranscriptTag, LiveTranscript } from '@/components/LiveTranscript';
import { MicDenied } from '@/components/MicDenied';
import { ensureMicrophone, micDeniedView } from '@/lib/mic';

type Stage = 'idle' | 'listening' | 'countdown' | 'recording' | 'sending' | 'result';
const MAX_MS = 20000;

export default function ShadowingScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [levels, setLevels] = useState<{ level: 1 | 2 | 3 | 4; items: ShadowItem[] | null }[] | null>(null);
  const [level, setLevel] = useState<1 | 2 | 3 | 4 | null>(null);
  const [i, setI] = useState(0);
  const [stage, setStage] = useState<Stage>('idle');
  const [count, setCount] = useState(3);
  const [plays, setPlays] = useState(0);
  const [fb, setFb] = useState<ShadowFeedback | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordStart = useRef(0);

  const [loadFailed, setLoadFailed] = useState<unknown>(null);
  const loadLevels = useCallback(() => {
    getShadowing().then((x) => { setLevels(x); setLoadFailed(null); }, (e) => setLoadFailed(e ?? true));
  }, []);
  useFocusEffect(useCallback(() => { loadLevels(); }, [loadLevels]));
  useEffect(() => () => { Speech.stop(); suppressSfx('recording', false); if (stopTimer.current) clearTimeout(stopTimer.current); }, []);

  const items = levels?.find((l) => l.level === level)?.items ?? [];
  const item = items[i] ?? null;

  const say = (text: string) => new Promise<void>((resolve) => {
    blockSfxFor(speechDurationMs(text));
    Speech.speak(text, { language: 'fr-FR', rate: 0.9, onDone: () => resolve(), onStopped: () => resolve(), onError: () => resolve() });
  });

  async function listen() {
    if (!item) return;
    setMessage(null);
    const mic = await ensureMicrophone();
    setMicDenied(micDeniedView(mic));
    if (mic !== 'granted') return;
    setFb(null);
    setStage('listening');
    if (item.context_text) await say(item.context_text);
    await say(item.target_text);
    setPlays((p) => p + 1);
    // Cuenta atrás y grabación
    setStage('countdown');
    for (const n of [3, 2, 1]) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 800));
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    suppressSfx('recording', true);
    recorder.record();
    setStage('recording');
    recordStart.current = Date.now();
    stopTimer.current = setTimeout(() => { stop(); }, MAX_MS);
  }

  async function stop() {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    await recorder.stop();
    suppressSfx('recording', false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!item || !recorder.uri) return setStage('idle');
    setStage('sending');
    try {
      const res = await evaluateSpeaking({ promptId: item.id, uri: recorder.uri, requestId: newRecordingId() });
      track('speaking_submitted', { kind: 'shadowing', seconds: (Date.now() - recordStart.current) / 1000 });
      if (res.empty || !res.attempt_id) {
        setMessage(res.message ?? t('speaking.noVoice'));
        setStage('idle');
        return;
      }
      setFb(await getShadowingFeedback(res.attempt_id));
      setStage('result');
    } catch (e) {
      setMessage((e instanceof AiError ? e : new AiError('server_error')).friendly);
      setStage('idle');
    }
  }

  function next() {
    setI((x) => (x + 1) % Math.max(items.length, 1));
    setPlays(0);
    setFb(null);
    setStage('idle');
  }

  if (!levels && loadFailed) return <View style={{ padding: 16 }}><LoadError error={loadFailed} onRetry={loadLevels} /></View>;
  if (!levels) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  // ---- elegir nivel
  if (level === null || !item) {
    return (
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <Stack.Screen options={{ title: t('usage.shadowing.title') }} />
        <Text style={styles.intro}>{t('usage.shadowing.intro')}</Text>
        {levels.filter((l) => (l.items ?? []).length > 0).map((l) => (
          <Pressable key={l.level} onPress={() => { setLevel(l.level); setI(0); setPlays(0); setStage('idle'); }}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]} accessibilityRole="button">
            <Text style={styles.levelTitle}>{t(`usage.shadowing.levels.l${l.level}`)}</Text>
            <Text style={styles.meta}>{(l.items ?? []).length} · {[...new Set((l.items ?? []).map((x) => x.cefr))].join(' / ')}</Text>
          </Pressable>
        ))}
      </ScrollView>
    );
  }

  const onlyOnce = level === 4;
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: t(`usage.shadowing.levels.l${level}`) }} />
      <View style={styles.card}>
        <Text style={[styles.cefr, { backgroundColor: levelColors[item.cefr] }]}>{item.cefr} · {i + 1}/{items.length}</Text>
        <Text style={styles.meta}>{item.instruction}</Text>
        {level === 3 && <Text style={styles.meta}>{t('usage.shadowing.dialogFirst')}</Text>}
        {onlyOnce && <Text style={styles.meta}>{t('usage.shadowing.onlyOnce')}</Text>}
        {item.best !== null && <Text style={styles.meta}>{t('usage.shadowing.best', { n: String(item.best) })}</Text>}

        <View style={styles.stage}>
          {stage === 'idle' && <MaterialCommunityIcons name="headphones" size={56} color={colors.primary} />}
          {stage === 'listening' && <Text style={styles.big}>🔊 {t('usage.shadowing.listen')}</Text>}
          {stage === 'countdown' && <Text style={styles.count}>{count}</Text>}
          {stage === 'recording' && <Text style={styles.big}>🎙️ {t('usage.shadowing.repeat')}</Text>}
          <LiveTranscript active={stage === 'recording'} />
          {stage === 'sending' && <><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>{t('usage.shadowing.sending')}</Text></>}
        </View>

        {stage === 'idle' && (!onlyOnce || plays === 0) && (
          <Button title={plays === 0 ? t('usage.shadowing.listen') : t('usage.shadowing.listenAgain')} icon="play" onPress={listen} />
        )}
        {stage === 'recording' && <Button title={t('speaking.stopRecording')} icon="stop" variant="danger" onPress={stop} />}
        {micDenied && <MicDenied alternative="speaking" />}
        {message && <Banner tone="warn" message={message} />}
      </View>

      {stage === 'result' && fb && (
        <View style={styles.card}>
          <Text style={styles.kicker}>{t('usage.shadowing.original')}</Text>
          <Text style={styles.sentence}>{fb.target}</Text>
          <Text style={styles.kicker}>{t('usage.shadowing.transcription')}</Text>
          <FinalTranscriptTag />
          <Text style={styles.sentence}>{fb.transcript}</Text>
          <View style={styles.tokens}>
            {fb.tokens.map((tk, k) => (
              <Text key={k} style={[styles.token, tk.op === 'ok' ? styles.tokOk : tk.op === 'extra' ? styles.tokExtra : styles.tokBad]}>
                {tk.op === 'omission' ? `(${tk.expected})` : tk.op === 'substitution' ? `${tk.given} → ${tk.expected}` : (tk.given ?? tk.expected)}
              </Text>
            ))}
          </View>
          <Text style={styles.stat}>{t('usage.shadowing.recognized')}: {fb.recognized} / {fb.total}</Text>
          <Text style={styles.stat}>{t('usage.shadowing.omissions')}: {fb.omissions}</Text>
          <Text style={styles.stat}>{t('usage.shadowing.substitutions')}: {fb.substitutions}</Text>
          {fb.extra > 0 && <Text style={styles.stat}>{t('usage.shadowing.extra')}: {fb.extra}</Text>}
          <Text style={styles.small}>{t('usage.shadowing.noPhonetics')}</Text>
          <View style={styles.row}>
            {!onlyOnce && <Button title={t('usage.shadowing.retry')} variant="secondary" icon="refresh" onPress={() => { setFb(null); setStage('idle'); }} />}
            <Button title={t('usage.shadowing.next')} icon="arrow-right" onPress={next} />
          </View>
        </View>
      )}
      {stage === 'result' && fb && <NextStepCard />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  intro: { color: colors.text, lineHeight: 21 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 10 },
  levelTitle: { color: colors.primaryDark, fontWeight: '900', fontSize: 17 },
  meta: { color: colors.muted, lineHeight: 19 },
  small: { color: colors.muted, fontSize: 12 },
  cefr: { alignSelf: 'flex-start', color: colors.cream, fontWeight: '900', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  stage: { alignItems: 'center', justifyContent: 'center', minHeight: 110, gap: 8 },
  big: { fontSize: 26, fontWeight: '900', color: colors.primaryDark },
  count: { fontSize: 64, fontWeight: '900', color: colors.primary },
  kicker: { color: colors.muted, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  sentence: { color: colors.text, fontSize: 17, fontWeight: '700', lineHeight: 24 },
  tokens: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  token: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden', fontWeight: '700' },
  tokOk: { color: colors.success, backgroundColor: colors.successBg },
  tokBad: { color: colors.error, backgroundColor: colors.errorBg },
  tokExtra: { color: colors.muted, backgroundColor: colors.bg },
  stat: { color: colors.text, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
