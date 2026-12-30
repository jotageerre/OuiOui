// Feedback educativo tras cada respuesta: nunca solo "Incorrecto".
// Muestra tu respuesta, la solución, el porqué, el dictado palabra a palabra, el concepto «À revoir»
// con «Ver regla» y, si el servidor añadió un replay, el aviso de que habrá otro ejercicio del mismo punto.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import type { AnswerFeedback, DictationDiff } from '@/lib/types';
import { addFavorite } from '@/lib/personal';
import { SaveFavorite } from '../SaveFavorite';
import { Button } from '../ui';
import { StructuresCard } from './StructuresCard';
import { t } from '@/i18n/core';

interface Props {
  feedback: AnswerFeedback;
  onContinue: () => void;
  continueLabel: string;
  loading?: boolean;
  // En "Fais une phrase" no hay una única solución: se enseña siempre un ejemplo
  exampleAnswer?: boolean;
  /** Lo que escribió el alumno (respuestas de texto), para compararlo con la solución */
  given?: string | null;
  /** Tipo de ejercicio: «Transformation» correcta → se puede guardar la frase obtenida */
  exerciseType?: string;
  exerciseId?: number;
}

export function FeedbackPanel({ feedback, onContinue, continueLabel, loading, exampleAnswer, given, exerciseType, exerciseId }: Props) {
  const slide = useState(() => new Animated.Value(40))[0];
  // ⭐ Guardar (favoritos): la corrección o la regla. Guardar no añade nada al repaso.
  const [saved, setSaved] = useState<{ rule?: boolean; correction?: boolean }>({});
  const save = (what: 'rule' | 'correction') => {
    setSaved((cur) => ({ ...cur, [what]: true }));
    const p = what === 'rule' && feedback.concept
      ? addFavorite({ kind: 'rule', text_fr: feedback.concept.label, detail: feedback.explanation, topic_id: feedback.concept.topic_id, source: 'feedback' })
      : addFavorite({ kind: 'correction', text_fr: feedback.correct_answer, detail: given?.trim() || null, source: 'feedback' });
    p.catch(() => setSaved((cur) => ({ ...cur, [what]: false })));
  };
  const ok = feedback.correct;

  useEffect(() => {
    Animated.spring(slide, { toValue: 0, friction: 7, useNativeDriver: true }).start();
  }, [slide]);

  return (
    <Animated.View
      style={[styles.panel, ok ? styles.ok : styles.ko, { transform: [{ translateY: slide }] }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <View style={styles.header}>
        <MaterialCommunityIcons name={ok ? 'check-circle' : 'close-circle'} size={30} color={ok ? colors.success : colors.error} />
        <Text style={[styles.title, { color: ok ? colors.success : colors.error }]}>
          {ok ? t('session.feedback.correct') : t('session.feedback.wrong')}
        </Text>
        {ok && feedback.xp > 0 && <Text style={styles.xp}>+{feedback.xp} XP</Text>}
      </View>

      {feedback.accent_warning && (
        <Text style={styles.warning}>{t('session.feedback.accentWarning', { form: feedback.matched ?? feedback.correct_answer })}</Text>
      )}
      {feedback.accent_error && (
        <Text style={styles.warning}>{t('session.feedback.accentError', { form: feedback.matched ?? feedback.correct_answer })}</Text>
      )}
      {ok && feedback.flexible && <Text style={styles.note}>{t('session.feedback.flexible')}</Text>}
      {ok && feedback.equivalent && !feedback.flexible && !feedback.accent_warning && (
        <Text style={styles.note}>{t('session.feedback.equivalent', { form: feedback.correct_answer })}</Text>
      )}
      {/* Emparejar: cuántas parejas estaban bien (el detalle se ve en las columnas) */}
      {!ok && feedback.pair_results && feedback.pair_results.length > 0 && (
        <Text style={styles.note}>{t('session.feedback.pairsScore', {
          n: String(feedback.pair_results.filter((p) => p.correct).length), total: String(feedback.pair_results.length) })}</Text>
      )}

      <ScrollView style={styles.details} contentContainerStyle={{ gap: 8 }} nestedScrollEnabled>
        {/* Dictado: palabra a palabra (sustituye a «tu respuesta») */}
        {feedback.dictation && feedback.dictation.total_words > 0 && <DictationView diff={feedback.dictation} />}
        {feedback.dictation && feedback.dictation.total_words > 0 && (
          <SaveFavorite kind="phrase" source="dictation" refId={exerciseId ? `exercise:${exerciseId}` : null} label={t('personal.favorites.savePhrase')}
            text={feedback.dictation.tokens.map((x) => x.expected).filter(Boolean).join(' ')} />
        )}
        {ok && exerciseType === 'TRANSFORM_SENTENCE' && !!(feedback.matched ?? feedback.correct_answer) && (
          <SaveFavorite kind="phrase" source="transformation" refId={exerciseId ? `exercise:${exerciseId}` : null} label={t('personal.favorites.savePhrase')}
            text={feedback.matched ?? feedback.correct_answer} />
        )}

        {!ok && !feedback.dictation && !!given?.trim() && (
          <View style={styles.solution}>
            <Text style={styles.solutionLabel}>{t('loop.feedback.yourAnswer')}</Text>
            <Text style={[styles.solutionText, styles.givenText]}>{given.trim()}</Text>
          </View>
        )}

        {(!ok || exampleAnswer) && feedback.correct_answer !== '' && (
          <View style={styles.solution}>
            <Text style={styles.solutionLabel}>{exampleAnswer ? t('session.feedback.example') : t('loop.feedback.correctAnswer')}</Text>
            <Text style={styles.solutionText}>{feedback.correct_answer}</Text>
            {!ok && !exampleAnswer && (
              <Pressable onPress={() => !saved.correction && save('correction')} hitSlop={6} accessibilityRole="button" style={styles.star}>
                <Text style={styles.starText}>{saved.correction ? '★' : '☆'} {t('personal.favorites.saveCorrection')}</Text>
              </Pressable>
            )}
          </View>
        )}

        {!!feedback.explanation && (
          <View style={{ gap: 2 }}>
            {!ok && <Text style={styles.solutionLabel}>{t('loop.feedback.why')}</Text>}
            <Text style={styles.explanation}>{feedback.explanation}</Text>
          </View>
        )}

        {/* Errores de estructura y estructuras bien usadas: solo lo que detectó el servidor */}
        <StructuresCard bare issues={feedback.issues} used={ok ? feedback.structures : []} />

        {/* Concepto fallado: queda en el Carnet d'erreurs; la regla se puede abrir sin perder la sesión */}
        {!ok && feedback.concept && (
          <View style={styles.revoir}>
            <Text style={styles.revoirText} numberOfLines={2}>📌 {t('loop.feedback.toReview', { label: feedback.concept.label })}</Text>
            {feedback.concept.topic_id !== null && (
              <Pressable
                onPress={() => router.push(`/grammar/${feedback.concept?.topic_id}`)}
                style={styles.rule}
                accessibilityRole="link"
                hitSlop={6}
              >
                <Text style={styles.ruleText}>{t('loop.feedback.seeRule')}</Text>
              </Pressable>
            )}
            <Pressable onPress={() => !saved.rule && save('rule')} hitSlop={6} accessibilityRole="button">
              <Text style={styles.starText}>{saved.rule ? '★' : '☆'} {t('personal.favorites.saveRule')}</Text>
            </Pressable>
          </View>
        )}
        {!ok && feedback.replay && <Text style={styles.note}>🔁 {t('loop.feedback.replay')}</Text>}
      </ScrollView>

      <Button title={continueLabel} onPress={onContinue} loading={loading} variant={ok ? 'success' : 'primary'} />
    </Animated.View>
  );
}

// Dictado palabra a palabra: acento / ortografía / otra palabra / falta / sobra
function DictationView({ diff }: { diff: DictationDiff }) {
  return (
    <View style={styles.solution}>
      <Text style={styles.solutionLabel}>{t('loop.dictation.title')}</Text>
      <View style={styles.tokens}>
        {diff.tokens.map((tok, i) => {
          if (tok.op === 'ok') return <Text key={i} style={styles.tokOk}>{tok.expected}</Text>;
          const label = t(`loop.dictation.${tok.op}`);
          return (
            <View key={i} style={styles.tokBad} accessibilityLabel={`${tok.given ?? ''} → ${tok.expected ?? ''} (${label})`}>
              {!!tok.given && <Text style={styles.tokGiven}>{tok.given}</Text>}
              {!!tok.expected && <Text style={styles.tokExpected}>{tok.expected}</Text>}
              <Text style={styles.tokOp}>{label}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.tokScore}>
        {t('loop.dictation.score', { correct: String(diff.correct_words), total: String(diff.total_words) })} · {t('loop.dictation.ignored')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius, padding: 16, borderWidth: 2, gap: 8 },
  ok: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  ko: { backgroundColor: colors.errorBg, borderColor: colors.errorBorder },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 20, fontWeight: '900', flex: 1 },
  xp: {
    backgroundColor: colors.gold,
    color: colors.primaryDark,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  warning: { color: colors.warning, fontWeight: '700' },
  note: { color: colors.text, fontWeight: '600' },
  solution: { backgroundColor: colors.card, borderRadius: 12, padding: 10, gap: 2 },
  solutionLabel: { color: colors.muted, fontWeight: '700', fontSize: 12, textTransform: 'uppercase' },
  solutionText: { color: colors.text, fontWeight: '800', fontSize: 17 },
  explanation: { color: colors.text, lineHeight: 21 },
  details: { maxHeight: 300 },
  star: { marginTop: 4 },
  starText: { color: colors.gold, fontWeight: '800' },
  givenText: { color: colors.error, textDecorationLine: 'line-through', fontWeight: '700' },
  revoir: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  revoirText: { color: colors.text, fontWeight: '800', flexShrink: 1 },
  rule: { borderWidth: 2, borderColor: colors.primary, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  ruleText: { color: colors.primary, fontWeight: '800' },
  tokens: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'flex-start', marginTop: 4 },
  tokOk: { color: colors.text, fontSize: 16, fontWeight: '600', paddingVertical: 2 },
  tokBad: { alignItems: 'center', backgroundColor: colors.errorBg, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  tokGiven: { color: colors.error, textDecorationLine: 'line-through', fontSize: 15 },
  tokExpected: { color: colors.success, fontWeight: '900', fontSize: 16 },
  tokOp: { color: colors.muted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  tokScore: { color: colors.muted, fontSize: 12, marginTop: 4 },
});
