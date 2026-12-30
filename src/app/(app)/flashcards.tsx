// Repaso activo con repetición espaciada (FSRS en el servidor).
// Secuencia: pregunta → esfuerzo → mostrar respuesta → feedback → Otra vez / Difícil / Bien / Fácil.
// Los intervalos bajo cada botón los calcula el planificador real (vista previa del servidor).
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Alert, Animated, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AudioButton, Banner } from '@/components/kit';
import { useKeyboardHeight } from '@/components/KeyboardAware';
import { Mascot } from '@/components/Mascot';
import { ReportSheet } from '@/components/ReportSheet';
import { Button, ProgressBar } from '@/components/ui';
import { ratingButtons } from '@/constants/learning';
import { colors, radius, shadow } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { playFrench, stopFrench } from '@/lib/audio';
import { shuffle } from '@/lib/exercise-utils';
import { checkTyped, formatInterval, withoutArticle } from '@/lib/srs';
import type { QueueCard, Rating } from '@/lib/study-types';
import { getReviewQueue, reviewCard } from '@/lib/vocab';
import { userMessage } from '@/lib/errors';
import { useI18n } from '@/i18n';

/** Hora actual para medir la duración de cada repaso (fuera del render). */
const nowMs = () => Date.now();

type Phase = 'question' | 'answer';

