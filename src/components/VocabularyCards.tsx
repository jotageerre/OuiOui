// Tarjetas de vocabulario: se muestra una palabra en español y el usuario
// selecciona la tarjeta con su traducción al francés.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import type { VocabularyExercise } from '@/lib/types';
import { Button, Card } from './ui';
import { t } from '@/i18n/core';

interface Props {
  exercises: VocabularyExercise[];
  // Guarda el resultado y devuelve los puntos ganados
  onFinish: (correct: number, total: number) => Promise<number>;
}

export function VocabularyCards({ exercises, onFinish }: Props) {
  const [index, setIndex] = useState(0);                    // ejercicio actual
  const [selected, setSelected] = useState<number | null>(null); // tarjeta elegida
  const [correct, setCorrect] = useState(0);                // aciertos acumulados
  const [earned, setEarned] = useState<number | null>(null); // puntos al terminar

  const finished = index >= exercises.length;
  const ex = exercises[index];

  // Selecciona una tarjeta (solo una vez por ejercicio)
  function select(i: number) {
    if (selected !== null) return;
    setSelected(i);
    if (i === ex.correctIndex) setCorrect((c) => c + 1);
  }

  // Pasa al siguiente ejercicio; al acabar guarda el resultado
  async function next() {
    const isLast = index === exercises.length - 1;
    setSelected(null);
    setIndex((i) => i + 1);
    if (isLast) setEarned(await onFinish(correct, exercises.length));
  }

  function restart() {
    setIndex(0);
    setSelected(null);
    setCorrect(0);
    setEarned(null);
  }

  // Resumen final
  if (finished) {
    return (
      <Card style={styles.summary}>
        <Text style={styles.summaryEmoji}>{correct === exercises.length ? '🎉' : '💪'}</Text>
        <Text style={styles.summaryText}>
          {correct} / {exercises.length} correctas
        </Text>
        <Text style={styles.points}>
          {earned === null ? t('legacy.saving') : earned > 0 ? t('legacy.points', { n: String(earned) }) : t('legacy.beatRecord')}
        </Text>
        <Button title={t('legacy.repeat')} variant="secondary" onPress={restart} />
      </Card>
    );
  }

  // Color de cada tarjeta según si es la elegida o la correcta
  const cardStyle = (i: number) => {
    if (selected === null) return null;
    if (i === ex.correctIndex) return styles.cardCorrect;
    if (i === selected) return styles.cardWrong;
    return styles.cardDim;
  };

  return (
    <View>
      <Text style={styles.counter}>
        {index + 1} / {exercises.length}
      </Text>
      <Card style={styles.promptCard}>
        <Text style={styles.promptLabel}>{t('legacy.howSay')}</Text>
        <Text style={styles.prompt}>{ex.prompt}</Text>
      </Card>

      <View style={styles.grid}>
        {ex.options.map((option, i) => (
          <Pressable key={option} onPress={() => select(i)} style={[styles.card, cardStyle(i)]}>
            <Text style={styles.cardText}>{option}</Text>
          </Pressable>
        ))}
      </View>

      {selected !== null && (
        <>
          {ex.example && <Text style={styles.example}>« {ex.example} »</Text>}
          <Button title={index === exercises.length - 1 ? t('legacy.finish') : t('legacy.next')} onPress={next} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  counter: { color: colors.muted, textAlign: 'right', marginBottom: 8 },
  promptCard: { alignItems: 'center', backgroundColor: colors.primary, borderColor: colors.primary },
  promptLabel: { color: colors.cream, opacity: 0.8 },
  prompt: { color: colors.cream, fontSize: 26, fontWeight: '800', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  card: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 80,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 12,
  },
  cardText: { fontSize: 18, fontWeight: '700', color: colors.text, textAlign: 'center' },
  cardCorrect: { borderColor: colors.success, backgroundColor: '#E8F8EE' },
  cardWrong: { borderColor: colors.error, backgroundColor: '#FDECEC' },
  cardDim: { opacity: 0.5 },
  example: { marginTop: 16, fontStyle: 'italic', color: colors.muted, textAlign: 'center' },
  summary: { alignItems: 'center' },
  summaryEmoji: { fontSize: 48 },
  summaryText: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 8 },
  points: { color: colors.primary, fontWeight: '700', marginTop: 4, textAlign: 'center' },
});
