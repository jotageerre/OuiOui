// Motor de ejercicios: un solo componente para todos los tipos.
//
// Cada ejercicio = ESTÍMULO (frase, texto, audio, traducción…) + ENTRADA.
// Solo hay 4 entradas reutilizables (opciones, texto, ordenar, emparejar);
// el tipo decide qué estímulo y qué entrada usar. Añadir un tipo nuevo es
// añadir una línea aquí, no una pantalla nueva.
//
// El componente no sabe la respuesta correcta: solo construye el payload y
// pinta el feedback que devuelve el servidor.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { exerciseLabels } from '@/constants/learning';
import { colors, radius } from '@/constants/theme';
import { splitBlank } from '@/lib/exercise-utils';
import type { AnswerFeedback, AnswerPayload, Exercise, ListeningHint } from '@/lib/types';
import { availableHints, gapTranscript } from '@/lib/listening';
import { AudioPlayer } from '../AudioPlayer';
import { SpeakButton } from '../SpeakButton';
import { ChoiceInput } from './ChoiceInput';
import { MatchPairsInput } from './MatchPairsInput';
import { OrderWordsInput } from './OrderWordsInput';
import { TextAnswerInput } from './TextAnswerInput';
import { t } from '@/i18n/core';
import { SaveFavorite } from '../SaveFavorite';

interface Props {
  exercise: Exercise;
  feedback: AnswerFeedback | null; // null mientras el usuario responde
  onAnswerChange: (payload: AnswerPayload | null) => void;
  onInputFocus?: () => void;
  /** false en el examen blanco del DELF: sin pistas de escucha */
  hints?: boolean;
}

type InputMode = 'choice' | 'text' | 'order' | 'pairs' | 'unsupported';

export function inputModeOf(ex: Exercise): InputMode {
  if (ex.type === 'PRONUNCIATION' || ex.type === 'SPEAKING_SHORT') return 'unsupported';
  if (ex.type === 'ORDER_WORDS') return 'order';
  if (ex.type === 'MATCH_PAIRS') return 'pairs';
  return ex.options.length > 0 ? 'choice' : 'text';
}

export function ExerciseView({ exercise: ex, feedback, onAnswerChange: emitAnswer, onInputFocus, hints = true }: Props) {
  const mode = inputModeOf(ex);
  // Escucha progresiva: la pista usada y las escuchas viajan con la respuesta (el servidor pondera la pista;
  // volver a escuchar no penaliza, solo se registra). El componente se monta de nuevo en cada ejercicio (key).
  const [hint, setHint] = useState<ListeningHint | null>(null);
  const hintRef = useRef<ListeningHint | null>(null);
  const plays = useRef(0);
  const raw = useRef<AnswerPayload | null>(null);
  const emit = useCallback(() => {
    const p = raw.current;
    if (!p) return emitAnswer(null);
    const extra: { hint?: ListeningHint; replays?: number } = {};
    if (hintRef.current) extra.hint = hintRef.current;
    if (plays.current > 1) extra.replays = plays.current - 1;
    emitAnswer({ ...p, ...extra });
  }, [emitAnswer]);
  const onAnswerChange = useCallback((p: AnswerPayload | null) => {
    raw.current = p;
    emit();
  }, [emit]);
  const onPlay = useCallback(() => {
    plays.current += 1;
    if (raw.current) emit();
  }, [emit]);
  const applyHint = useCallback((h: ListeningHint) => {
    // La transcripción completa incluye la pista: nunca se «baja» de nivel
    if (hintRef.current === 'transcript') return;
    hintRef.current = h;
    setHint(h);
    if (raw.current) emit();
  }, [emit]);

  return (
    <View style={styles.wrap}>
      <Text style={styles.chip}>{exerciseLabels[ex.type]}</Text>
      <Text style={styles.prompt} accessibilityRole="header">
        {ex.prompt}
      </Text>
      {ex.instructions && <Text style={styles.instructions}>{ex.instructions}</Text>}

      <Stimulus exercise={ex} feedback={feedback} onPlay={onPlay} />
      {!feedback && hints && <HintBar exercise={ex} hint={hint} onHint={applyHint} />}

      <View style={styles.input}>
        {mode === 'choice' && <ChoiceInput options={ex.options} feedback={feedback} onChange={onAnswerChange} />}
        {mode === 'order' && <OrderWordsInput tokens={ex.options} feedback={feedback} onChange={onAnswerChange} />}
        {mode === 'pairs' && (
          <MatchPairsInput left={ex.content.left ?? []} right={ex.content.right ?? []} leftAudio={!!ex.content.left_audio}
            feedback={feedback} onChange={onAnswerChange} />
        )}
        {mode === 'text' && (
          <TextAnswerInput
            feedback={feedback}
            onChange={onAnswerChange}
            onFocus={onInputFocus}
            placeholder={textPlaceholder(ex)}
            multiline={ex.type.startsWith('TRANSLATION') || ex.type === 'DICTATION' || ex.type === 'LISTEN_TRANSCRIBE'
              || ex.type === 'WRITING_SHORT' || ex.type === 'TRANSFORM_SENTENCE'}
            frenchKeys={ex.type !== 'TRANSLATION_FR_ES'}
          />
        )}
        {mode === 'unsupported' && (
          <Text style={styles.instructions}>{t('session.input.unsupported')}</Text>
        )}
      </View>
    </View>
  );
}

