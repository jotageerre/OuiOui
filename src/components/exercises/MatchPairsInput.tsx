// MATCH_PAIRS (genérico): se toca un elemento de cada columna para emparejarlos (tap → tap, accesible).
// Tocar un elemento ya emparejado deshace su pareja. Sirve para palabra ↔ traducción, situación ↔ consejo,
// expresión ↔ función o, en modo audio, audio ↔ significado (la columna izquierda se escucha).
// Tras corregir, el servidor devuelve el resultado de cada pareja: verde / rojo y la pareja correcta.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { shuffle } from '@/lib/exercise-utils';
import { blockSfxFor } from '@/lib/sound';
import { speechDurationMs } from '@/lib/sound-core';
import type { AnswerFeedback, AnswerPayload, PairResult } from '@/lib/types';
import { t } from '@/i18n/core';

// Un color por pareja para ver qué va con qué
const PAIR_COLORS = ['#DBEAFE', '#FEF3C7', '#FCE7F3', '#DCFCE7', '#EDE9FE', '#FFE4E6'];

interface Props {
  left: string[];
  right: string[];
  /** Modo audio: la columna izquierda se escucha y su texto se muestra al corregir. */
  leftAudio?: boolean;
  feedback: AnswerFeedback | null;
  onChange: (payload: AnswerPayload | null) => void;
}

function speakFrench(text: string) {
  Speech.stop();
  blockSfxFor(speechDurationMs(text));
  Speech.speak(text, { language: 'fr-FR', rate: 0.9 });
}

export function MatchPairsInput({ left, right, leftAudio, feedback, onChange }: Props) {
  const rightShuffled = useMemo(() => shuffle(right), [right]);
  const [pairs, setPairs] = useState<[string, string][]>([]);
  const [pendingLeft, setPendingLeft] = useState<string | null>(null);
  const locked = feedback !== null;
  const results: PairResult[] = feedback?.pair_results ?? [];
  const resultOf = (side: 0 | 1, value: string) => results.find((r) => (side === 0 ? r.left : r.right) === value);
  const audioIndex = (value: string) => left.indexOf(value) + 1;

  function update(next: [string, string][]) {
    setPairs(next);
    onChange(next.length === left.length ? { pairs: next } : null);
  }

  const pairIndexOf = (side: 0 | 1, value: string) => pairs.findIndex((p) => p[side] === value);

  function pressLeft(value: string) {
    if (leftAudio) speakFrench(value);   // en modo audio se puede volver a escuchar también tras corregir
    if (locked) return;
    const i = pairIndexOf(0, value);
    if (i >= 0) return update(pairs.filter((_, j) => j !== i));
    setPendingLeft((p) => (p === value ? null : value));
  }

  function pressRight(value: string) {
    if (locked) return;
    const i = pairIndexOf(1, value);
    if (i >= 0) return update(pairs.filter((_, j) => j !== i));
    if (pendingLeft) {
      update([...pairs, [pendingLeft, value]]);
      setPendingLeft(null);
    }
  }

  const itemStyle = (side: 0 | 1, value: string) => {
    // Corregido: cada pareja en verde o rojo según el servidor
    const r = locked ? resultOf(side, value) : undefined;
    if (r) return r.correct ? styles.itemOk : styles.itemKo;
    const i = pairIndexOf(side, value);
    if (i >= 0) return { backgroundColor: PAIR_COLORS[i % PAIR_COLORS.length], borderColor: colors.primary };
    if (side === 0 && pendingLeft === value) return styles.pending;
    return null;
  };

  const hint = pendingLeft
    ? (leftAudio ? t('session.pairs.pendingAudio', { n: String(audioIndex(pendingLeft)) }) : t('session.pairs.pending', { word: pendingLeft }))
    : (leftAudio ? t('session.pairs.hintAudio') : t('session.pairs.hint'));
  const wrongPairs = results.filter((r) => !r.correct);

  return (
    <View>
      {!locked && <Text style={styles.hint}>{hint}</Text>}
      <View style={styles.columns}>
        <View style={styles.column}>
          {left.map((value) => {
            const r = locked ? resultOf(0, value) : undefined;
            // En modo audio el texto se descubre al corregir
            const label = leftAudio && !locked ? t('session.pairs.audioItem', { n: String(audioIndex(value)) }) : value;
            return (
              <Pressable key={value} onPress={() => pressLeft(value)} disabled={locked && !leftAudio}
                style={[styles.item, itemStyle(0, value)]} accessibilityRole="button"
                accessibilityState={{ selected: pendingLeft === value }}
                accessibilityLabel={leftAudio && !locked ? t('session.pairs.a11yAudio', { n: String(audioIndex(value)) }) : value}>
                {leftAudio && <MaterialCommunityIcons name="volume-high" size={20} color={colors.primary} />}
                <Text style={styles.itemText}>{label}</Text>
                {r && <MaterialCommunityIcons name={r.correct ? 'check' : 'close'} size={16} color={r.correct ? colors.success : colors.error} />}
              </Pressable>
            );
          })}
        </View>
        <View style={styles.column}>
          {rightShuffled.map((value) => (
            <Pressable key={value} onPress={() => pressRight(value)} disabled={locked}
              style={[styles.item, itemStyle(1, value)]} accessibilityRole="button" accessibilityLabel={value}>
              <Text style={styles.itemText}>{value}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {/* Parejas falladas: cuál era la correcta */}
      {locked && wrongPairs.length > 0 && (
        <View style={styles.fixes}>
          {wrongPairs.map((r) => (
            <Text key={r.left} style={styles.fix}>
              <Text style={styles.fixLeft}>{r.left}</Text> → {t('session.feedback.expected', { text: r.expected ?? '' })}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { color: colors.muted, marginBottom: 10, textAlign: 'center' },
  columns: { flexDirection: 'row', gap: 10, borderRadius: radius, padding: 4 },
  column: { flex: 1, gap: 10 },
  item: {
    minHeight: 56,
    padding: 10,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  pending: { borderColor: colors.accent, backgroundColor: '#FFF1F1' },
  itemOk: { borderColor: colors.successBorder, backgroundColor: colors.successBg },
  itemKo: { borderColor: colors.errorBorder, backgroundColor: colors.errorBg },
  itemText: { fontWeight: '700', color: colors.text, textAlign: 'center', flexShrink: 1 },
  fixes: { marginTop: 10, gap: 4 },
  fix: { color: colors.text, lineHeight: 20 },
  fixLeft: { fontWeight: '800' },
});
