import { openVoiceSettings, speakFrenchChecked } from '@/lib/tts';
import { FeedbackLink } from '@/components/FeedbackLink';
// CARTES EXPRESS: tarjetas de traducción rápida ES → FR, por voz continua, escritura o mixto.
// Lógica en src/lib/cartes (motor, validación, flujo de voz, selección y progreso), probada con node --test.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Href, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Alert, Animated, AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AccentBar, CardStack, MicIndicator } from '@/components/cartes/parts';
import { Chip, LevelSelector, ScreenHeader } from '@/components/kit';
import { Button, Card, ProgressBar } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { useI18n } from '@/i18n';
import { CARTES_BANK, CARD_CATEGORIES, type BankCard, type CardCategory } from '@/content/cartes-bank';
import { lessonForConcept } from '@/content/tenses';
import { findVerb } from '@/lib/conjugation/engine';
import { verbCards } from '@/lib/conjugation/practice';
import { resolveCard } from '@/lib/cartes/resolve';
import { seededShuffle } from '@/lib/cartes/select';
import { currentCardId, reduce, remaining, startSession, summarize, type SessionState, type SessionSummary } from '@/lib/cartes/engine';
import { pickCards, type AnswerMode, type CartesProgress, type Pool, type SessionSetup, emptyProgress, masteredCount } from '@/lib/cartes/select';
import { CONTINUOUS_STT_AVAILABLE, useContinuousSpeech } from '@/lib/cartes/speech';
import { flushVoiceMetrics, voiceMetrics } from '@/lib/cartes/voice-metrics-dev';
import { loadProgress, saveSession } from '@/lib/cartes/store';
import { recordStudy } from '@/lib/daily-goal';
import { recordActivity } from '@/lib/practice-xp';
import { validateAnswer, type ValidationResult } from '@/lib/cartes/validate';
import { initialVoiceFlow, latencyMs, voiceStep, type VoiceError, type VoiceFlowState } from '@/lib/cartes/voice-flow';
import { useReduceMotion } from '@/lib/motion';
import { blockSfxFor, playSound } from '@/lib/sound';
import { formatTime } from '@/lib/exercise-utils';
import type { Level } from '@/lib/types';

const NOTICE_KEY = 'ouioui:cartes:voice-notice:v1';
const COUNTS = [10, 20, 30, 50] as const;
const POOLS: Pool[] = ['due', 'new', 'learned', 'errors'];
const MODES: AnswerMode[] = ['voice', 'text', 'mixed'];

type Stage =
  | { name: 'setup' }
  | { name: 'play'; cards: BankCard[]; setup: SessionSetup; key: number }
  | { name: 'results'; summary: SessionSummary; setup: SessionSetup; latency: number | null; cardIds: string[] };

export default function CartesScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const { verb, concept } = useLocalSearchParams<{ verb?: string; concept?: string }>();
  const [stage, setStage] = useState<Stage>({ name: 'setup' });
  const [progress, setProgress] = useState<CartesProgress>(emptyProgress());

  const refresh = useCallback(() => { loadProgress(userId).then(setProgress); }, [userId]);
  useEffect(refresh, [refresh]);

  if (stage.name === 'play') {
    return (
      <Play key={stage.key} cards={stage.cards} setup={stage.setup} userId={userId}
        onDone={(summary, latency, cardIds) => { refresh(); setStage({ name: 'results', summary, setup: stage.setup, latency, cardIds }); }} />
    );
  }
  if (stage.name === 'results') {
    const { summary, setup } = stage;
    return (
      <Results summary={summary} latency={stage.latency}
        onRepeatErrors={() => {
          const cards = summary.needsReview.map((id) => resolveCard(id)).filter((c): c is BankCard => !!c);
          if (cards.length) setStage({ name: 'play', cards, setup: { ...setup, count: 10 }, key: Date.now() });
        }}
        onAgain={() => setStage({ name: 'setup' })} onHome={() => router.back()} />
    );
  }
  return <Setup verb={verb} concept={concept} progress={progress} onStart={(cards, setup) => setStage({ name: 'play', cards, setup, key: Date.now() })} t={t} />;
}