function textPlaceholder(ex: Exercise): string {
  switch (ex.type) {
    case 'TRANSLATION_FR_ES':
      return t('session.input.translateToSupport');
    case 'TRANSLATION_ES_FR':
      return t('session.input.translateToFrench');
    case 'DICTATION':
    case 'LISTEN_TRANSCRIBE':
      return t('session.input.whatYouHear');
    case 'CONJUGATION':
      return t('session.input.correctForm');
    case 'TRANSFORM_SENTENCE':
      return t('session.input.transformed');
    case 'WRITING_SHORT':
      return t('session.input.yourSentence');
    default:
      return t('session.input.yourAnswer');
  }
}

// ----------------------------------------------------------- estímulos
function Stimulus({ exercise: ex, feedback, onPlay }: { exercise: Exercise; feedback: AnswerFeedback | null; onPlay?: () => void }) {
  const c = ex.content;
  const audio = (showSentences: boolean) => (
    <AudioPlayer uri={ex.audio_url} text={c.tts_text} source={{ kind: 'exercise', id: ex.id }} showSentences={showSentences} onPlay={onPlay} />
  );

  switch (ex.type) {
    case 'LISTEN_MULTIPLE_CHOICE':
      return (
        <>
          {audio(true)}
          {/* La transcripción solo se enseña después de responder */}
          {feedback && c.tts_text && <Transcript text={c.tts_text} exerciseId={ex.id} />}
        </>
      );
    case 'DICTATION':
    case 'LISTEN_TRANSCRIBE':
      return audio(false);
    case 'READING_COMPREHENSION':
      return (
        <Box>
          <Text style={styles.passage}>{c.passage}</Text>
        </Box>
      );
    case 'TRANSLATION_FR_ES':
      return (
        <Box label={t('session.box.french')} action={c.source ? <SpeakButton text={c.source} /> : null}>
          <Text style={styles.sentence}>{c.source}</Text>
        </Box>
      );
    case 'TRANSLATION_ES_FR':
      return (
        <Box label={t('session.box.support')}>
          <Text style={styles.sentence}>{c.source}</Text>
        </Box>
      );
    case 'ORDER_WORDS':
      return c.translation ? (
        <Box label={t('session.box.meaning')}>
          <Text style={styles.sentence}>{c.translation}</Text>
        </Box>
      ) : null;
    case 'CONJUGATION':
      return (
        <Box label={`${c.verb ?? ''} · ${c.tense ?? ''}`}>
          {c.sentence ? <BlankSentence sentence={c.sentence} /> : <Text style={styles.sentence}>{c.pronoun} ___</Text>}
        </Box>
      );
    case 'ERROR_CORRECTION':
      return (
        <Box label={t('session.box.withError')} tone="error">
          <Text style={[styles.sentence, styles.strike]}>{c.sentence}</Text>
        </Box>
      );
    case 'TRANSFORM_SENTENCE':
      return (
        <Box label={t('session.box.sentence')} action={c.source ? <SpeakButton text={c.source} /> : null}>
          <Text style={styles.sentence}>{c.source}</Text>
          {/* La estructura que hay que usar viene del contenido declarativo */}
          {!!c.use && <Text style={styles.use}>{t('session.box.use', { use: c.use })}</Text>}
        </Box>
      );
    case 'WRITING_SHORT':
      return (
        <>
          {!!c.situation && (
            <Box label={t('session.box.situation')} action={<SpeakButton text={c.situation} />}>
              <Text style={styles.sentence}>{c.situation}</Text>
            </Box>
          )}
          {(c.words ?? []).length > 0 && (
            <Box label={t('session.box.useWords')}>
              <View style={styles.words}>
                {(c.words ?? []).map((w) => (
                  <Text key={w} style={styles.word}>{w}</Text>
                ))}
              </View>
            </Box>
          )}
        </>
      );
    case 'AUXILIARY_CHOICE':
    case 'FILL_BLANK':
    case 'MULTIPLE_CHOICE':
      return c.sentence ? (
        <Box>
          <BlankSentence sentence={c.sentence} />
        </Box>
      ) : null;
    default:
      return null;
  }
}

