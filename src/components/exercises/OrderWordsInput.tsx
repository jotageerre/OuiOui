// ORDER_WORDS: se pulsan las fichas para construir la frase en orden
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { joinTokens, shuffle } from '@/lib/exercise-utils';
import type { AnswerFeedback, AnswerPayload } from '@/lib/types';
import { t } from '@/i18n/core';

interface Props {
  tokens: string[];
  feedback: AnswerFeedback | null;
  onChange: (payload: AnswerPayload | null) => void;
}

interface Tile {
  id: number; // único aunque haya palabras repetidas
  text: string;
}

export function OrderWordsInput({ tokens, feedback, onChange }: Props) {
  const tiles = useMemo<Tile[]>(() => shuffle(tokens.map((text, id) => ({ id, text }))), [tokens]);
  const [chosen, setChosen] = useState<Tile[]>([]);
  const locked = feedback !== null;

  function update(next: Tile[]) {
    setChosen(next);
    onChange(next.length ? { text: joinTokens(next.map((t) => t.text)) } : null);
  }

  const add = (tile: Tile) => !locked && update([...chosen, tile]);
  const remove = (tile: Tile) => !locked && update(chosen.filter((t) => t.id !== tile.id));
  const isChosen = (tile: Tile) => chosen.some((t) => t.id === tile.id);

  return (
    <View>
      {/* Línea de respuesta */}
      <View
        style={[styles.answer, locked && (feedback.correct ? styles.correct : styles.wrong)]}
        accessibilityLabel={chosen.length ? t('session.input.yourOrder', { text: joinTokens(chosen.map((x) => x.text)) }) : t('session.input.emptyOrder')}
      >
        {chosen.length === 0 && <Text style={styles.placeholder}>{t('misc.tapInOrder')}</Text>}
        {chosen.map((tile) => (
          <Pressable key={tile.id} onPress={() => remove(tile)} disabled={locked} style={[styles.tile, styles.tileChosen]}
            accessibilityRole="button" accessibilityLabel={t('session.input.removeTile', { text: tile.text })}>
            <Text style={styles.tileText}>{tile.text}</Text>
          </Pressable>
        ))}
      </View>

      {/* Banco de fichas; las usadas dejan su hueco para no mover el resto */}
      <View style={styles.bank}>
        {tiles.map((tile) =>
          isChosen(tile) ? (
            <View key={tile.id} style={[styles.tile, styles.tileGhost]}>
              <Text style={[styles.tileText, { opacity: 0 }]}>{tile.text}</Text>
            </View>
          ) : (
            <Pressable key={tile.id} onPress={() => add(tile)} disabled={locked}
              style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              accessibilityRole="button" accessibilityLabel={t('session.input.addTile', { text: tile.text })}>
              <Text style={styles.tileText}>{tile.text}</Text>
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  answer: {
    minHeight: 64,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  correct: { borderStyle: 'solid', borderColor: colors.success, backgroundColor: colors.successBg },
  wrong: { borderStyle: 'solid', borderColor: colors.error, backgroundColor: colors.errorBg },
  placeholder: { color: colors.muted },
  bank: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16, justifyContent: 'center' },
  tile: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  tileChosen: { borderColor: colors.primary, backgroundColor: colors.selectedBg },
  tileGhost: { backgroundColor: colors.border, borderColor: colors.border },
  pressed: { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
  tileText: { fontSize: 17, fontWeight: '700', color: colors.text },
});