export default function FlashcardsScreen() {
  const { t } = useI18n();
  const [reporting, setReporting] = useState(false);
  const params = useLocalSearchParams<{ deckId?: string; extra?: string }>();
  const deckId = params.deckId ? Number(params.deckId) : null;
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { prefs, addXp, refreshReviewCounts } = useGame();

  const [queue, setQueue] = useState<QueueCard[] | null>(null);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState<Phase>('question');
  const [typed, setTyped] = useState('');
  const [choice, setChoice] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<'correct' | 'accent' | 'wrong' | null>(null);
  const [stats, setStats] = useState({ reviewed: 0, again: 0, xp: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extraNew, setExtraNew] = useState(params.extra ? Number(params.extra) : 0);
  const startedAt = useRef(0); // se fija al mostrar cada tarjeta
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const flip = useState(() => new Animated.Value(1))[0];

  const load = useCallback(async (opts: { extra?: number; ahead?: boolean } = {}) => {
    try {
      let q = await getReviewQueue({ deckId, extraNew: opts.extra ?? extraNew, learnAheadMinutes: opts.ahead ? 20 : 0 });
      // Sin nada vencido: se adelantan las tarjetas en pasos de aprendizaje (1–10 min)
      if (q.cards.length === 0 && !opts.ahead) q = await getReviewQueue({ deckId, extraNew: opts.extra ?? extraNew, learnAheadMinutes: 20 });
      setError(null);
      setQueue(q.cards);
      setTotal((t) => t + q.cards.length);
    } catch (e) {
      setError(userMessage(e, 'loadReviews'));
      setQueue([]);
    }
  }, [deckId, extraNew]);

  const firstLoad = useRef(load);
  useEffect(() => {
    void Promise.resolve().then(() => firstLoad.current()); // solo al abrir
    return () => stopFrench();
  }, []);

  const current = queue?.[0] ?? null;
  const choices = useMemo(() => (current?.choices ? shuffle(current.choices) : []), [current]);
  const checkable = current ? current.mode !== 'recall' && current.mode !== 'sentence' : false;

  // Cada tarjeta nueva: estado limpio (ajuste durante el render, sin efecto en cascada)…
  const [shownCard, setShownCard] = useState(current);
  if (current !== shownCard) {
    setShownCard(current);
    setPhase('question');
    setTyped('');
    setChoice(null);
    setVerdict(null);
  }
  // …y efectos externos: cronómetro, animación y, en modo escucha, el audio suena solo
  useEffect(() => {
    if (!current) return;
    startedAt.current = nowMs();
    flip.setValue(1);
    if (current.mode === 'listen') {
      playFrench(current.card.french, { url: current.card.audio_word_url, ref: { kind: 'card_word', id: current.card.id } });
    }
  }, [current, flip]);

  // Salir a mitad pide confirmación
  const confirmExit = useCallback(() => {
    if (!queue || queue.length === 0 || stats.reviewed === 0) return router.back();
    Alert.alert(t('vocab.cards.endTitle'), t('vocab.cards.endBody'), [
      { text: t('vocab.cards.keepGoing'), style: 'cancel' },
      { text: t('vocab.cards.exit'), onPress: () => router.back() },
    ]);
  }, [queue, stats.reviewed]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        confirmExit();
        return true;
      });
      return () => sub.remove();
    }, [confirmExit]),
  );

  function reveal(v: 'correct' | 'accent' | 'wrong' | null) {
    Keyboard.dismiss();
    setVerdict(v);
    flip.setValue(0);
    Animated.spring(flip, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
    setPhase('answer');
    // Al ver la respuesta se oye la palabra (refuerza la asociación sonido-forma)
    if (current && current.mode !== 'listen') {
      playFrench(current.card.french, { url: current.card.audio_word_url, ref: { kind: 'card_word', id: current.card.id } }).catch(() => {});
    }
  }

  function check() {
    if (!current) return;
    if (current.mode === 'choice_meaning' || current.mode === 'listen') {
      if (!choice) return;
      return reveal(choice === current.card.spanish ? 'correct' : 'wrong');
    }
    const expected = current.mode === 'cloze' ? withoutArticle(current.card.french) : current.card.french;
    reveal(checkTyped(typed, expected));
  }

  function rate(rating: Rating) {
    if (!current) return;
    const card = current;
    const correct = checkable ? verdict !== 'wrong' : null;
    const finalRating: Rating = correct === false ? 1 : rating;
    const duration = nowMs() - startedAt.current;
    stopFrench();
    // Los repasos se envían en orden; la interfaz avanza sin esperar a la red
    sending.current = sending.current
      .then(() => reviewCard({ cardId: card.card.id, rating: finalRating, mode: card.mode, correct, durationMs: duration, deckId: card.deck_id }))
      .then((res) => {
        if (res.xp > 0) {
          addXp(res.xp);
          setStats((s) => ({ ...s, xp: s.xp + res.xp }));
        }
      })
      .catch((e) => setError(userMessage(e, 'saveReview')));
    setStats((s) => ({ ...s, reviewed: s.reviewed + 1, again: s.again + (finalRating === 1 ? 1 : 0) }));
    setQueue((q) => (q ? q.slice(1) : q));
  }

  // Cola vacía: se piden las tarjetas en aprendizaje que vencen en breve (vista previa fresca)
  const fetchingMore = useRef(false);
  useEffect(() => {
    if (!queue || queue.length > 0 || stats.reviewed === 0 || fetchingMore.current) return;
    fetchingMore.current = true;
    sending.current
      .then(() => {
        setLoadingMore(true);
        return getReviewQueue({ deckId, learnAheadMinutes: 20, extraNew });
      })
      .then((q) => {
        if (q.cards.length > 0) {
          setQueue(q.cards);
          setTotal((t) => t + q.cards.length);
        }
      })
      .catch(() => {})
      .finally(() => {
        fetchingMore.current = false;
        setLoadingMore(false);
        refreshReviewCounts();
      });
  }, [queue, stats.reviewed]); // eslint-disable-line react-hooks/exhaustive-deps -- solo al vaciarse la cola

  // ------------------------------------------------------------ vistas
  if (queue === null) {
    return (
      <Centered>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.muted}>{t('vocab.cards.preparing')}</Text>
      </Centered>
    );
  }

  if (!current) {
    const accuracy = stats.reviewed ? Math.round(100 * (stats.reviewed - stats.again) / stats.reviewed) : 0;
    return (
      <Centered>
        {loadingMore ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : (
          <>
            <Mascot mood={stats.reviewed > 0 ? 'cheer' : 'idle'} size={120}
              message={stats.reviewed > 0 ? t('vocab.review.doneToday') : t('vocab.cards.nothingNow')} />
            {stats.reviewed > 0 && (
              <View style={styles.summary}>
                <Summary label={t('vocab.cards.reviewed')} value={String(stats.reviewed)} color={colors.primary} />
                <Summary label={t('vocab.cards.remembered')} value={`${accuracy} %`} color={colors.success} />
                <Summary label={t('vocab.cards.xp')} value={`+${stats.xp}`} color={colors.gold} />
              </View>
            )}
            {error && <Banner tone="error" message={error} />}
            <Button title={t('common.back')} onPress={() => router.back()} variant="primary" icon="check" />
            <Button
              title={t('vocab.review.learnFive')}
              variant="secondary"
              icon="plus"
              onPress={() => {
                const next = extraNew + 5;
                setExtraNew(next);
                setQueue(null);
                load({ extra: next });
              }}
            />
          </>
        )}
      </Centered>
    );
  }

  const card = current.card;
  const progress = total ? stats.reviewed / Math.max(total, stats.reviewed + queue.length) : 0;
  const flipStyle = {
    transform: [{ perspective: 800 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ['80deg', '0deg'] }) }],
    opacity: flip.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
  };
  // recall y sentence: el alumno se autoevalúa (la traducción libre no se corrige automáticamente)
  const needsAnswer = current.mode !== 'recall' && current.mode !== 'sentence';
  const canCheck = current.mode === 'choice_meaning' || current.mode === 'listen' ? !!choice : typed.trim().length > 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.topBar}>
        <Pressable onPress={confirmExit} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel={t('vocab.cards.exitA11y')}>
          <MaterialCommunityIcons name="close" size={26} color={colors.muted} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <ProgressBar value={progress} color={colors.success} height={12} />
        </View>
        <Text style={styles.counter}>{queue.length}</Text>
        <Pressable onPress={() => setReporting(true)} hitSlop={8} style={styles.close} accessibilityRole="button"
          accessibilityLabel={t('vocab.cards.reportA11y')}>
          <MaterialCommunityIcons name="dots-horizontal" size={24} color={colors.muted} />
        </Pressable>
      </View>
      <ReportSheet visible={reporting} target={{ type: 'card', id: card.id }} onClose={() => setReporting(false)} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.modeLabel}>{t(`vocab.cards.mode.${current.mode}`)}{current.state === 0 ? t('vocab.cards.newTag') : ''}</Text>

        {/* ---------------- PREGUNTA ---------------- */}
        {phase === 'question' && (
          <View style={styles.card}>
            {current.mode === 'recall' || current.mode === 'choice_meaning' ? (
              <>
                <Text style={styles.big}>{card.french}</Text>
                <AudioButton text={card.french} url={card.audio_word_url} audioRef={{ kind: 'card_word', id: card.id }} />
                <Text style={styles.question}>{t('vocab.cards.whatMeans')}</Text>
              </>
            ) : current.mode === 'listen' ? (
              <>
                <AudioButton text={card.french} url={card.audio_word_url} audioRef={{ kind: 'card_word', id: card.id }} size={40} label={t('vocab.cards.listenWord')} />
                <AudioButton text={card.french} url={card.audio_word_url} audioRef={{ kind: 'card_word', id: card.id }} size={24} slow label={t('vocab.cards.listenSlow')} />
                <Text style={styles.question}>{t('vocab.cards.whatHeard')}</Text>
              </>
            ) : current.mode === 'sentence' ? (
              <>
                <Text style={styles.cloze}>{card.example_fr}</Text>
                <AudioButton text={card.example_fr} url={card.audio_example_url} audioRef={{ kind: 'card_example', id: card.id }} size={22} label={t('vocab.cards.listenExample')} />
                <Text style={styles.question}>{t('vocab.cards.translateSentence')}</Text>
              </>
            ) : current.mode === 'produce' ? (
              <>
                <Text style={styles.big}>{card.spanish}</Text>
                <Text style={styles.question}>{t('vocab.cards.howFrench')}</Text>
              </>
            ) : (
              <>
                <Text style={styles.cloze}>{current.cloze}</Text>
                <Text style={styles.hint}>{card.example_es}</Text>
                <Text style={styles.question}>{t('vocab.cards.missingWord')}</Text>
              </>
            )}
          </View>
        )}

        {phase === 'question' && (current.mode === 'choice_meaning' || current.mode === 'listen') && (
          <View style={{ gap: 10 }}>
            {choices.map((c) => (
              <Pressable key={c} onPress={() => setChoice(c)} style={[styles.choice, choice === c && styles.choiceSelected]}
                accessibilityRole="radio" accessibilityState={{ checked: choice === c }}>
                <Text style={styles.choiceText}>{c}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {phase === 'question' && current.mode !== 'choice_meaning' && current.mode !== 'listen' && (
          <TextInput
            value={typed}
            onChangeText={setTyped}
            placeholder={current.mode === 'recall' || current.mode === 'sentence' ? t('vocab.cards.typeTranslation') : t('vocab.cards.typeFrench')}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={() => (needsAnswer ? check() : reveal(null))}
            accessibilityLabel={t('conversation.yourAnswer')}
          />
        )}

        {/* ---------------- RESPUESTA ---------------- */}
        {phase === 'answer' && (
          <Animated.View style={[styles.card, styles.back, flipStyle]}>
            {verdict && (
              <View style={[styles.verdict, verdict === 'wrong' ? styles.verdictBad : styles.verdictGood]}>
                <MaterialCommunityIcons name={verdict === 'wrong' ? 'close-circle' : 'check-circle'} size={22}
                  color={verdict === 'wrong' ? colors.error : colors.success} />
                <Text style={[styles.verdictText, { color: verdict === 'wrong' ? colors.error : colors.success }]}>
                  {verdict === 'wrong' ? t('vocab.cards.notThat') : verdict === 'accent' ? t('vocab.cards.accentCare') : t('vocab.cards.correct')}
                </Text>
              </View>
            )}
            <View style={styles.wordRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.big}>{card.french}</Text>
                {prefs.showIpa && !!card.ipa && <Text style={styles.ipa}>{card.ipa}</Text>}
              </View>
              <AudioButton text={card.french} url={card.audio_word_url} audioRef={{ kind: 'card_word', id: card.id }} label={t('vocab.cards.listenWordShort')} />
            </View>
            <Text style={styles.meaning}>{card.spanish}</Text>
            {typed.trim() !== '' && (current.mode === 'recall' || current.mode === 'sentence') && <Text style={styles.yours}>{t('vocab.cards.yourAnswer', { text: typed })}</Text>}
            <View style={styles.example}>
              <View style={{ flex: 1 }}>
                <Text style={styles.exampleFr}>{card.example_fr}</Text>
                <Text style={styles.exampleEs}>{card.example_es}</Text>
              </View>
              <AudioButton text={card.example_fr} url={card.audio_example_url} audioRef={{ kind: 'card_example', id: card.id }} size={20} label={t('vocab.cards.listenExample')} />
            </View>
            {card.notes && <Text style={styles.notes}>{t('common.note', { text: card.notes })}</Text>}
          </Animated.View>
        )}
        {error && <Banner tone="error" message={error} />}
      </ScrollView>

      {/* ---------------- PIE ---------------- */}
      <View style={[styles.footer, { paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 10 }]}>
        {phase === 'question' ? (
          needsAnswer ? (
            <Button title={t('vocab.cards.check')} onPress={check} disabled={!canCheck} />
          ) : (
            <Button title={t('vocab.cards.showAnswer')} onPress={() => reveal(null)} variant="primary" />
          )
        ) : (
          <>
            {verdict === 'wrong' && <Text style={styles.forced}>{t('vocab.cards.forcedAgain')}</Text>}
            <View style={styles.ratings}>
              {ratingButtons.map((b) => {
                const disabled = verdict === 'wrong' && b.rating !== 1;
                const due = current.preview[(['again', 'hard', 'good', 'easy'] as const)[b.rating - 1]];
                return (
                  <Pressable
                    key={b.rating}
                    onPress={() => rate(b.rating)}
                    disabled={disabled}
                    style={({ pressed }) => [
                      styles.rating, { backgroundColor: b.color, borderBottomColor: b.edge },
                      disabled && { opacity: 0.3 }, pressed && { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={t('vocab.cards.ratingA11y', { label: b.label, hint: b.hint, interval: formatInterval(due) })}
                  >
                    <Text style={styles.ratingLabel}>{b.label}</Text>
                    <Text style={styles.ratingInterval}>{formatInterval(due)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Summary({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.summaryItem, { borderColor: color }]}>
      <Text style={[styles.summaryValue, { color }]}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function Centered({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.centered, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
      <Stack.Screen options={{ headerShown: false }} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, backgroundColor: colors.bg, alignItems: 'stretch', justifyContent: 'center', padding: 24, gap: 10 },
  muted: { color: colors.muted, textAlign: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingTop: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  counter: { fontWeight: '900', color: colors.muted, minWidth: 28, textAlign: 'right' },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  modeLabel: { alignSelf: 'center', color: colors.primary, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 26,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    minHeight: 220,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.border,
    ...shadow,
  },
  back: { alignItems: 'stretch', justifyContent: 'flex-start' },
  big: { fontSize: 32, fontWeight: '900', color: colors.primaryDark, textAlign: 'center' },
  question: { color: colors.muted, fontWeight: '700' },
  cloze: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center', lineHeight: 32 },
  hint: { color: colors.muted, fontStyle: 'italic', textAlign: 'center' },
  input: {
    minHeight: 56,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    fontSize: 19,
    color: colors.text,
  },
  choice: { minHeight: 54, borderRadius: radius, borderWidth: 2, borderBottomWidth: 4, borderColor: colors.border, backgroundColor: colors.card, padding: 12, justifyContent: 'center' },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.selectedBg },
  choiceText: { fontSize: 17, fontWeight: '700', color: colors.text },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 10 },
  verdictGood: { backgroundColor: colors.successBg },
  verdictBad: { backgroundColor: colors.errorBg },
  verdictText: { fontWeight: '900' },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ipa: { color: colors.muted, fontSize: 18, textAlign: 'center' },
  meaning: { fontSize: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  yours: { color: colors.muted, textAlign: 'center', fontStyle: 'italic' },
  example: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bg, borderRadius: 14, padding: 12 },
  exampleFr: { fontWeight: '700', color: colors.primaryDark, fontSize: 16 },
  exampleEs: { color: colors.muted, fontStyle: 'italic', marginTop: 2 },
  notes: { color: colors.text, backgroundColor: colors.warningBg, borderRadius: 12, padding: 10, overflow: 'hidden' },
  footer: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg, gap: 6 },
  forced: { textAlign: 'center', color: colors.error, fontWeight: '700' },
  ratings: { flexDirection: 'row', gap: 8 },
  rating: { flex: 1, minHeight: 62, borderRadius: 16, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  ratingLabel: { color: colors.cream, fontWeight: '900', fontSize: 15 },
  ratingInterval: { color: colors.cream, opacity: 0.9, fontSize: 12, fontWeight: '700' },
  summary: { flexDirection: 'row', gap: 10 },
  summaryItem: { flex: 1, alignItems: 'center', borderWidth: 2, borderRadius: radius, paddingVertical: 12, backgroundColor: colors.card },
  summaryValue: { fontSize: 22, fontWeight: '900' },
  summaryLabel: { color: colors.muted, fontWeight: '700', fontSize: 12 },
});