// Pistas de escucha: primero la frase con huecos; en comprensión (no en dictado), después la transcripción
function HintBar({ exercise: ex, hint, onHint }: { exercise: Exercise; hint: ListeningHint | null; onHint: (h: ListeningHint) => void }) {
  const text = ex.content.tts_text;
  const hints = availableHints(ex.type);
  if (!text || hints.length === 0) return null;
  return (
    <View style={styles.hints}>
      {!hint && <Text style={styles.hintNote}>{t('loop.listening.tryFirst')}</Text>}
      {hint && (
        <View style={styles.transcript} accessibilityLiveRegion="polite">
          <Text style={styles.boxLabel}>{hint === 'gap' ? t('loop.listening.hintGapUsed') : t('loop.listening.hintTranscriptUsed')}</Text>
          <Text style={styles.transcriptText}>{hint === 'gap' ? gapTranscript(text) : text}</Text>
        </View>
      )}
      <View style={styles.hintRow}>
        {!hint && <HintButton label={t('loop.listening.hintGap')} icon="💡" onPress={() => onHint('gap')} />}
        {hint === 'gap' && hints.includes('transcript') && (
          <HintButton label={t('loop.listening.hintTranscript')} icon="📄" onPress={() => onHint('transcript')} />
        )}
      </View>
    </View>
  );
}

function HintButton({ label, icon, onPress }: { label: string; icon: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.hintButton} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}>
      <Text style={styles.hintButtonText}>{icon} {label}</Text>
    </Pressable>
  );
}

function Box({ children, label, action, tone }: { children: ReactNode; label?: string; action?: ReactNode; tone?: 'error' }) {
  return (
    <View style={[styles.box, tone === 'error' && styles.boxError]}>
      {(label || action) && (
        <View style={styles.boxHeader}>
          {label ? <Text style={styles.boxLabel}>{label}</Text> : <View />}
          {action}
        </View>
      )}
      {children}
    </View>
  );
}

// Frase con el hueco "___" resaltado
function BlankSentence({ sentence }: { sentence: string }) {
  const parts = splitBlank(sentence);
  if (!parts) return <Text style={styles.sentence}>{sentence}</Text>;
  return (
    <Text style={styles.sentence}>
      {parts[0]}
      <Text style={styles.blank}> ______ </Text>
      {parts[1]}
    </Text>
  );
}

function Transcript({ text, exerciseId }: { text: string; exerciseId?: number }) {
  return (
    <View style={styles.transcript}>
      <Text style={styles.boxLabel}>{t('session.box.transcript')}</Text>
      <Text style={styles.transcriptText}>{text}</Text>
      {/* ⭐ Guardar la frase escuchada (si es corta) */}
      {text.length <= 160 && <SaveFavorite kind="phrase" text={text} source="listening" refId={exerciseId ? `exercise:${exerciseId}` : null} label={t('personal.favorites.savePhrase')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.selectedBg,
    color: colors.primary,
    fontWeight: '800',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    overflow: 'hidden',
  },
  prompt: { fontSize: 22, fontWeight: '900', color: colors.text },
  instructions: { color: colors.muted },
  input: { marginTop: 4 },
  box: {
    backgroundColor: colors.card,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  boxError: { borderColor: colors.errorBorder, backgroundColor: colors.errorBg },
  boxHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  boxLabel: { color: colors.muted, fontWeight: '700', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  sentence: { fontSize: 19, lineHeight: 28, color: colors.text, fontWeight: '600' },
  strike: { color: colors.error },
  blank: { color: colors.primary, fontWeight: '900', textDecorationLine: 'underline' },
  passage: { fontSize: 16, lineHeight: 25, color: colors.text },
  transcript: { backgroundColor: colors.selectedBg, borderRadius: radius, padding: 12, gap: 4 },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  word: {
    backgroundColor: colors.selectedBg,
    color: colors.primaryDark,
    fontWeight: '900',
    fontSize: 17,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    overflow: 'hidden',
  },
  transcriptText: { color: colors.text, fontStyle: 'italic', lineHeight: 21 },
  hints: { gap: 8 },
  hintNote: { color: colors.muted, fontSize: 13 },
  hintRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hintButton: {
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  hintButtonText: { color: colors.primaryDark, fontWeight: '800' },
  use: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: colors.primary,
    color: colors.cream,
    fontWeight: '900',
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: 'hidden',
  },
});
