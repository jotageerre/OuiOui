// PARLER: escuchar la consigna, grabar, escucharse y recibir feedback.
// Palabras: Expo Go no tiene reconocimiento de voz en el dispositivo y la transcripción (Whisper) llega al
// subir el audio, así que durante la grabación solo se muestra la duración real; el número de palabras se
// muestra al terminar, contado sobre la transcripción real (nunca un contador inventado).
// Transparencia: con la API usada (xAI Speech to Text) solo hay TRANSCRIPCIÓN.
// Se evalúa si dijiste la frase (Répète) y la calidad de la lengua (Réponds /
// Situation); NO se puntúa la pronunciación. Sin IA: autoevaluación guiada.
// DELF (V2): Production orale con los relojes del SERVIDOR: preparación → producción. En el examen blanco solo se
// graba durante la producción, la grabación se corta al acabarse el tiempo y se envía sola; fuera de tiempo no cuenta.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SpeakingEvaluationView } from '@/components/SpeakingEvaluation';
import { TranscriptReview } from '@/components/TranscriptReview';
import { StructuresCard } from '@/components/exercises/StructuresCard';
import { AudioButton, Banner, ScoreBar } from '@/components/kit';
import { Mascot } from '@/components/Mascot';
import { Button, Card } from '@/components/ui';
import { speakingKinds } from '@/constants/learning';
import { colors, levelColors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { AiError, aiKnownUnavailable, promptLoginIfNeeded } from '@/lib/ai';
import { aiMessage, AI_UNAVAILABLE_NOW, mapHttpError } from '@/lib/ai-errors';
import { formatTime } from '@/lib/exercise-utils';
import { countWords, targetStatus, usedHintWords } from '@/lib/words';
import { DelfClockChip, useDelfSeconds } from '@/components/delf/DelfClock';
import { MicDenied } from '@/components/MicDenied';
import { ensureMicrophone, micDeniedView } from '@/lib/mic';
import { beginDelfSpeaking, type DelfProduction, type DelfSpeakingState, linkDelfProduction, startDelfProduction } from '@/lib/delf-api';
import { clockOffset, speakingPhase } from '@/lib/delf-clock';
import { CorrectiveCta } from '@/components/progress/CorrectiveCta';
import {
  discardSpeakingDraft, evaluateSpeaking, evaluateSpeakingDraft, getSpeakingPrompt, newRecordingId, recordSpeakingAttempt, transcribeSpeaking,
} from '@/lib/study';
import type { SpeakingPrompt, SpeakingResult } from '@/lib/study-types';
import { userMessage } from '@/lib/errors';
import { t } from '@/i18n/core';
import { useI18n } from '@/i18n';
import { useReduceMotion } from '@/lib/motion';
import { track } from '@/lib/analytics';
import { suppressSfx } from '@/lib/sound';
import { NextStepCard } from '@/components/progress/NextStepCard';
import { FinalTranscriptTag, LiveTranscript } from '@/components/LiveTranscript';

/** Duración máxima: 60 s o lo necesario para el objetivo de palabras (~1,5 palabras/s), con el tope del servidor (180 s). */
const maxSecondsFor = (maxWords?: number) => Math.min(180, Math.max(60, maxWords ? Math.ceil(maxWords / 1.5) + 15 : 60));
// transcribing → review → evaluating: flujo con transcripción editable (respuesta libre); sending: flujo de una sola llamada
type Stage = 'ready' | 'recording' | 'recorded' | 'transcribing' | 'review' | 'evaluating' | 'sending' | 'result' | 'self' | 'saved';

export default function SpeakScreen() {
  useI18n(); // re-render al cambiar de idioma
  // delf / mock: Production orale de un examen (en el examen blanco no se muestra la corrección hasta el final)
  const params = useLocalSearchParams<{ id: string; nodeId?: string; challenge?: string; delf?: string; mock?: string }>();
  const delfAttempt = params.delf ?? null;
  const mock = params.mock === '1';
  const promptId = Number(params.id);
  const nodeId = params.nodeId ? Number(params.nodeId) : null;
  const isChallenge = params.challenge === '1';   // abierto desde la tarjeta Défi du jour
  const insets = useSafeAreaInsets();
  const { addXp, showAchievements } = useGame();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 250);
  const recordedSeconds = useRef(0);
  const recordingId = useRef<string | undefined>(undefined);

  const [prompt, setPrompt] = useState<SpeakingPrompt | null>(null);
  const [stage, setStage] = useState<Stage>('ready');
  const [uri, setUri] = useState<string | null>(null);
  const [result, setResult] = useState<SpeakingResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [nodeDone, setNodeDone] = useState(false);
  // Borrador de la transcripción (id del servidor + lo que reconoció el STT) y el texto que está revisando el alumno
  const [draft, setDraft] = useState<{ id: string; original: string } | null>(null);
  const [text, setText] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewOffline, setReviewOffline] = useState(false);
  const target = prompt?.word_target ?? null;
  // DELF: relojes del servidor (preparación y producción)
  const [production, setProduction] = useState<DelfProduction<DelfSpeakingState> | null>(null);
  const [offset, setOffset] = useState(0);
  const prepLeft = useDelfSeconds(mock && !production?.state.production_started_at ? production?.state.prep_deadline : null, offset);
  const prodLeft = useDelfSeconds(mock ? production?.state.deadline : null, offset);
  const phase = delfAttempt && production ? speakingPhase(production.state, offset) : null;
  const timed = mock && !!production?.state.deadline;
  // Examen blanco: la grabación no puede pasar del final de la producción
  const MAX_SECONDS = timed && prodLeft !== null ? Math.max(1, Math.min(maxSecondsFor(target?.max), prodLeft)) : maxSecondsFor(target?.max);
  const autoSend = useRef(false);

  useEffect(() => {
    getSpeakingPrompt(promptId).then(setPrompt).catch(() => {});
  }, [promptId]);

  useEffect(() => {
    if (!delfAttempt) return;
    startDelfProduction<DelfSpeakingState>(delfAttempt, 'speaking')
      .then((p) => { setProduction(p); setOffset(clockOffset(p.server_now)); })
      .catch((e) => setMessage(userMessage(e, 'saveAttempt')));
  }, [delfAttempt]);

  async function beginSpeaking() {
    if (!delfAttempt) return;
    try {
      const p = await beginDelfSpeaking(delfAttempt);
      setProduction(p);
      setOffset(clockOffset(p.server_now));
    } catch (e) {
      setMessage(userMessage(e, 'saveAttempt'));
    }
  }

  // Tope de duración
  useEffect(() => {
    if (stage === 'recording' && rec.durationMillis >= MAX_SECONDS * 1000) stop();
  }, [rec.durationMillis, stage]); // eslint-disable-line react-hooks/exhaustive-deps -- stop es estable en la práctica

  // Examen blanco: se acaba la producción grabando → se corta y se envía sola
  useEffect(() => {
    if (!timed || prodLeft !== 0 || autoSend.current) return;
    if (stage === 'recording') {
      autoSend.current = true;
      stop();
    }
  }, [timed, prodLeft, stage]); // eslint-disable-line react-hooks/exhaustive-deps -- stop es estable en la práctica
  useEffect(() => {
    if (autoSend.current && stage === 'recorded' && uri) send();
  }, [stage, uri]); // eslint-disable-line react-hooks/exhaustive-deps -- send usa el estado actual

  useEffect(() => () => suppressSfx('recording', false), []); // al salir a mitad de una grabación

  async function start() {
    setMessage(null);
    const mic = await ensureMicrophone();
    setMicDenied(micDeniedView(mic));
    if (mic !== 'granted') return;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    suppressSfx('recording', true);
    recorder.record();
    setResult(null);
    setStage('recording');
  }

  async function stop() {
    recordedSeconds.current = Math.round(rec.durationMillis / 1000);
    recordingId.current = newRecordingId();   // nueva grabación = nueva petición (un reenvío reutiliza el mismo)
    await recorder.stop();
    suppressSfx('recording', false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    setUri(recorder.uri);
    setStage('recorded');
  }

  async function send() {
    if (!uri || !prompt) return;
    if (aiKnownUnavailable()) return setStage('self');
    // Respuesta libre: primero se transcribe y el alumno revisa; repetir y el examen DELF cronometrado envían directamente
    if (prompt.kind !== 'repeat' && !(delfAttempt && mock)) return transcribe();
    setStage('sending');
    setMessage(null);
    try {
      const res = await evaluateSpeaking({ promptId, nodeId, uri, requestId: recordingId.current });
      track('speaking_submitted', { kind: delfAttempt ? 'delf' : 'parler', seconds: recordedSeconds.current });
      if (res.empty) {
        setMessage(res.message ?? t('speaking.noVoice'));
        setStage('recorded');
        return;
      }
      addXp((res.xp ?? 0) + (res.node?.xp_awarded ?? 0) + (res.challenge_xp ?? 0));
      showAchievements(res.new_achievements);
      setNodeDone(!!res.node);
      if (delfAttempt && res.attempt_id) {
        try {
          await linkDelfProduction(delfAttempt, 'speaking', res.attempt_id);
        } catch (e) {
          // Examen blanco fuera de tiempo: la grabación existe (Parler) pero no cuenta para el examen
          if ((e as Error).message === 'DELF_TIME_UP' || (e as Error).message === 'DELF_PART_DONE') {
            setMessage(t('usage.delf.v2.lateRecording'));
            if (mock) { setStage('saved'); return; }
          }
        }
      }
      if (delfAttempt && mock) {
        router.back();
        return;
      }
      setResult(res);
      setStage('result');
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('server_error');
      promptLoginIfNeeded(err);
      setMessage(err.friendly);
      // Sin IA (o sin cupo) se ofrece la autoevaluación; si es un fallo pasajero, se puede reenviar
      setStage(AI_UNAVAILABLE_NOW.has(err.code) ? 'self' : 'recorded');
    }
  }

  /** 1/2 · Solo transcribe: no gasta ningún uso de IA. */
  async function transcribe() {
    if (!uri) return;
    setStage('transcribing');
    setMessage(null);
    try {
      const d = await transcribeSpeaking({ promptId, nodeId, uri, requestId: recordingId.current ?? newRecordingId() });
      if (d.empty || !d.draft_id) {
        setMessage(d.message ?? t('speaking.noVoice'));
        setStage('recorded');
        return;
      }
      setDraft({ id: d.draft_id, original: d.transcript });
      setText(d.edited_text ?? d.transcript);
      setReviewError(null);
      setReviewOffline(false);
      setStage('review');
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('server_error');
      promptLoginIfNeeded(err);
      setMessage(err.friendly);
      setStage(AI_UNAVAILABLE_NOW.has(err.code) ? 'self' : 'recorded');
    }
  }

  /** 2/2 · El alumno confirma el texto: se evalúa (1 uso). Si falla, el texto sigue aquí y en el borrador del servidor. */
  async function confirm() {
    if (!draft) return;
    setStage('evaluating');
    setReviewError(null);
    try {
      const res = await evaluateSpeakingDraft(draft.id, text);
      track('speaking_submitted', { kind: delfAttempt ? 'delf' : 'parler', seconds: recordedSeconds.current });
      addXp((res.xp ?? 0) + (res.node?.xp_awarded ?? 0) + (res.challenge_xp ?? 0));
      showAchievements(res.new_achievements);
      setNodeDone(!!res.node);
      if (delfAttempt && res.attempt_id) {
        try {
          await linkDelfProduction(delfAttempt, 'speaking', res.attempt_id);
        } catch {
          // fuera de tiempo o parte ya hecha: la grabación existe en Mis audios pero no cuenta para el examen
        }
      }
      setDraft(null);
      setResult(res);
      setStage('result');
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('server_error');
      promptLoginIfNeeded(err);
      setReviewError(err.friendly);
      setReviewOffline(AI_UNAVAILABLE_NOW.has(err.code));
      setStage('review');
    }
  }

  function rerecord() {
    if (draft) void discardSpeakingDraft(draft.id).catch(() => {});
    setDraft(null);
    setText('');
    setReviewError(null);
    setUri(null);
    setStage('ready');
  }

  async function selfAssess(rating: 1 | 2 | 3) {
    try {
      const res = await recordSpeakingAttempt({ promptId, selfRating: rating, nodeId });
      addXp(res.xp);
      setNodeDone(!!res.node);
      setStage('saved');
    } catch (e) {
      setMessage(userMessage(e, 'saveAttempt'));
    }
  }

  if (!prompt) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: t('nav.screens.speaking') }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const kind = speakingKinds[prompt.kind];
  const model = prompt.target_text ?? prompt.model_answer;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: isChallenge ? t('speaking.challengeKind') : t('speaking.titleKind', { kind: kind.label }) }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.promptCard}>
          <View style={styles.row}>
            <Text style={[styles.level, { backgroundColor: levelColors[prompt.level] }]}>{prompt.level}</Text>
            <Text style={styles.kind}>{kind.label}</Text>
          </View>
          <View style={styles.promptRow}>
            <Text style={styles.promptFr}>{prompt.prompt_fr}</Text>
            <AudioButton text={prompt.prompt_fr} label={t('speaking.listenPrompt')} />
          </View>
          {prompt.kind === 'repeat' && (
            <AudioButton text={prompt.prompt_fr} slow size={20} label={t('speaking.listenSlow')} style={{ alignSelf: 'flex-start' }} />
          )}
          <Text style={styles.instruction}>{prompt.instruction_es}</Text>
          {target && (
            <Text style={styles.target}>{t('speaking.target', { min: String(target.min), max: String(target.max) })}</Text>
          )}
          {prompt.hint_words.length > 0 && <Text style={styles.hints}>{t('speaking.ideas', { words: prompt.hint_words.join(' · ') })}</Text>}
        </View>

        {/* DELF: preparación, producción, fuera de tiempo o ya hecha */}
        {delfAttempt && production && (
          <View style={styles.delfBox}>
            {phase === 'prep' && prepLeft !== null && (
              <>
                <DelfClockChip seconds={prepLeft} label={t('usage.delf.v2.prep')} />
                <Text style={styles.muted}>{t('usage.delf.v2.prepHint')}</Text>
                <Button title={t('usage.delf.v2.beginSpeaking')} onPress={beginSpeaking} variant="primary" icon="microphone" />
              </>
            )}
            {phase === 'production' && prodLeft !== null && (
              <>
                <DelfClockChip seconds={prodLeft} label={t('usage.delf.v2.production')} />
                <Text style={styles.muted}>{t('usage.delf.v2.productionHint')}</Text>
              </>
            )}
            {phase === 'open' && <Text style={styles.muted}>{t('usage.delf.v2.trainingClock')}</Text>}
            {(phase === 'over' || (phase === 'done' && mock)) && stage === 'ready' && (
              <>
                <Banner tone="warn" message={production.state.missed ? t('usage.delf.v2.speakingMissed')
                  : phase === 'over' ? t('usage.delf.v2.timeUpSpeaking') : t('usage.delf.v2.lockedWriting')} />
                <Button title={t('usage.delf.v2.backToExam')} onPress={() => router.back()} variant="primary" icon="arrow-left" />
              </>
            )}
            {mock && phase !== 'done' && phase !== 'over' && <Text style={styles.small}>{t('usage.delf.v2.clockNote')}</Text>}
          </View>
        )}

        {/* Grabación (examen blanco: solo durante la producción) */}
        {(!timed || phase === 'production' || stage !== 'ready') && !(mock && phase === 'done' && stage === 'ready')
          && (stage === 'ready' || stage === 'recording' || stage === 'recorded' || stage === 'transcribing' || stage === 'sending') && (
          <View style={styles.recorder}>
            <RecordButton recording={stage === 'recording'} disabled={stage === 'sending' || stage === 'transcribing'} onPress={stage === 'recording' ? stop : start} />
            <Text style={styles.timer}>
              {stage === 'recording'
                ? `🎙️ ${t('speaking.recordingNow')} · ${formatTime(rec.durationMillis / 1000)} / ${formatTime(MAX_SECONDS)}`
                : stage === 'recorded' ? t('speaking.recordingReady') : t('speaking.pressAndSpeak')}
            </Text>
            {stage === 'recording' && target && <Text style={styles.small}>{t('speaking.wordsAfter')}</Text>}
            {/* Experimental (development build): texto provisional del dispositivo; la corrección usa la transcripción final */}
            <LiveTranscript active={stage === 'recording'} />
            {stage === 'recorded' && uri && <MyRecording uri={uri} />}
            {stage === 'recorded' && (
              <>
                <Button title={prompt.kind !== 'repeat' && !(delfAttempt && mock) ? t('speaking.review.transcribe') : t('speaking.send')} onPress={send} variant="primary" icon={prompt.kind !== 'repeat' && !(delfAttempt && mock) ? 'text-recognition' : 'send'} />
                <Button title={t('speaking.recordAgain')} onPress={start} variant="secondary" icon="microphone" />
              </>
            )}
            {stage === 'sending' && (
              <View style={styles.sending}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.muted}>{t('speaking.analyzing')}</Text>
              </View>
            )}
            {stage === 'transcribing' && (
              <View style={styles.sending}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.muted}>{t('speaking.review.transcribing')}</Text>
              </View>
            )}
          </View>
        )}

        {micDenied && <MicDenied alternative="speaking" />}
        {message && <Banner tone="warn" message={message} />}

        {/* Revisión de la transcripción (editable) antes de evaluar */}
        {(stage === 'review' || stage === 'evaluating') && draft && (
          <TranscriptReview value={text} onChange={setText} original={draft.original} onRerecord={rerecord} onSend={confirm}
            sending={stage === 'evaluating'} error={reviewError}
            onSelfAssess={reviewOffline ? () => setStage('self') : undefined} />
        )}

        {/* Resultado con IA */}
        {stage === 'result' && result && (
          <>
            {nodeDone && <Banner tone="success" message={t('speaking.nodeDone')} />}
            {(result.challenge_xp ?? 0) > 0 && <Banner tone="success" message={t('speaking.challengeDone', { xp: String(result.challenge_xp) })} />}
            <Card style={{ gap: 6 }}>
              <FinalTranscriptTag />
              <Text style={styles.boxTitle}>{t('speaking.understood')}</Text>
              <Text style={styles.transcript}>« {result.transcript} »</Text>
              {/* Palabras reales de la transcripción frente al objetivo orientativo */}
              {target && <WordsVsTarget words={countWords(result.transcript)} target={target} />}
              {/* Palabras útiles de la consigna que se oyen en la transcripción (no mide pronunciación) */}
              {usedHintWords(result.transcript, prompt.hint_words).length > 0 && (
                <Text style={styles.muted}>
                  {t('loop.speaking.hintWordsUsed')}: {usedHintWords(result.transcript, prompt.hint_words).join(' · ')}
                </Text>
              )}
            </Card>

            {result.match && (
              <Card style={{ gap: 8 }}>
                <ScoreBar label={t('speaking.recognized')} value={result.match.score} color={result.match.score >= 80 ? colors.success : colors.caution} />
                {result.match.missing.length > 0 && (
                  <Text style={styles.muted}>{t('speaking.notRecognized')}<Text style={styles.missing}>{result.match.missing.join(', ')}</Text></Text>
                )}
                <Text style={styles.small}>{t('speaking.matchNote')}</Text>
              </Card>
            )}

            {!result.evaluation && !!result.evaluation_error && (
              <Banner tone="warn" message={aiMessage(mapHttpError(0, { error: result.evaluation_error }))} />
            )}
            {result.evaluation && <SpeakingEvaluationView evaluation={result.evaluation} attemptId={result.attempt_id} />}
            {/* Estructuras detectadas en la transcripción (sin IA) */}
            <StructuresCard used={result.structures?.used.map((u) => u.label)} issues={result.structures?.issues} />
            {/* Mini sesión con los conceptos fallados en esta grabación (gramática/léxico; nunca fonética) */}
            <CorrectiveCta source="speaking" refId={result.attempt_id} />
            <NextStepCard />
            <Text style={styles.small}>{t('speaking.noPronunciation')}</Text>
            <Button title={t('misc.tryAgain')} onPress={() => { setStage('ready'); setResult(null); }} variant="secondary" icon="microphone" />
          </>
        )}

        {/* Sin IA: autoevaluación */}
        {stage === 'self' && (
          <>
            <Banner tone="info" title={t('speaking.selfTitle')}
              message={t('speaking.selfBody')} />
            {model && (
              <Card style={{ gap: 8 }}>
                <View style={styles.promptRow}>
                  <Text style={[styles.text, { flex: 1 }]}>{model}</Text>
                  <AudioButton text={model} label={t('speaking.listenModel')} />
                </View>
              </Card>
            )}
            {uri && <MyRecording uri={uri} />}
            <Button title={t('speaking.selfGood')} onPress={() => selfAssess(3)} variant="secondary" icon="check" />
            <Button title={t('speaking.selfOk')} onPress={() => selfAssess(2)} variant="secondary" />
            <Button title={t('speaking.selfBad')} onPress={() => selfAssess(1)} variant="secondary" />
          </>
        )}

        {stage === 'saved' && (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <Mascot mood="cheer" size={96} message={t('speaking.noted')} />
            {nodeDone && <Banner tone="success" message={t('speaking.nodeDone')} />}
            <Button title={t('speaking.practiceAnother')} onPress={() => router.back()} variant="primary" icon="arrow-left" />
            <NextStepCard />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function WordsVsTarget({ words, target }: { words: number; target: { min: number; max: number } }) {
  const status = targetStatus(words, target);
  const color = status === 'in' ? colors.success : status === 'below' ? colors.caution : colors.primary;
  return (
    <View style={{ gap: 2 }}>
      <Text style={[styles.boxTitle, { color }]}>
        {t('speaking.wordsSaid', { count: words })} · {t('speaking.target', { min: String(target.min), max: String(target.max) })}
      </Text>
      <Text style={[styles.small, { textAlign: 'left', color }]}>
        {status === 'in' ? t('speaking.targetIn') : status === 'below' ? t('speaking.targetBelow', { min: String(target.min) }) : t('speaking.targetAbove')}
      </Text>
    </View>
  );
}

function RecordButton({ recording, disabled, onPress }: { recording: boolean; disabled?: boolean; onPress: () => void }) {
  const [pulse] = useState(() => new Animated.Value(0));
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (!recording) return;
    if (reduceMotion) { pulse.setValue(1); return; }   // halo fijo: se ve que graba sin parpadeo
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [recording, pulse, reduceMotion]);
  return (
    <View style={styles.recordWrap}>
      {recording && (
        <Animated.View style={[styles.halo, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.6] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] }]} />
      )}
      <Pressable onPress={onPress} disabled={disabled} style={[styles.record, recording && styles.recording, disabled && { opacity: 0.5 }]}
        accessibilityRole="button" accessibilityLabel={recording ? t('speaking.stopRecording') : t('speaking.startRecording')}>
        <MaterialCommunityIcons name={recording ? 'stop' : 'microphone'} size={40} color={colors.cream} />
      </Pressable>
    </View>
  );
}

