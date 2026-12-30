// Detalle de un mazo: estadísticas, estudiar y lista de palabras.
// La traducción está oculta hasta tocar la palabra: la lista no es la forma
// principal de estudiar (eso es el repaso activo con FSRS).
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AudioButton, Banner } from '@/components/kit';
import { Button } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import * as cache from '@/lib/cache';
import type { CardState, DeckDetail } from '@/lib/study-types';
import { deleteDeck, getDeck } from '@/lib/vocab';
import { userMessage } from '@/lib/errors';
import { useI18n } from '@/i18n';

const STATE_LABEL: Record<CardState, { key: 'new' | 'learning' | 'review' | 'relearning'; color: string }> = {
  0: { key: 'new', color: colors.sky },
  1: { key: 'learning', color: colors.caution },
  2: { key: 'review', color: colors.success },
  3: { key: 'relearning', color: colors.accent },
};

export default function DeckScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ id: string; fresh?: string }>();
  const deckId = Number(params.id);
  const insets = useSafeAreaInsets();
  const { prefs } = useGame();
  const [deck, setDeck] = useState<DeckDetail | null>(() => cache.peek<DeckDetail>(`deck:${deckId}`));
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getDeck(deckId).then(setDeck).catch((e) => setError(userMessage(e, 'loadDeck')));
    }, [deckId]),
  );

  function confirmDelete() {
    Alert.alert(t('vocab.deck.deleteTitle'), t('vocab.deck.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('vocab.deck.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDeck(deckId);
            router.back();
          } catch (e) {
            Alert.alert(t('vocab.deck.deleteFailed'), userMessage(e, 'deleteDeck'));
          }
        },
      },
    ]);
  }

  if (!deck) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: t('vocab.deck.title') }} />
        {error ? <Banner tone="error" message={error} /> : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  const s = deck.stats;
  const toStudy = s.due + Math.min(s.new, prefs.dailyNewCards);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: deck.deck.title }} />
      <FlatList
        data={deck.cards}
        keyExtractor={(c) => String(c.id)}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 110 }]}
        initialNumToRender={15}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            {params.fresh === '1' && <Banner tone="success" message={t('vocab.deck.ready')} />}
            <View style={styles.head}>
              <Text style={styles.emoji}>{deck.deck.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{deck.deck.title}</Text>
                <Text style={styles.muted}>{deck.deck.topic} · {deck.deck.source === 'ai' ? t('vocab.deck.aiGenerated') : t('vocab.deck.ouioui')}</Text>
              </View>
              <View style={[styles.level, { backgroundColor: levelColors[deck.deck.level] }]}>
                <Text style={styles.levelText}>{deck.deck.level}</Text>
              </View>
            </View>
            <View style={styles.stats}>
              <Stat label={t('vocab.deck.statWords')} value={s.total} />
              <Stat label={t('vocab.deck.statNew')} value={s.new} />
              <Stat label={t('vocab.deck.statToday')} value={s.due} />
              <Stat label={t('vocab.deck.statMastered')} value={s.mastered} />
              <Stat label={t('vocab.deck.statStreak')} value={s.streak} />
            </View>
            <Text style={styles.listTitle}>{t('vocab.deck.listTitle')}</Text>
          </View>
        }
        renderItem={({ item }) => <WordRow card={item} showIpa={prefs.showIpa} />}
        ListFooterComponent={
          deck.deck.owned ? (
            <Button title={t('vocab.deck.deleteDeck')} onPress={confirmDelete} variant="secondary" icon="delete-outline" />
          ) : null
        }
      />
      <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
        <Button
          title={toStudy > 0 ? t('vocab.deck.studyNow', { count: String(toStudy) }) : t('vocab.deck.upToDate')}
          onPress={() => router.push({ pathname: '/flashcards', params: { deckId: String(deckId), ...(toStudy > 0 ? {} : { extra: '5' }) } })}
          variant="primary"
          icon="brain"
        />
      </View>
    </View>
  );
}

const WordRow = memo(function WordRow({ card, showIpa }: { card: DeckDetail['cards'][number]; showIpa: boolean }) {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);
  const state = card.state === null ? STATE_LABEL[0] : STATE_LABEL[card.state];
  return (
    <Pressable
      onPress={() => setRevealed((r) => !r)}
      style={styles.word}
      accessibilityRole="button"
      accessibilityLabel={revealed ? t('vocab.deck.cardRevealed', { french: card.french, meaning: card.spanish }) : t('vocab.deck.cardHidden', { french: card.french })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.french}>{card.french}</Text>
        {showIpa && !!card.ipa && <Text style={styles.ipa}>{card.ipa}</Text>}
        {revealed ? (
          <>
            <Text style={styles.spanish}>{card.spanish}</Text>
            <Text style={styles.example}>« {card.example_fr} »</Text>
          </>
        ) : (
          <Text style={styles.hidden}>••••••</Text>
        )}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <AudioButton text={card.french} url={card.audio_word_url} audioRef={{ kind: 'card_word', id: card.id }} size={20} />
        <Text style={[styles.state, { color: state.color }]}>{t(`vocab.deck.state.${state.key}`)}</Text>
      </View>
    </Pressable>
  );
});

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg },
  content: { padding: 16, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emoji: { fontSize: 40 },
  title: { fontSize: 24, fontWeight: '900', color: colors.text },
  muted: { color: colors.muted },
  level: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  levelText: { color: colors.cream, fontWeight: '900' },
  stats: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 18, padding: 12, borderWidth: 1, borderColor: colors.border },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '900', color: colors.primaryDark },
  statLabel: { fontSize: 11, color: colors.muted, fontWeight: '700' },
  listTitle: { fontWeight: '900', color: colors.text, marginTop: 4 },
  word: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radius,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  french: { fontSize: 18, fontWeight: '900', color: colors.primaryDark },
  ipa: { color: colors.muted, fontSize: 14 },
  spanish: { color: colors.text, fontWeight: '700', marginTop: 4 },
  example: { color: colors.muted, fontStyle: 'italic' },
  hidden: { color: colors.border, letterSpacing: 2, marginTop: 4 },
  state: { fontSize: 11, fontWeight: '800' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 4, backgroundColor: 'rgba(243,248,255,0.95)' },
});
