// Entrada escrita: traducciones, conjugación, dictado, huecos sin opciones.
// Incluye una barra con los caracteres franceses que no están en un teclado español.
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import type { AnswerFeedback, AnswerPayload } from '@/lib/types';
import { t } from '@/i18n/core';

const FRENCH_CHARS = ['é', 'è', 'ê', 'à', 'â', 'ç', 'ù', 'û', 'ô', 'î', 'ï', 'ë', 'œ', '’', '«', '»'];

interface Props {
  feedback: AnswerFeedback | null;
  onChange: (payload: AnswerPayload | null) => void;
  placeholder: string;
  multiline?: boolean;
  frenchKeys?: boolean; // mostrar la barra de acentos (respuestas en francés)
  onFocus?: () => void;
}

export function TextAnswerInput({ feedback, onChange, placeholder, multiline, frenchKeys, onFocus }: Props) {
  const [value, setValue] = useState('');
  const selection = useRef({ start: 0, end: 0 });
  const locked = feedback !== null;

  function update(text: string) {
    setValue(text);
    onChange(text.trim() ? { text } : null);
  }

  // Inserta el carácter en la posición del cursor
  function insert(ch: string) {
    if (locked) return;
    const { start, end } = selection.current;
    const next = value.slice(0, start) + ch + value.slice(end);
    selection.current = { start: start + ch.length, end: start + ch.length };
    update(next);
  }

  return (
    <View>
      <TextInput
        value={value}
        onChangeText={update}
        onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
        onFocus={onFocus}
        editable={!locked}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        autoCapitalize="sentences"
        autoCorrect={false}
        spellCheck={false}
        accessibilityLabel={placeholder}
        style={[
          styles.input,
          multiline && styles.multiline,
          locked && (feedback.correct ? styles.correct : styles.wrong),
        ]}
      />
      {frenchKeys && !locked && (
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.keys}>
          {FRENCH_CHARS.map((ch) => (
            <Pressable
              key={ch}
              onPress={() => insert(ch)}
              style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
              accessibilityRole="button"
              accessibilityLabel={t('session.input.insertChar', { ch })}
            >
              <Text style={styles.keyText}>{ch}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 54,
    fontSize: 18,
    color: colors.text,
  },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  correct: { borderColor: colors.success, backgroundColor: colors.successBg },
  wrong: { borderColor: colors.error, backgroundColor: colors.errorBg },
  keys: { gap: 6, paddingVertical: 8 },
  key: {
    minWidth: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: { backgroundColor: colors.selectedBg },
  keyText: { fontSize: 18, fontWeight: '700', color: colors.primaryDark },
});