function MyRecording({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  async function toggle() {
    if (status.playing) return player.pause();
    if (status.duration > 0 && status.currentTime >= status.duration - 0.1) await player.seekTo(0);
    player.play();
  }
  return (
    <Pressable onPress={toggle} style={styles.mine} accessibilityRole="button" accessibilityLabel={t('speaking.listenMine')}>
      <MaterialCommunityIcons name={status.playing ? 'pause' : 'play'} size={22} color={colors.primary} />
      <Text style={styles.mineText}>{t('speaking.listenMine')}{status.duration ? ` · ${formatTime(status.duration)}` : ''}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  promptCard: { backgroundColor: colors.primaryDark, borderRadius: 22, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { color: colors.cream, fontWeight: '900', fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  kind: { color: '#C9D6F5', fontWeight: '900', textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  promptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  promptFr: { flex: 1, color: colors.cream, fontSize: 20, fontWeight: '800', lineHeight: 28 },
  instruction: { color: colors.cream, opacity: 0.85 },
  hints: { color: '#C9D6F5', fontStyle: 'italic' },
  target: { color: colors.gold, fontWeight: '900' },
  recorder: { alignItems: 'stretch', gap: 10, paddingVertical: 10 },
  recordWrap: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', width: 120, height: 120 },
  halo: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: colors.accent },
  record: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#BE185D', alignItems: 'center', justifyContent: 'center', borderBottomWidth: 5, borderBottomColor: '#831843' },
  recording: { backgroundColor: colors.accent, borderBottomColor: '#991B1B' },
  timer: { textAlign: 'center', fontWeight: '800', color: colors.text },
  sending: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  muted: { color: colors.muted, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  boxTitle: { fontWeight: '900', color: colors.text },
  transcript: { fontSize: 17, color: colors.primaryDark, fontWeight: '700', lineHeight: 25 },
  missing: { color: colors.error, fontWeight: '800' },
  bullet: { color: colors.text, lineHeight: 22 },
  error: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 2, borderWidth: 1, borderColor: colors.border },
  wrong: { color: colors.error, textDecorationLine: 'line-through', fontWeight: '700' },
  right: { color: colors.success, fontWeight: '900' },
  text: { color: colors.text, lineHeight: 24, fontSize: 16 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.selectedBg, borderRadius: radius, padding: 12, minHeight: 48 },
  mineText: { color: colors.primaryDark, fontWeight: '800' },
  delfBox: { gap: 8 },
});
