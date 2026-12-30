// Entrada de opción única: MULTIPLE_CHOICE, FILL_BLANK con opciones,
// LISTEN_MULTIPLE_CHOICE, ERROR_CORRECTION y READING_COMPREHENSION.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { shuffleOptions } from '@/lib/exercise-utils';
import type { AnswerFeedback, AnswerPayload } from '@/lib/types';

interface Props {
  options: string[];
  feedback: AnswerFeedback | null;
  onChange: (payload: AnswerPayload | null) => void;
}

export function ChoiceInput({ options, feedback, onChange }: Props) {
  // Se barajan al montar: el orden cambia en cada sesión
  const shuffled = useMemo(() => shuffleOptions(options), [options]);
  const [selected, setSelected] = useState<number | null>(null);
  const locked = feedback !== null;

  function select(index: number) {
    if (locked) return;
    setSelected(index);
    onChange({ index });
  }

  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {shuffled.map((o, i) => {
        const isSelected = selected === o.index;
        const isCorrect = locked && o.label === feedback.correct_answer;
        const isWrong = locked && isSelected && !feedback.correct;
        return (
          <Pressable
            key={o.index}
            onPress={() => select(o.index)}
            disabled={locked}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled: locked }}
            style={({ pressed }) => [
              styles.option,
              isSelected && styles.selected,
              isCorrect && styles.correct,
              isWrong && styles.wrong,
              locked && !isCorrect && !isWrong && styles.dim,
              pressed && !locked && styles.pressed,
            ]}
          >
            <View style={[styles.key, isSelected && styles.keySelected]}>
              <Text style={[styles.keyText, isSelected && styles.keyTextSelected]}>{String.fromCharCode(65 + i)}</Text>
            </View>
            <Text style={styles.optionText}>{o.label}</Text>
            {isCorrect && <MaterialCommunityIcons name="check-circle" size={24} color={colors.success} />}
            {isWrong && <MaterialCommunityIcons name="close-circle" size={24} color={colors.error} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    padding: 12,
    borderRadius: radius,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  pressed: { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
  selected: { borderColor: colors.primary, backgroundColor: colors.selectedBg },
  correct: { borderColor: colors.success, backgroundColor: colors.successBg },
  wrong: { borderColor: colors.error, backgroundColor: colors.errorBg },
  dim: { opacity: 0.55 },
  key: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  keyText: { fontWeight: '800', color: colors.muted },
  keyTextSelected: { color: colors.cream },
  optionText: { flex: 1, fontSize: 16, color: colors.text, fontWeight: '600' },
});
