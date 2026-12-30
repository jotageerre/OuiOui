// Comprensión oral: reproductor + preguntas de opción múltiple por cada audio
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import type { AudioExercise, AudioQuestion } from '@/lib/types';
import { AudioPlayer } from './AudioPlayer';
import { Button, Card } from './ui';
import { t } from '@/i18n/core';

interface Props {
  exercises: AudioExercise[];
  onFinish: (correct: number, total: number) => Promise<number>;
}

export function AudioQuiz({ exercises, onFinish }: Props) {
  const [step, setStep] = useState(0);                                // audio actual
  const [answers, setAnswers] = useState<Record<number, number>>({}); // preguntaId → opción
  const [checked, setChecked] = useState(false);                      // respuestas corregidas
  const [totals, setTotals] = useState({ correct: 0, total: 0 });     // acumulado de todos los audios
  const [earned, setEarned] = useState<number | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  const ex = exercises[step];
  const isLast = step === exercises.length - 1;
  const allAnswered = ex.audio_questions.every((q) => answers[q.id] !== undefined);

  // Corrige el audio actual; si es el último, guarda el resultado total
  async function check() {
    const correct = ex.audio_questions.filter((q) => answers[q.id] === q.correct_index).length;
    const newTotals = { correct: totals.correct + correct, total: totals.total + ex.audio_questions.length };
    setTotals(newTotals);
    setChecked(true);
    if (isLast) setEarned(await onFinish(newTotals.correct, newTotals.total));
  }

  // Pasa al siguiente audio
  function next() {
    setStep((s) => s + 1);
    setAnswers({});
    setChecked(false);
    setShowTranscript(false);
  }

  // Estilo de cada opción tras corregir
  const optionStyle = (q: AudioQuestion, i: number) => {
    if (!checked) return answers[q.id] === i ? styles.optionSelected : null;
    if (i === q.correct_index) return styles.optionCorrect;
    if (answers[q.id] === i) return styles.optionWrong;
    return null;
  };

  return (
    <View>
      <Text style={styles.title}>
        🎧 {ex.title} {exercises.length > 1 && `(${step + 1}/${exercises.length})`}
      </Text>
      {/* key fuerza un reproductor nuevo al cambiar de audio */}
      <AudioPlayer
        key={ex.id}
        uri={ex.audio_url}
        text={ex.transcript ?? undefined}
        source={{ kind: 'legacy', id: ex.id }}
        showSentences
      />

      {ex.audio_questions.map((q, n) => (
        <Card key={q.id} style={styles.question}>
          <Text style={styles.questionText}>
            {n + 1}. {q.question}
          </Text>
          {q.options.map((option, i) => (
            <Pressable
              key={i}
              disabled={checked}
              onPress={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
              style={[styles.option, optionStyle(q, i)]}
            >
              <Text style={styles.optionText}>{option}</Text>
            </Pressable>
          ))}
        </Card>
      ))}

      {!checked && <Button title={t('legacy.check')} onPress={check} disabled={!allAnswered} />}

      {checked && (
        <>
          {ex.transcript && (
            <Button
              title={showTranscript ? t('legacy.hideTranscript') : t('legacy.showTranscript')}
              variant="secondary"
              onPress={() => setShowTranscript((v) => !v)}
            />
          )}
          {showTranscript && <Text style={styles.transcript}>{ex.transcript}</Text>}
          {isLast ? (
            <Text style={styles.result}>
              {t('legacy.correctCount', { correct: String(totals.correct), total: String(totals.total) })}
              {earned === null ? t('legacy.saving') : earned > 0 ? t('legacy.points', { n: String(earned) }) : t('legacy.noNewPoints')}
            </Text>
          ) : (
            <Button title={t('legacy.nextAudio')} onPress={next} />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 10 },
  question: { marginTop: 14 },
  questionText: { fontWeight: '700', color: colors.text, marginBottom: 8 },
  option: {
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius,
    padding: 12,
    marginTop: 8,
  },
  optionText: { color: colors.text },
  optionSelected: { borderColor: colors.primary, backgroundColor: '#EAF1FF' },
  optionCorrect: { borderColor: colors.success, backgroundColor: '#E8F8EE' },
  optionWrong: { borderColor: colors.error, backgroundColor: '#FDECEC' },
  transcript: { marginTop: 12, color: colors.muted, fontStyle: 'italic', lineHeight: 20 },
  result: { marginTop: 16, textAlign: 'center', fontWeight: '800', color: colors.primary, fontSize: 16 },
});
