// Conversation: chat con un personaje (texto o voz), «Petit conseil» y resumen final.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import * as Speech from 'expo-speech';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ListRenderItem,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '@/components/KeyboardAware';
import { Banner } from '@/components/kit';
import { Mascot } from '@/components/Mascot';
import { SpeakButton } from '@/components/SpeakButton';
import { Button, Card } from '@/components/ui';
import { colors, radii, space, type } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { AiError, promptLoginIfNeeded } from '@/lib/ai';
import {
  addConversationWord, CONVERSATION_MAX_CHARS, finishConversation, getConversation, sendAudio, sendText,
  type ConversationDetail, type ConversationMessage, type ConversationSummary,
} from '@/lib/conversation';
import { useI18n } from '@/i18n';
import { blockSfxFor, suppressSfx } from '@/lib/sound';
import { speechDurationMs } from '@/lib/sound-core';
import { SaveFavorite } from '@/components/SaveFavorite';
import { MicDenied } from '@/components/MicDenied';
import { ensureMicrophone, micDeniedView } from '@/lib/mic';

const MAX_TURNS = 12;
const MAX_RECORD_SECONDS = 45;

export default function ConversationScreen() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { addXp, refreshGame } = useGame();
  const listRef = useRef<FlatList<ConversationMessage>>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 250);

  const [conv, setConv] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'send' | 'finish' | null>(null);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [summary, setSummary] = useState<ConversationSummary | null>(null);
  const [turns, setTurns] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    getConversation(id)
      .then((c) => {
        setConv(c);
        setMessages(c.messages);
        setTurns(c.user_turns);
        setSummary(c.summary);
      })
      .catch(() => setLoadError(t('conversation.openNeedConnection')));
  }, [id]);

  useEffect(() => () => {
    Speech.stop();
    suppressSfx('recording', false); // al salir a mitad de una grabación
  }, []);

  const append = useCallback((items: Omit<ConversationMessage, 'id'>[]) => {
    setMessages((prev) => [...prev, ...items.map((m, i) => ({ ...m, id: Date.now() + i }))]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  function speak(textFr: string) {
    Speech.stop();
    blockSfxFor(speechDurationMs(textFr));
    Speech.speak(textFr, { language: 'fr-FR', rate: 0.92 });
  }

  function handleTurn(res: Awaited<ReturnType<typeof sendText>>, sent: string | null) {
    if (res.empty) {
      setNotice(t('conversation.noVoice'));
      return;
    }
    const items: Omit<ConversationMessage, 'id'>[] = [];
    const said = sent ?? res.transcript;
    if (said) items.push({ role: 'user', content: said });
    items.push({ role: 'assistant', content: res.reply_fr });
    if (res.help) items.push({ role: 'help', content: res.help });
    if (res.tip) items.push({ role: 'tip', content: `${res.tip.text_es}\n${res.tip.example_fr}` });
    append(items);
    setTurns(res.user_turns);
    if (res.xp) addXp(res.xp);
    if (conv?.mode === 'voice') speak(res.reply_fr);
  }

  function handleError(e: unknown) {
    promptLoginIfNeeded(e);
    // Proveedor saturado o caído: «el tutor está ocupado» (el mensaje no se pierde: sigue en el cuadro de texto)
    const tutorBusy = e instanceof AiError && (e.code === 'busy' || e.code === 'provider_down' || e.code === 'timeout') && !e.retryAfterS;
    setNotice(tutorBusy ? t('errors.ai.tutorBusy') : e instanceof AiError ? e.friendly : t('conversation.sendFailed'));
  }

  async function send() {
    const clean = text.trim();
    if (!clean || busy || !conv) return; // sin doble envío
    if (clean.length > CONVERSATION_MAX_CHARS) return setNotice(t('conversation.maxChars', { max: String(CONVERSATION_MAX_CHARS) }));
    setBusy('send');
    setNotice(null);
    try {
      const res = await sendText(conv.id, clean);
      setText('');
      handleTurn(res, clean);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function toggleRecord() {
    if (!conv || busy) return;
    if (!recording) {
      const mic = await ensureMicrophone();
      setMicDenied(micDeniedView(mic));
      if (mic !== 'granted') return;
      Speech.stop();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      suppressSfx('recording', true);
      recorder.record();
      setRecording(true);
      stopTimer.current = setTimeout(() => toggleRef.current(), MAX_RECORD_SECONDS * 1000);
      setNotice(null);
      return;
    }
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    await recorder.stop();
    suppressSfx('recording', false);
    setRecording(false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) return;
    setBusy('send');
    try {
      handleTurn(await sendAudio(conv.id, recorder.uri), null);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  // Tope de duración de cada grabación: un temporizador que arranca con ella (no un efecto que vigila el estado)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleRef = useRef(toggleRecord);
  useEffect(() => {
    toggleRef.current = toggleRecord;
  });
  useEffect(() => () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
  }, []);

  async function finish() {
    if (!conv || busy) return;
    if (turns === 0) return router.back();
    setBusy('finish');
    setNotice(null);
    try {
      const res = await finishConversation(conv.id);
      if (res.xp) addXp(res.xp);
      refreshGame();
      if (res.summary) setSummary(res.summary);
      else router.back();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  const renderItem = useCallback<ListRenderItem<ConversationMessage>>(({ item }) => <Bubble m={item} />, []);

  if (!conv) {
    return (
      <View style={styles.centered}>
        {loadError ? <Banner tone="error" message={loadError} /> : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  if (summary) {
    return <SummaryView conv={conv} summary={summary} bottom={insets.bottom} />;
  }

  const finished = conv.status !== 'active';
  const atLimit = turns >= MAX_TURNS;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: conv.scenario.title_fr,
          headerRight: () => (
            <Pressable onPress={finish} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('conversation.finishA11y')} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>{t('conversation.finish')}</Text>
            </Pressable>
          ),
        }}
      />
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => String(m.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={<Text style={styles.goal}>{conv.situation?.goal ?? conv.scenario.goal_es}</Text>}
      />

      <View style={[styles.footer, { paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + space.sm }]}>
        {micDenied && <MicDenied alternative="conversation" />}
        {notice && <Banner tone="warn" message={notice} />}
        <Text style={styles.turns}>{t('conversation.turn', { n: String(Math.min(turns + 1, MAX_TURNS)), max: String(MAX_TURNS) })}</Text>
        {busy === 'finish' ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>{t('conversation.preparingSummary')}</Text>
          </View>
        ) : finished || atLimit ? (
          <Button title={t('conversation.seeSummary')} icon="text-box-check-outline" onPress={finish} />
        ) : conv.mode === 'voice' ? (
          <View style={styles.voiceRow}>
            <Pressable
              onPress={toggleRecord}
              disabled={busy === 'send'}
              style={[styles.mic, recording && styles.micOn, busy === 'send' && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={recording ? t('conversation.stopAndSend') : t('conversation.recordAnswer')}
            >
              {busy === 'send' ? <ActivityIndicator color={colors.onPrimary} /> : (
                <MaterialCommunityIcons name={recording ? 'stop' : 'microphone'} size={34} color={colors.onPrimary} />
              )}
            </Pressable>
            <Text style={styles.muted}>
              {recording ? t('conversation.recordingSeconds', { s: String(Math.floor(rec.durationMillis / 1000)) }) : t('conversation.tapToSpeak')}
            </Text>
          </View>
        ) : (
          <View style={styles.inputRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('conversation.placeholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              multiline
              maxLength={CONVERSATION_MAX_CHARS}
              accessibilityLabel={t('conversation.yourAnswer')}
              editable={busy !== 'send'}
            />
            <Pressable
              onPress={send}
              disabled={!text.trim() || busy === 'send'}
              style={[styles.send, (!text.trim() || busy === 'send') && { opacity: 0.45 }]}
              accessibilityRole="button"
              accessibilityLabel={t('conversation.send')}
            >
              {busy === 'send' ? <ActivityIndicator color={colors.onPrimary} /> : <MaterialCommunityIcons name="send" size={22} color={colors.onPrimary} />}
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const Bubble = memo(function Bubble({ m }: { m: ConversationMessage }) {
  const { t } = useI18n();
  if (m.role === 'tip') {
    const [es, fr] = m.content.split('\n');
    return (
      <View style={styles.tip} accessibilityLabel={t('conversation.tipA11y', { text: m.content })}>
        <Text style={styles.tipTitle}>{t('conversation.tipTitle')}</Text>
        <Text style={styles.body}>{es}</Text>
        {fr ? <Text style={styles.tipFr}>{fr}</Text> : null}
      </View>
    );
  }
  if (m.role === 'help') return <HelpLine text={m.content} />;
  const mine = m.role === 'user';
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      <Text style={[styles.body, mine && { color: colors.onPrimary }]}>{m.content}</Text>
      {!mine && <SpeakButton text={m.content} size={20} />}
      {!mine && m.content.length <= 400 && <SaveFavorite kind="phrase" text={m.content} source="conversation" compact />}
    </View>
  );
});

/** Ayuda en la lengua de apoyo bajo la frase del personaje: oculta hasta que el alumno la pide. */
function HelpLine({ text }: { text: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      onPress={() => setOpen((v) => !v)}
      style={styles.help}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={open ? t('conversation.helpA11y', { text }) : t('conversation.helpShow')}
    >
      <MaterialCommunityIcons name="translate" size={16} color={colors.muted} />
      <Text style={styles.helpText}>{open ? text : t('conversation.helpShow')}</Text>
    </Pressable>
  );
}

// ------------------------------------------------------------- resumen
function SummaryView({ conv, summary, bottom }: { conv: ConversationDetail; summary: ConversationSummary; bottom: number }) {
  const { t } = useI18n();
  const [added, setAdded] = useState<number[]>(conv.added_words);
  const [adding, setAdding] = useState<number | null>(null);

  async function add(i: number) {
    if (adding !== null) return;
    setAdding(i);
    try {
      await addConversationWord(conv.id, i);
      setAdded((a) => [...a, i]);
    } catch {
      Alert.alert(t('conversation.addFailedTitle'), t('conversation.addFailedBody'));
    } finally {
      setAdding(null);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.summary, { paddingBottom: bottom + space.xxl }]}>
      <Stack.Screen options={{ title: t('conversation.summaryTitle'), headerRight: () => null }} />
      <Mascot mood="happy" size={90} message={summary.overall_es || t('conversation.goodJob')} />

      <Card style={styles.section}>
        <Text style={styles.sectionTitle}>{t('conversation.didWell')}</Text>
        {summary.did_well.map((s) => <Text key={s} style={styles.body}>✓ {s}</Text>)}
      </Card>

      {summary.to_improve.length > 0 && (
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>{t('conversation.toImprove')}</Text>
          {summary.to_improve.map((e, i) => (
            <View key={i} style={styles.mistake}>
              <Text style={styles.wrong}>{e.original}</Text>
              <Text style={styles.right}>{e.correction}</Text>
              <Text style={styles.muted}>{e.explanation_es}</Text>
              <SaveFavorite kind="correction" text={e.correction} detail={e.original} source="conversation" refId={`conversation:${conv.id}`}
                label={t('personal.favorites.saveCorrection')} />
            </View>
          ))}
          <Text style={styles.small}>{t('conversation.savedErrors')}</Text>
        </Card>
      )}

      {summary.new_vocabulary.length > 0 && (
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>{t('conversation.newVocab')}</Text>
          {summary.new_vocabulary.map((w, i) => (
            <View key={w.french} style={styles.word}>
              <View style={styles.expr}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.wordFr}>{w.french} <Text style={styles.muted}>{w.ipa}</Text></Text>
                  <Text style={styles.muted}>{w.spanish}</Text>
                </View>
                <SpeakButton text={w.french} />
              </View>
              <Button
                title={added.includes(i) ? t('conversation.added') : t('conversation.addWord')}
                variant={added.includes(i) ? 'ghost' : 'secondary'}
                icon={added.includes(i) ? 'check' : 'plus'}
                disabled={added.includes(i)}
                loading={adding === i}
                onPress={() => add(i)}
                style={styles.addBtn}
              />
            </View>
          ))}
        </Card>
      )}

      {summary.useful_expressions.length > 0 && (
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>{t('conversation.expressions')}</Text>
          {summary.useful_expressions.map((e) => (
            <View key={e.fr} style={styles.expr}>
              <View style={{ flex: 1 }}>
                <Text style={styles.body}>{e.fr}</Text>
                <Text style={styles.muted}>{e.es}</Text>
              </View>
              <SpeakButton text={e.fr} />
            </View>
          ))}
        </Card>
      )}

      <Button title={t('conversation.backToPractice')} onPress={() => router.back()} icon="arrow-left" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.background },
  list: { padding: space.lg, gap: space.sm },
  goal: { ...type.caption, textAlign: 'center', marginBottom: space.sm },
  bubble: { maxWidth: '85%', borderRadius: radii.large, padding: space.md, flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: radii.small },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: radii.small },
  body: { ...type.body, flexShrink: 1 },
  tip: { backgroundColor: colors.warningBg, borderRadius: radii.medium, padding: space.md, gap: space.xs },
  tipTitle: { ...type.heading, color: colors.warning },
  tipFr: { ...type.body, fontStyle: 'italic' },
  help: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', minHeight: 32, paddingHorizontal: space.sm },
  helpText: { ...type.caption, color: colors.muted, flexShrink: 1 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
  turns: { ...type.caption, textAlign: 'center' },
  busyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 52 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radii.large, paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 16, color: colors.text,
  },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  voiceRow: { alignItems: 'center', gap: space.sm },
  mic: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  micOn: { backgroundColor: colors.secondary },
  muted: { ...type.body, color: colors.muted },
  small: type.caption,
  headerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  headerBtnText: { color: colors.primary, fontWeight: '800', fontSize: 16 },
  summary: { padding: space.lg, gap: space.md },
  section: { gap: space.sm },
  sectionTitle: type.heading,
  mistake: { gap: 2, paddingVertical: space.xs },
  wrong: { color: colors.error, fontWeight: '700', textDecorationLine: 'line-through' },
  right: { color: colors.success, fontWeight: '800' },
  word: { gap: space.xs, paddingVertical: space.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  wordFr: { ...type.body, fontWeight: '800' },
  addBtn: { marginTop: 0 },
  expr: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
});