// ---------------------------------------------------------------------------------------------- preparación
function Setup({ verb, concept, progress, onStart, t }: { verb?: string; concept?: string; progress: CartesProgress; onStart: (cards: BankCard[], setup: SessionSetup) => void; t: ReturnType<typeof useI18n>['t'] }) {
  const { prefs } = useGame();
  const [level, setLevel] = useState<Level>(prefs.currentLevel ?? 'A2');
  const [category, setCategory] = useState<CardCategory | null>(null);
  const [count, setCount] = useState<SessionSetup['count']>(10);
  const [mode, setMode] = useState<AnswerMode>(CONTINUOUS_STT_AVAILABLE ? 'mixed' : 'text');
  const [pools, setPools] = useState<Pool[]>(['due', 'new', 'learned', 'errors']);

  const verbDef = verb ? findVerb(verb) : null;
  // «Practicar este concepto»: solo tarjetas del concepto (y de su familia), de cualquier nivel
  const conceptBank = useMemo(() => (concept ? CARTES_BANK.filter((c) => c.concept === concept || c.concept.split('.')[0] === concept.split('.')[0]).map((c) => ({ ...c, level })) : CARTES_BANK), [concept, level]);
  const setup: SessionSetup = { level, category, count, mode, pools };
  const available = useMemo(() => (verbDef ? verbCards(verbDef).length : pickCards(conceptBank, progress, { ...setup, count: 50 }, 1).length), [progress, level, category, pools, verbDef, conceptBank]); // eslint-disable-line react-hooks/exhaustive-deps
  const togglePool = (p: Pool) => setPools((cur) => (cur.includes(p) ? (cur.length > 1 ? cur.filter((x) => x !== p) : cur) : [...cur, p]));

  async function start() {
    let finalMode = mode;
    if (mode !== 'text' && CONTINUOUS_STT_AVAILABLE) {
      let seen: string | null = null;
      try { seen = await AsyncStorage.getItem(NOTICE_KEY); } catch { /* sin almacenamiento: se muestra el aviso */ }
      if (seen !== '1') {
        const ok = await new Promise<boolean>((resolve) => Alert.alert(t('preBeta.cartes.voiceNoticeTitle'), t('preBeta.cartes.voiceNotice'), [
          { text: t('preBeta.cartes.notNow'), style: 'cancel', onPress: () => resolve(false) },
          { text: t('preBeta.cartes.voiceStart'), onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) }));
        if (ok) AsyncStorage.setItem(NOTICE_KEY, '1').catch(() => {}); else finalMode = 'text';
      }
    }
    const seed = Date.now() & 0x7fffffff;
    const cards = verbDef
      ? seededShuffle(verbCards(verbDef) as BankCard[], seed).slice(0, count)
      : pickCards(conceptBank, progress, { ...setup, mode: finalMode, ...(concept ? { level, count } : {}) }, seed);
    if (cards.length) onStart(cards, { ...setup, mode: finalMode });
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('preBeta.cartes.title')} subtitle={t('preBeta.cartes.subtitle')} />
      <ScrollView contentContainerStyle={styles.content}>
        {verbDef ? <Text style={styles.label}>{t('preBeta.cartes.verbMode', { verb: verbDef.inf })}</Text> : (
          <>
            <Text style={styles.label}>{t('preBeta.cartes.setup.level')}</Text>
            <LevelSelector value={level} onChange={setLevel} />

            <Text style={styles.label}>{t('preBeta.cartes.setup.category')}</Text>
            <View style={styles.wrap}>
              <Chip label={t('preBeta.cartes.setup.allCategories')} selected={category === null} onPress={() => setCategory(null)} />
              {CARD_CATEGORIES.map((c) => (
                <Chip key={c} label={t(`preBeta.cartes.categories.${c}` as 'preBeta.cartes.categories.travail')} selected={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
          </>
        )}

        <Text style={styles.label}>{t('preBeta.cartes.setup.count')}</Text>
        <View style={styles.wrap}>
          {COUNTS.map((n) => <Chip key={n} label={String(n)} selected={count === n} onPress={() => setCount(n)} />)}
        </View>

        <Text style={styles.label}>{t('preBeta.cartes.setup.mode')}</Text>
        <View style={styles.wrap}>
          {MODES.map((m) => (
            <Chip key={m} label={t(`preBeta.cartes.modes.${m}` as 'preBeta.cartes.modes.voice')} selected={mode === m}
              disabled={m !== 'text' && !CONTINUOUS_STT_AVAILABLE} onPress={() => setMode(m)}
              icon={m === 'voice' ? 'microphone' : m === 'text' ? 'keyboard-outline' : 'swap-horizontal'} />
          ))}
        </View>
        {!CONTINUOUS_STT_AVAILABLE && <Text style={styles.muted}>{t('preBeta.cartes.voiceUnavailable')}</Text>}

        {!verbDef && (
          <>
            <Text style={styles.label}>{t('preBeta.cartes.setup.pools')}</Text>
            <View style={styles.wrap}>
              {POOLS.map((p) => <Chip key={p} label={t(`preBeta.cartes.pools.${p}` as 'preBeta.cartes.pools.new')} selected={pools.includes(p)} onPress={() => togglePool(p)} />)}
            </View>
          </>
        )}

        <Text style={styles.muted}>
          {available > 0 ? t('preBeta.cartes.setup.available', { n: available }) : t('preBeta.cartes.setup.noCards')}
        </Text>
        <Text style={styles.muted}>
          {t('preBeta.cartes.stats.mastered')}: {masteredCount(progress)} · {t('preBeta.cartes.stats.sessions')}: {progress.sessions.length}
        </Text>
        <Button title={t('preBeta.cartes.setup.start')} icon="play" onPress={start} disabled={available === 0} testID="cartes-start" />
        <FeedbackLink screen="cartes" />
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------- sesión
const freshFlow = (turn: number): VoiceFlowState => ({ ...initialVoiceFlow(turn), phase: 'listening' });

interface Feedback { tone: 'good' | 'warn' | 'bad'; text: string; speak?: string; lesson?: string }

function Play({ cards, setup, userId, onDone }: {
  cards: BankCard[]; setup: SessionSetup; userId: string;
  onDone: (summary: SessionSummary, latency: number | null, cardIds: string[]) => void;
}) {
  const { t } = useI18n();
  const { addXp } = useGame();
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const [s, dispatch] = useReducer(reduce, undefined, () => startSession(cards.map((c) => c.id), Date.now()));
  const sRef = useRef<SessionState>(s);
  useEffect(() => { sRef.current = s; });
  const [sessionId] = useState(() => `${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const settled = useRef(false);
  const latencies = useRef<number[]>([]);
  const lockedTurn = useRef(0);

  const voiceCapable = CONTINUOUS_STT_AVAILABLE && setup.mode !== 'text';
  const [inputMode, setInputMode] = useState<'voice' | 'text'>(voiceCapable ? 'voice' : 'text');
  const [typedState, setTypedState] = useState({ turn: s.turn, value: '' });
  const typed = typedState.turn === s.turn ? typedState.value : '';
  const setTyped = (f: string | ((v: string) => string)) => setTypedState((cur) => {
    const base = cur.turn === sRef.current.turn ? cur.value : '';
    return { turn: sRef.current.turn, value: typeof f === 'function' ? f(base) : f };
  });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [micError, setMicError] = useState<VoiceError | null>(null);
  const [flowState, setFlowState] = useState<VoiceFlowState>(() => initialVoiceFlow(s.turn));
  // Un estado de voz de un turno anterior se considera vacío: nada de la tarjeta previa llega a la siguiente
  const flow = flowState.turn === s.turn ? flowState : freshFlow(s.turn);
  const flowRef = useRef(flowState);
  const setFlow = (f: VoiceFlowState) => { flowRef.current = f; setFlowState(f); };
  const currentFlow = () => (flowRef.current.turn === sRef.current.turn ? flowRef.current : freshFlow(sRef.current.turn));
  const [ttsBusy, setTtsBusy] = useState(false);
  const [anim] = useState(() => new Animated.Value(1));
  const inputRef = useRef<TextInput>(null);

  const cardId = currentCardId(s);
  const card = cardId ? byId.get(cardId) ?? null : null;
  const spec = card ? { fr: card.fr, alternatives: card.alternatives, kind: card.kind } : null;

  // El micrófono SOLO está abierto con la sesión activa, en voz, en esta pantalla, con la app al frente y sin TTS sonando.
  const micOn = voiceCapable && inputMode === 'voice' && s.status === 'active' && focused && appActive && !ttsBusy && !micError;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setAppActive(st === 'active'));
    return () => sub.remove();
  }, []);

  // Tarjeta nueva: limpia texto, estado de voz y anima la entrada
  useEffect(() => {
    if (reduceMotion) anim.setValue(1); else { anim.setValue(0); Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 8 }).start(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.turn]);

  // Los avisos no bloquean: se apagan solos
  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setFeedback(null), feedback.tone === 'bad' ? 3200 : 1800);
    return () => clearTimeout(id);
  }, [feedback]);

  const finalize = useCallback((state: SessionState) => {
    if (settled.current) return null;
    settled.current = true;
    flushVoiceMetrics('session_end'); // solo desarrollo: resumen de latencias (números, sin textos)
    voiceMetrics.reset();
    const sum = summarize(state, state.endedAt ?? Date.now());
    saveSession(userId, {
      sessionId, now: Date.now(), setup: { level: setup.level, mode: setup.mode }, completed: sum.completed,
      total: sum.total, passed: sum.passed, attempts: sum.attempts, firstTryCorrect: sum.firstTryCorrect, seconds: sum.activeSeconds,
      cards: Object.fromEntries(Object.entries(state.stats).map(([id, c]) => [id, { passed: c.passed, failures: c.failures }])),
    }).then(async ({ counted }) => {
      // XP y logros los decide el servidor (valor fijo, tope diario, una vez por sesión); sin conexión queda en cola
      if (!counted) return;
      if (sum.completed) recordStudy(userId, 0, 1).catch(() => {}); // cuenta como una actividad del día
      const passedIds = Object.entries(state.stats).filter(([, c]) => c.passed).map(([id]) => id);
      const reward = await recordActivity(userId, 'cartes_session', sessionId, { passed: sum.passed, completed: sum.completed }, passedIds);
      if (reward && reward.xp > 0) addXp(reward.xp);
    }).catch(() => {});
    return sum;
  }, [userId, sessionId, setup.level, setup.mode, addXp]);

  // Fin de sesión (completada o terminada antes): guardar una sola vez y mostrar resultados
  useEffect(() => {
    if (s.status !== 'completed' && s.status !== 'ended_early') return;
    const sum = finalize(s);
    if (!sum) return;
    const l = latencies.current;
    onDone(sum, l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null, Object.keys(s.stats));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.status]);

  // Salir de la pantalla en mitad de la sesión: se guarda el progreso parcial, sin marcarla completada
  useEffect(() => () => {
    Speech.stop();
    const st = sRef.current;
    if (!settled.current && (st.status === 'active' || st.status === 'paused')) finalize(reduce(st, { type: 'end_early', now: Date.now() }));
  }, [finalize]);

  const applyAnswer = useCallback((res: ValidationResult, given: string, latency: number | null) => {
    const st = sRef.current;
    const id = currentCardId(st);
    const c = id ? byId.get(id) : null;
    if (!id || !c) return;
    if (res.verdict === 'near') { setFeedback({ tone: 'warn', text: t('preBeta.cartes.feedback.near') }); playSound('incorrect'); return; }
    if (res.verdict === 'uncertain') { setFeedback({ tone: 'warn', text: t('preBeta.cartes.feedback.uncertain', { text: given }) }); return; }
    if (lockedTurn.current === st.turn) return; // evento duplicado del mismo turno
    lockedTurn.current = st.turn;
    if (latency != null) latencies.current.push(latency);
    dispatch({ type: 'answer', cardId: id, turn: st.turn, verdict: res.verdict });
    voiceMetrics.mark('card_removed', st.turn);
    if (res.accepted) {
      playSound('correct');
      const text = res.note === 'variant' ? t('preBeta.cartes.feedback.variant', { answer: c.fr })
        : res.note === 'accent' ? t('preBeta.cartes.feedback.accent', { answer: c.fr })
        : res.note === 'article' ? t('preBeta.cartes.feedback.article', { answer: c.fr })
        : t('preBeta.cartes.feedback.correct');
      setFeedback({ tone: res.note ? 'warn' : 'good', text });
    } else {
      playSound('incorrect');
      setFeedback({ tone: 'bad', text: t('preBeta.cartes.feedback.incorrect', { answer: c.fr }), speak: c.fr, lesson: lessonForConcept(c.concept)?.id });
    }
  }, [byId, t]);

  // Voz continua
  const onSpeech = useCallback((r: { hypotheses: { transcript: string; confidence: number | null }[]; isFinal: boolean }, key: number) => {
    const st = sRef.current;
    const id = currentCardId(st);
    const c = id ? byId.get(id) : null;
    if (!c || key !== st.turn) return; // escucha de otra tarjeta
    const sp = { fr: c.fr, alternatives: c.alternatives, kind: c.kind };
    const now = Date.now();
    const out = voiceStep(currentFlow(), { type: 'result', turn: key, hypotheses: r.hypotheses, isFinal: r.isFinal, now }, sp);
    setFlow(out.state);
    if (out.submit) voiceMetrics.mark('validated', key);
    if (out.submit) applyAnswer(out.submit.result, out.submit.transcript, latencyMs(out.state.firstResultAt, now));
    else if (out.state.phase === 'uncertain') setFeedback({ tone: 'warn', text: t('preBeta.cartes.feedback.uncertain', { text: out.state.transcript }) });
  }, [byId, applyAnswer, t]);

  // Marca (solo desarrollo) del instante en que la tarjeta nueva ya está en pantalla
  useEffect(() => { voiceMetrics.mark('next_card_shown', s.turn); }, [s.turn]);

  useContinuousSpeech({
    active: micOn,
    resetKey: s.turn,
    onResult: onSpeech,
    onError: (e, key) => {
      if (key !== sRef.current.turn) return;
      if (e === 'not-allowed' || e === 'service-not-allowed' || e === 'unavailable') setMicError(e);
      else if (e !== 'no-speech') setFeedback({ tone: 'warn', text: t(`preBeta.cartes.errors.${e}` as 'preBeta.cartes.errors.unknown') });
    },
  });

  function submitText() {
    if (!spec || !typed.trim() || s.status !== 'active') return;
    applyAnswer(validateAnswer(typed, spec, { source: 'text' }), typed, null);
  }

  function pause() {
    if (s.status === 'active') { dispatch({ type: 'pause', now: Date.now() }); Speech.stop(); } else dispatch({ type: 'resume', now: Date.now() });
  }

  function endEarly() {
    Alert.alert(t('preBeta.cartes.endTitle'), t('preBeta.cartes.endBody'), [
      { text: t('preBeta.cartes.keepGoing'), style: 'cancel' },
      { text: t('preBeta.cartes.endConfirm'), style: 'destructive', onPress: () => dispatch({ type: 'end_early', now: Date.now() }) },
    ]);
  }

  function skip() {
    if (!card || s.status !== 'active' || lockedTurn.current === s.turn) return;
    lockedTurn.current = s.turn;
    dispatch({ type: 'skip', cardId: card.id, turn: s.turn });
    setFeedback({ tone: 'bad', text: t('preBeta.cartes.feedback.incorrect', { answer: card.fr }), speak: card.fr, lesson: lessonForConcept(card.concept)?.id });
    playSound('incorrect');
  }

  function listen(text: string) {
    blockSfxFor(2500);
    setTtsBusy(true);
    speakFrenchChecked(text, { rate: 0.9, onDone: () => setTtsBusy(false), onStopped: () => setTtsBusy(false), onError: () => setTtsBusy(false) }).then((r) => {
      if (r !== 'missing') return;
      setTtsBusy(false);
      Alert.alert(t('preBeta.listen.noVoiceTitle'), t('preBeta.listen.noVoiceBody'), [{ text: t('preBeta.listen.noVoiceSettings'), onPress: openVoiceSettings }, { text: t('common.cancel'), style: 'cancel' }]);
    });
  }

  const left = remaining(s);
  const done = s.total - left;
  const tone = feedback ? (feedback.tone === 'good' ? colors.success : feedback.tone === 'warn' ? colors.warning : colors.error) : colors.muted;

  return (
    <View style={styles.screen}>
      <ScreenHeader compact title={t('preBeta.cartes.title')}
        subtitle={t('preBeta.cartes.remaining', { count: left })}
        right={<Button title={t('preBeta.cartes.end')} variant="ghost" onPress={endEarly} />} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View accessibilityLabel={t('preBeta.cartes.progressA11y', { done, total: s.total })}>
          <ProgressBar value={s.total ? done / s.total : 0} color={colors.success} />
        </View>

        {s.status === 'paused' ? (
          <Card style={styles.paused}>
            <MaterialCommunityIcons name="pause-circle-outline" size={48} color={colors.muted} />
            <Text style={styles.muted}>{t('preBeta.cartes.paused')}</Text>
            <MicIndicator phase="paused" on={false} />
          </Card>
        ) : card ? (
          <CardStack remaining={left} anim={anim}>
            <Text style={styles.hint}>{card.hint === 'conjugate' ? t('preBeta.cartes.conjugateThis') : t('preBeta.cartes.translateThis')}</Text>
            <Text style={styles.prompt} accessibilityRole="header">{card.es}</Text>
          </CardStack>
        ) : null}

        {feedback && (
          <View style={[styles.feedback, { borderColor: tone }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
            <Text style={[styles.feedbackText, { color: tone }]}>{feedback.text}</Text>
            {feedback.lesson ? (
              <Pressable onPress={() => router.push({ pathname: '/tenses/[id]', params: { id: feedback.lesson! } } as unknown as Href)} hitSlop={8}
                accessibilityRole="link" accessibilityLabel={t('preBeta.cartes.seeLesson')}>
                <MaterialCommunityIcons name="book-open-variant" size={24} color={colors.primary} />
              </Pressable>
            ) : null}
            {feedback.speak ? (
              <Pressable onPress={() => listen(feedback.speak!)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('preBeta.cartes.listen')}>
                <MaterialCommunityIcons name="volume-high" size={24} color={colors.primary} />
              </Pressable>
            ) : null}
          </View>
        )}

        {s.status === 'active' && inputMode === 'voice' && (
          <View style={{ gap: 8 }}>
            <MicIndicator phase={micError ? 'error' : flow.phase} on={micOn} />
            {flow.transcript ? <Text style={styles.transcript}>{t('preBeta.cartes.heard', { text: flow.transcript })}</Text> : null}
            {micError ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.muted}>{t(`preBeta.cartes.errors.${micError}` as 'preBeta.cartes.errors.unknown')}</Text>
                <Button title={t('preBeta.cartes.useText')} variant="secondary" onPress={() => { setMicError(null); setInputMode('text'); }} />
              </View>
            ) : null}
          </View>
        )}

        {s.status === 'active' && inputMode === 'text' && (
          <View style={{ gap: 10 }}>
            <TextInput ref={inputRef} value={typed} onChangeText={setTyped} placeholder={t('preBeta.cartes.typePlaceholder')}
              placeholderTextColor={colors.muted} style={styles.input} autoCapitalize="none" autoCorrect={false} spellCheck={false}
              returnKeyType="done" onSubmitEditing={submitText} accessibilityLabel={t('preBeta.cartes.typePlaceholder')} testID="cartes-input" />
            <AccentBar onPick={(ch) => setTyped((v) => v + ch)} />
            <Button title={t('preBeta.cartes.check')} icon="check" onPress={submitText} disabled={!typed.trim()} testID="cartes-check" />
          </View>
        )}

        <View style={styles.actions}>
          {voiceCapable && setup.mode === 'mixed' && s.status === 'active' && (
            <Button variant="secondary" icon={inputMode === 'voice' ? 'keyboard-outline' : 'microphone'}
              title={inputMode === 'voice' ? t('preBeta.cartes.switchToText') : t('preBeta.cartes.switchToVoice')}
              onPress={() => { setMicError(null); setInputMode((m) => (m === 'voice' ? 'text' : 'voice')); }} style={styles.actionBtn} />
          )}
          {s.status === 'active' && card && <Button variant="ghost" title={t('preBeta.cartes.skip')} onPress={skip} style={styles.actionBtn} />}
          <Button variant="ghost" icon={s.status === 'paused' ? 'play' : 'pause'} title={s.status === 'paused' ? t('preBeta.cartes.resume') : t('preBeta.cartes.pause')}
            onPress={pause} style={styles.actionBtn} />
        </View>
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------- resultados
function Results({ summary, latency, onRepeatErrors, onAgain, onHome }: {
  summary: SessionSummary; latency: number | null; onRepeatErrors: () => void; onAgain: () => void; onHome: () => void;
}) {
  const { t } = useI18n();
  const rows: [string, string][] = [
    [t('preBeta.cartes.results.passed'), `${summary.passed}/${summary.total}`],
    [t('preBeta.cartes.results.attempts'), String(summary.attempts)],
    [t('preBeta.cartes.results.firstTry'), String(summary.firstTryCorrect)],
    [t('preBeta.cartes.results.accuracy'), `${summary.accuracy} %`],
    [t('preBeta.cartes.results.time'), formatTime(summary.activeSeconds)],
  ];
  return (
    <View style={styles.screen}>
      <ScreenHeader title={summary.completed ? t('preBeta.cartes.results.title') : t('preBeta.cartes.results.titleEarly')} />
      <ScrollView contentContainerStyle={styles.content}>
        <Card style={{ gap: 10 }}>
          {rows.map(([k, v]) => (
            <View key={k} style={styles.row}><Text style={styles.rowLabel}>{k}</Text><Text style={styles.rowValue}>{v}</Text></View>
          ))}
          {latency != null && <Text style={styles.muted}>{t('preBeta.cartes.results.latency', { ms: latency })}</Text>}
        </Card>
        <Card style={{ gap: 6 }}>
          <Text style={styles.label}>{t('preBeta.cartes.results.review')}</Text>
          {summary.needsReview.length === 0 ? <Text style={styles.muted}>{t('preBeta.cartes.results.none')}</Text> : summary.needsReview.map((id) => {
            const c = resolveCard(id);
            return c ? <Text key={id} style={styles.reviewItem}>{c.es} → {c.fr}</Text> : null;
          })}
        </Card>
        {summary.needsReview.length > 0 && <Button title={t('preBeta.cartes.results.repeatErrors')} icon="restart" onPress={onRepeatErrors} />}
        <Button title={t('preBeta.cartes.results.again')} variant="secondary" onPress={onAgain} />
        <Button title={t('preBeta.cartes.results.home')} variant="ghost" onPress={onHome} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  label: { fontWeight: '900', color: colors.text, fontSize: 15 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { color: colors.muted, lineHeight: 20 },
  hint: { color: colors.muted, fontWeight: '700' },
  prompt: { color: colors.text, fontWeight: '900', fontSize: 26, textAlign: 'center', lineHeight: 34 },
  paused: { alignItems: 'center', gap: 10, padding: 24 },
  feedback: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderRadius: 16, padding: 12, backgroundColor: colors.card },
  feedbackText: { flex: 1, fontWeight: '800', lineHeight: 20 },
  transcript: { color: colors.text, textAlign: 'center', fontStyle: 'italic' },
  input: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.border, padding: 14, fontSize: 18, color: colors.text, minHeight: 56 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  actionBtn: { flexGrow: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLabel: { color: colors.muted, fontWeight: '700' },
  rowValue: { color: colors.text, fontWeight: '900', fontSize: 18 },
  reviewItem: { color: colors.text, lineHeight: 22 },
});
