// Sesión de ejercicios (2–5 min): un nodo de la ruta, la práctica libre de un tema
// o «Recuperar vidas». Flujo: cargar → responder → comprobar (servidor) → feedback → … → resultado.
// En la ruta "competitiva" (nodo aún no completado) cada fallo cuesta 1 vida (lo decide el servidor).
// v9: también el test de nivel (?diagnostic=1) y «Corregir mis errores» (?corrective=writing|speaking&ref=…).
// v10: pruebas de comprensión del DELF (?delf=<intento>&part=listening|reading). En el examen blanco el servidor
// no devuelve el feedback: aquí solo se confirma que la respuesta está guardada, hay cuenta atrás y no hay pistas.
// Tras un fallo en práctica/repaso el servidor puede añadir un replay (otro ejercicio del mismo concepto) al final.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Animated, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseView } from '@/components/exercises/ExerciseView';
import { OutOfHearts } from '@/components/game/OutOfHearts';
import { ReportSheet } from '@/components/ReportSheet';
import { FeedbackPanel } from '@/components/exercises/FeedbackPanel';
import { UsefulVocab } from '@/components/UsefulVocab';
import { useKeyboardHeight } from '@/components/KeyboardAware';
import { Mascot } from '@/components/Mascot';
import { Button, ProgressBar } from '@/components/ui';
import { PASS_PERCENT } from '@/constants/learning';
import { colors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { finishSession, startHeartRecovery, startNodeSession, startTopicPractice, submitAnswer } from '@/lib/learning';
import { ensureFreshPractice } from '@/lib/study';
import { gameErrorMessage } from '@/lib/game-format';
import type { AnswerFeedback, AnswerPayload, SessionResult, SessionStart } from '@/lib/types';
import { userMessage } from '@/lib/errors';
import { track } from '@/lib/analytics';
import { useI18n } from '@/i18n';
import { playSequence, playSound } from '@/lib/sound';
import { getSessionSummary, startCorrectiveSession, startDiagnostic, startReviewSession, type SessionSummary } from '@/lib/progress';
import { openReviewSection, reviewSectionTitle } from '@/components/progress/ReviewPlanCard';
import { startContentSession, startMissionStep } from '@/lib/experiences';
import { finishDelfPart, startDelfPart, type DelfSessionStart } from '@/lib/delf-api';

/** Ejercicios con un texto o audio del que sacar vocabulario útil. */
const VOCAB_TYPES = ['LISTEN_MULTIPLE_CHOICE', 'LISTEN_TRANSCRIBE', 'DICTATION', 'READING_COMPREHENSION'];

export default function SessionScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{
    nodeId?: string; topicId?: string; title?: string; mode?: string; review?: string; key?: string; mission?: string; step?: string; content?: string;
    diagnostic?: string; corrective?: string; ref?: string; delf?: string; part?: string;
  }>();
  const nodeId = params.nodeId ? Number(params.nodeId) : null;
  const topicId = params.topicId ? Number(params.topicId) : null;
  const recovery = params.mode === 'recovery';
  // Repaso del Review Engine: un concepto del Carnet d'erreurs, comprensión oral o una competencia
  const review = params.review === 'concept' || params.review === 'listening' || params.review === 'skill' ? params.review : null;
  const reviewKey = params.key ?? undefined;
  // Paso de ejercicios de una misión o preguntas de un contenido de Français réel
  const missionId = params.mission ? Number(params.mission) : null;
  const missionStep = params.step ? Number(params.step) : null;
  const contentId = params.content ? Number(params.content) : null;
  // Test de nivel y «Corregir mis errores» (tras Écrire o Parler)
  const diagnostic = params.diagnostic === '1';
  const corrective = params.corrective === 'writing' || params.corrective === 'speaking' || params.corrective === 'carnet' ? params.corrective : null;
  const correctiveRef = params.ref ?? null;
  const delfAttempt = params.delf ?? null;
  // Tipo de sesión para las estadísticas anónimas (sin ids ni contenido)
  const kind = recovery ? 'recovery' : delfAttempt ? 'delf' : diagnostic ? 'diagnostic' : corrective ? 'corrective'
    : review ? review : missionId !== null ? 'mission' : contentId !== null ? 'content' : nodeId ? 'node' : 'topic';
  const delfPart = params.part === 'listening' || params.part === 'reading' ? params.part : null;
  const { applySessionResult, refresh, refreshGame, game } = useGame();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const scrollRef = useRef<ScrollView>(null);

  const [session, setSession] = useState<SessionStart | null>(null);
  const [index, setIndex] = useState(0);
  const [payload, setPayload] = useState<AnswerPayload | null>(null);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [stats, setStats] = useState({ correct: 0, xp: 0 });
  const [result, setResult] = useState<SessionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noHearts, setNoHearts] = useState(false);
  const [hearts, setHearts] = useState<number | null>(null);
  const [reporting, setReporting] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  // Para «lesson_abandoned» al salir sin terminar (el desmontaje no ve el estado actual)
  const progressRef = useRef<{ total: number; answered: number; open: boolean }>({ total: 0, answered: 0, open: false });

  // Pide la sesión al servidor según el origen (async puro, sin tocar el estado)
  const fetchSession = useCallback(async (): Promise<SessionStart | null> => {
    if (recovery) return startHeartRecovery();
    if (delfAttempt && delfPart) return startDelfPart(delfAttempt, delfPart);
    if (diagnostic) return startDiagnostic();
    if (corrective && correctiveRef) return startCorrectiveSession(corrective, correctiveRef);
    if (review) return startReviewSession(review, reviewKey);
    if (missionId !== null && missionStep !== null) return startMissionStep(missionId, missionStep);
    if (contentId !== null) return startContentSession(contentId);
    if (nodeId) return startNodeSession(nodeId);
    if (topicId) return startTopicPractice(topicId);
    return null;
  }, [nodeId, topicId, recovery, review, reviewKey, missionId, missionStep, contentId, diagnostic, corrective, correctiveRef, delfAttempt, delfPart]);

  // Aplica la sesión recibida (o el error) al estado de la pantalla
  const applySession = useCallback((s: SessionStart | null) => {
    if (!s) return setError(t('session.nothingToPractice'));
    setHearts(s.competitive ? (s.hearts ?? null) : null);
    // Sesión reanudada: se sigue por el primer ejercicio sin responder
    if (s.resumed && s.answered?.length) {
      const done = s.answered.length;
      const right = s.answered.filter((a) => a.correct).length;
      setIndex(Math.min(done, s.exercises.length - 1));
      setStats({ correct: right, xp: right * s.xp_per_correct });
    }
    setSession(s);
    progressRef.current = { total: s.exercises.length, answered: s.answered?.length ?? 0, open: kind !== 'delf' };
    if (review) track('review_started', { kind: review });
    else track('lesson_started', { kind });
  }, [t, review, kind]);

  const applyStartError = useCallback((e: unknown) => {
    const msg = (e as Error).message;
    if (msg === 'NO_HEARTS') {
      refreshGame();
      setNoHearts(true);
    } else if (msg === 'RECOVERY_LIMIT') {
      setError(gameErrorMessage(msg));
    } else if (msg === 'NO_CORRECTIVE') {
      setError(t('loop.corrective.none'));
    } else if (msg === 'DELF_PART_DONE') {
      router.back();
    } else {
      setError(userMessage(e, 'startSession'));
    }
  }, [refreshGame, t]);

  // Reintentar / practicar otra vez: estado limpio y sesión nueva
  const start = useCallback(() => {
    setSession(null);
    setResult(null);
    setError(null);
    setIndex(0);
    setPayload(null);
    setFeedback(null);
    setStats({ correct: 0, xp: 0 });
    setNoHearts(false);
    setSummary(null);
    return fetchSession().then(applySession, applyStartError);
  }, [fetchSession, applySession, applyStartError]);

  // Salir con la sesión a medias = abandonada (solo cuántas respondió, nada de contenido)
  useEffect(() => () => {
    const p = progressRef.current;
    if (p.open) track('lesson_abandoned', { kind, answered: p.answered, total: p.total });
  }, [kind]);

  // Al abrir la pantalla el estado ya está limpio: solo se pide la sesión
  useEffect(() => {
    fetchSession().then(applySession, applyStartError);
  }, [fetchSession, applySession, applyStartError]);

  const inProgress = !!session && !result;
  // DELF: examen blanco (sin feedback) y tiempo restante, calculado desde el límite del servidor
  const delfInfo = (session as DelfSessionStart | null)?.delf ?? null;
  const mock = delfInfo?.mode === 'mock';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!delfInfo?.deadline) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [delfInfo?.deadline]);
  const secondsLeft = delfInfo?.deadline ? Math.max(0, Math.round((new Date(delfInfo.deadline).getTime() - now) / 1000)) : null;
  const closingDelf = useRef(false);
  const closeDelfPart = useCallback(async (timeUp: boolean) => {
    if (!delfAttempt || !delfPart || closingDelf.current) return;
    closingDelf.current = true;
    try {
      await finishDelfPart(delfAttempt, delfPart);
    } catch {
      // si falla, la parte queda abierta y se cierra al terminar el intento
    }
    if (timeUp) Alert.alert(t('usage.delf.parts.' + delfPart as 'usage.delf.parts.listening'), t('usage.delf.timeUp'));
    router.back();
  }, [delfAttempt, delfPart, t]);
  useEffect(() => {
    if (secondsLeft === 0 && mock) closeDelfPart(true);
  }, [secondsLeft, mock, closeDelfPart]);

  // Salir a mitad pide confirmación (botón ✕ y botón atrás de Android)
  const confirmExit = useCallback(() => {
    if (!inProgress || index === 0) return router.back();
    // Examen blanco: salir no pausa el reloj (lo lleva el servidor)
    Alert.alert(t('session.exitTitle'), mock ? t('usage.delf.v2.clockNote') : t('session.exitBody'), [
      { text: t('session.keepPracticing'), style: 'cancel' },
      { text: t('session.exit'), style: 'destructive', onPress: () => router.back() },
    ]);
  }, [inProgress, index, mock, t]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        confirmExit();
        return true;
      });
      return () => sub.remove();
    }, [confirmExit]),
  );

  // Con el teclado abierto, mantiene a la vista el campo de respuesta
  useEffect(() => {
    if (keyboard > 0) setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  }, [keyboard]);

  async function check() {
    if (!session || !payload || busy) return;
    Keyboard.dismiss(); // deja ver el feedback completo
    setBusy(true);
    try {
      const fb = await submitAnswer(session.session_id, session.exercises[index].id, payload);
      setFeedback(fb);
      progressRef.current.answered += 1;
      // El feedback también es visual y textual: el sonido nunca es la única señal
      playSound(fb.heart_lost ? 'life_lost' : fb.correct ? 'correct' : 'incorrect');
      if (session.competitive && typeof fb.hearts === 'number') setHearts(fb.hearts);
      if (fb.heart_lost) refreshGame();
      setStats((s) => ({ correct: s.correct + (fb.correct ? 1 : 0), xp: s.xp + fb.xp }));
      // Replay: el servidor ya lo añadió a la sesión; aquí solo se pone al final de la lista
      const replay = fb.replay;
      if (replay) {
        setSession((s) => (s && !s.exercises.some((e) => e.id === replay.id) ? { ...s, exercises: [...s.exercises, replay] } : s));
      }
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (e) {
      Alert.alert(t('session.checkFailed'), userMessage(e, 'checkAnswer'));
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (!session || busy) return;
    // Sin vidas a mitad de la ruta: se corta la sesión (lo respondido queda guardado)
    if (feedback?.out_of_hearts) {
      setNoHearts(true);
      return;
    }
    if (index < session.exercises.length - 1) {
      setIndex((i) => i + 1);
      setPayload(null);
      setFeedback(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    // DELF: la parte se cierra en el servidor y se vuelve al examen (el resultado se ve allí)
    if (delfAttempt && delfPart) {
      setBusy(true);
      await closeDelfPart(false);
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const streakBefore = game?.streak ?? 0;
      const res = await finishSession(session.session_id);
      applySessionResult(res);
      progressRef.current.open = false;
      if (review) track('review_completed', { total: res.total, correct: res.correct });
      else track('lesson_completed', { kind, total: res.total, correct: res.correct });
      // Test de nivel: el resultado tiene su propia pantalla (no cambia nada sin confirmación)
      if (diagnostic) {
        refresh().catch(() => {});
        router.replace({ pathname: '/diagnostic/result', params: { session: session.session_id } });
        return;
      }
      // Resumen con datos reales (conceptos mejorados, a repasar y siguiente paso); si falla, el resultado basta
      getSessionSummary(session.session_id).then(setSummary, () => {});
      playSequence([
        res.perfect ? 'perfect' : res.passed ? 'lesson_complete' : null,
        res.passed && session.competitive && !!res.next_node_id && 'node_unlock',
        (res.game?.streak ?? 0) > streakBefore && 'streak',
        (res.gems_earned ?? 0) > 0 && 'gem_reward',
        res.heart_recovered && 'life_recovered',
      ]);
      refresh().catch(() => {}); // sincroniza progreso de lecciones clásicas e insignias
      setResult(res);
    } catch (e) {
      Alert.alert(t('session.saveFailed'), userMessage(e, 'saveResult'));
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------ vistas
  if (noHearts) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <OutOfHearts onRecovered={() => { if (nodeId) start(); }} />
        </ScrollView>
      </View>
    );
  }

  if (error) {
    return (
      <Centered>
        <Mascot mood="oops" message={t('session.oops')} />
        <Text style={styles.errorText}>{error}</Text>
        <Button title={t('common.retry')} onPress={start} icon="refresh" />
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }

  if (!session) {
    return (
      <Centered>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loading}>{t('session.preparing')}</Text>
      </Centered>
    );
  }

  if (result) {
    return (
      <ResultView
        result={result}
        summary={summary}
        xpPerCorrect={session.xp_per_correct}
        onRetry={start}
        onPracticeMore={topicId ? async () => {
          const { generated, notice } = await ensureFreshPractice(topicId);
          if (notice) Alert.alert(t('session.practiceMore'), notice);
          else if (generated > 0) Alert.alert(t('session.practiceMore'), t('session.practiceMoreNew', { count: generated }));
          await start();
        } : undefined}
      />
    );
  }

  const total = session.exercises.length;
  const exercise = session.exercises[index];
  const isLast = index === total - 1;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />

      {/* Barra superior: salir, progreso y XP de la sesión */}
      <View style={styles.topBar}>
        <Pressable onPress={confirmExit} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel={t('session.exitA11y')}>
          <MaterialCommunityIcons name="close" size={26} color={colors.muted} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <ProgressBar value={(index + (feedback ? 1 : 0)) / total} color={colors.success} height={12} />
        </View>
        <Pressable onPress={() => setReporting(true)} hitSlop={8} style={styles.close} accessibilityRole="button"
          accessibilityLabel={t('session.reportA11y')}>
          <MaterialCommunityIcons name="dots-horizontal" size={24} color={colors.muted} />
        </Pressable>
        {secondsLeft !== null ? (
          <Text style={[styles.xpChip, secondsLeft < 60 && { backgroundColor: colors.errorBg, color: colors.error }]}
            accessibilityLabel={t('usage.delf.timeLeft', { time: `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` })}>
            ⏱ {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
          </Text>
        ) : diagnostic || delfInfo ? (
          <Text style={styles.xpChip}>{index + 1}/{total}</Text>
        ) : hearts !== null ? (
          <Text style={styles.heartsChip} accessibilityLabel={t('game.a11yHearts', { count: hearts })}>❤️ {hearts}</Text>
        ) : (
          <Text style={styles.xpChip} accessibilityLabel={t('session.xpA11y', { count: stats.xp })}>
            {stats.xp} XP
          </Text>
        )}
      </View>
      {(params.title || diagnostic || corrective || delfPart) && (
        <Text style={styles.title} numberOfLines={2}>
          {params.title ?? (delfPart ? `${mock ? t('usage.delf.mock') : t('usage.delf.training')} · ${t(`usage.delf.parts.${delfPart}`)}`
            : diagnostic ? t('loop.diagnostic.title') : t('loop.corrective.title'))}
        </Text>
      )}

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <ExerciseView
          key={exercise.id}
          exercise={exercise}
          feedback={feedback}
          onAnswerChange={setPayload}
          onInputFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300)}
          hints={!mock}
        />
        {/* Escucha progresiva: última etapa «Vocabulaire utile» (también en lectura) */}
        {feedback && !mock && VOCAB_TYPES.includes(exercise.type) && <UsefulVocab key={exercise.id} exerciseId={exercise.id} />}
      </ScrollView>

      <ReportSheet visible={reporting} target={{ type: 'exercise', id: exercise.id }} onClose={() => setReporting(false)} />

      {/* Pie fijo: se coloca encima del teclado */}
      <View style={[styles.footer, { paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 12 }]}>
        {feedback && mock ? (
          // Examen blanco: sin corrección hasta el final (el servidor no la devuelve)
          <View style={styles.recorded} accessibilityLiveRegion="polite">
            <Text style={styles.recordedTitle}>✓ {t('usage.delf.recorded')}</Text>
            <Text style={styles.note}>{t('usage.delf.recordedHint')}</Text>
            <Button title={isLast ? t('usage.delf.finish') : t('common.continue')} onPress={next} loading={busy} />
          </View>
        ) : feedback ? (
          <FeedbackPanel
            exerciseType={exercise.type}
            exerciseId={exercise.id}
            feedback={feedback}
            onContinue={next}
            continueLabel={isLast ? t('session.seeResult') : t('common.continue')}
            exampleAnswer={exercise.type === 'WRITING_SHORT'}
            given={payload && 'text' in payload ? payload.text : null}
            loading={busy}
          />
        ) : (
          <Button title={t('session.check')} onPress={check} disabled={!payload} loading={busy} />
        )}
      </View>
    </View>
  );
}

// ------------------------------------------------------------ resultado
function ResultView({ result, summary, xpPerCorrect, onRetry, onPracticeMore }: {
  result: SessionResult;
  summary: SessionSummary | null;
  xpPerCorrect: number;
  onRetry: () => void;
  onPracticeMore?: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [preparing, setPreparing] = useState(false);
  const insets = useSafeAreaInsets();
  const xp = useCountUp(result.xp_awarded);
  const pct = Math.round((100 * result.correct) / Math.max(result.total, 1));

  const mood = result.perfect ? 'cheer' : result.passed ? 'happy' : 'oops';
  const title = result.perfect ? t('session.result.perfect') : result.passed ? t('session.result.passed') : t('session.result.failed');
  const message = result.perfect
    ? t('session.result.perfectMsg')
    : result.passed
      ? t('session.result.passedMsg')
      : t('session.result.failedMsg', { pct: String(PASS_PERCENT) });

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={styles.result}>
        <Mascot mood={mood} size={120} message={message} />
        <Text style={styles.resultTitle}>{title}</Text>

        {result.heart_recovered && (
          <Text style={styles.reward} accessibilityLiveRegion="polite">{t('session.result.heartRecovered')}</Text>
        )}
        {result.kind === 'heart_recovery' && !result.heart_recovered && (
          <Text style={styles.note}>{t('session.result.recoveryFailed')}</Text>
        )}
        {(result.gems_earned ?? 0) > 0 && (
          <Text style={styles.reward} accessibilityLiveRegion="polite">{t('session.result.gems', { count: result.gems_earned ?? 0 })}</Text>
        )}

        <View style={styles.statsRow}>
          <Stat label={t('session.result.correct')} value={`${result.correct}/${result.total}`} color={colors.success} />
          <Stat label={t('session.result.xp')} value={`+${xp}`} color={colors.gold} />
          <Stat label={t('session.result.accuracy')} value={`${pct} %`} color={colors.primary} />
        </View>

        {result.status && (
          <View style={styles.mastery}>
            <Text style={styles.masteryLabel}>{t('session.result.mastery', { value: String(result.mastery) })}</Text>
            <ProgressBar value={result.mastery / 100} color={colors.primary} />
          </View>
        )}

        {result.xp_awarded === 0 && xpPerCorrect === 0 && (
          <Text style={styles.note}>{t('session.result.noXpToday')}</Text>
        )}

        {summary && <SummaryCard summary={summary} />}
      </ScrollView>

      <View style={styles.resultButtons}>
        <Button title={result.passed ? t('session.result.continue') : t('session.result.backToPath')} onPress={() => router.back()} variant="primary" icon="arrow-right" />
        {onPracticeMore ? (
          <Button
            title={t('session.practiceMore')}
            loading={preparing}
            onPress={async () => {
              setPreparing(true);
              try {
                await onPracticeMore();
              } finally {
                setPreparing(false);
              }
            }}
            variant="secondary"
            icon="creation"
          />
        ) : (
          <Button title={t('session.result.practiceAgain')} onPress={onRetry} variant="secondary" icon="refresh" />
        )}
      </View>
    </View>
  );
}

// Resumen de la sesión con datos reales del servidor (get_session_summary): nada se calcula en la app
function SummaryCard({ summary }: { summary: SessionSummary }) {
  const { t } = useI18n();
  if (!summary.improved.length && !summary.to_review.length && !summary.next && !summary.replays) return null;
  return (
    <View style={styles.summary}>
      {summary.replays > 0 && <Text style={styles.note}>🔁 {t('loop.summary.replays', { count: summary.replays })}</Text>}
      {summary.improved.length > 0 && (
        <View style={styles.summaryBlock}>
          <Text style={[styles.summaryLabel, { color: colors.success }]}>{t('loop.summary.improved')}</Text>
          {summary.improved.map((c) => <Text key={c.concept} style={styles.summaryItem} numberOfLines={2}>✓ {c.label}</Text>)}
        </View>
      )}
      {summary.to_review.length > 0 && (
        <View style={styles.summaryBlock}>
          <Text style={[styles.summaryLabel, { color: colors.error }]}>{t('loop.summary.toReview')}</Text>
          {summary.to_review.map((c) => (
            <View key={c.concept} style={styles.summaryRow}>
              <Text style={[styles.summaryItem, { flex: 1 }]} numberOfLines={2}>📌 {c.label}</Text>
              {c.topic_id !== null && (
                <Pressable onPress={() => router.push(`/grammar/${c.topic_id}`)} hitSlop={6} accessibilityRole="link">
                  <Text style={styles.summaryLink}>{t('loop.feedback.seeRule')}</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}
      {summary.next && (
        <Pressable onPress={() => summary.next && openReviewSection(summary.next)} style={styles.summaryNext} accessibilityRole="button">
          <Text style={styles.summaryLabel}>{t('loop.summary.next')}</Text>
          <Text style={styles.summaryItem} numberOfLines={2}>
            → {t('loop.summary.nextMinutes', { label: reviewSectionTitle(summary.next), n: String(summary.next.minutes) })}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.stat, { borderColor: color }]}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// Animación del contador de XP
function useCountUp(target: number, duration = 900): number {
  const [value, setValue] = useState(0);
  const anim = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setValue(Math.round(v)));
    Animated.timing(anim, { toValue: target, duration, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [anim, target, duration]);
  return value;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <View style={styles.centered}>
      <Stack.Screen options={{ headerShown: false }} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  loading: { color: colors.muted, marginTop: 12 },
  errorText: { color: colors.text, textAlign: 'center', marginTop: 8 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingTop: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heartsChip: {
    backgroundColor: colors.errorBg,
    color: colors.error,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  reward: { fontSize: 18, fontWeight: '800', color: colors.text },
  xpChip: {
    backgroundColor: colors.gold,
    color: colors.primaryDark,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  title: { color: colors.muted, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  content: { padding: 16, paddingBottom: 24 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  result: { alignItems: 'center', padding: 24, gap: 16 },
  resultTitle: { fontSize: 34, fontWeight: '900', color: colors.primary },
  statsRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  stat: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 2,
    borderRadius: radius,
    paddingVertical: 12,
    backgroundColor: colors.card,
  },
  statValue: { fontSize: 22, fontWeight: '900' },
  statLabel: { color: colors.muted, fontWeight: '600', fontSize: 12, marginTop: 2 },
  mastery: { alignSelf: 'stretch', gap: 6 },
  masteryLabel: { color: colors.text, fontWeight: '700' },
  note: { color: colors.muted, textAlign: 'center' },
  recorded: { gap: 8, paddingVertical: 4 },
  recordedTitle: { color: colors.primaryDark, fontWeight: '900', fontSize: 17 },
  summary: { alignSelf: 'stretch', gap: 12, backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14 },
  summaryBlock: { gap: 4 },
  summaryLabel: { color: colors.muted, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  summaryItem: { color: colors.text, fontWeight: '700' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryLink: { color: colors.primary, fontWeight: '800' },
  summaryNext: { gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  resultButtons: { paddingHorizontal: 16 },
});
