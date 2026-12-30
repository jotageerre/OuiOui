// VOCABULARIO: crear mazos personalizados con IA, sugerencias y mis mazos.
// Sin IA configurada, los "Mazos de OuiOui" permiten estudiar igualmente.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { KeyboardAwareScrollView, useKeyboardAware } from '@/components/KeyboardAware';
import { Banner, Chip, LevelSelector, ScreenHeader, SectionTitle } from '@/components/kit';
import { Button, ProgressBar } from '@/components/ui';
import { colors, levelColors, radius, shadow } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { AiError, aiKnownUnavailable, promptLoginIfNeeded } from '@/lib/ai';
import * as cache from '@/lib/cache';
import type { CatalogDeck, DeckSize, DeckSummary, TopicSuggestions, VocabularyHome } from '@/lib/study-types';
import type { Level } from '@/lib/types';
import { addCatalogDeck, createAiDeck, getTopicSuggestions, getVocabularyHome, refreshAiSuggestions } from '@/lib/vocab';
import { userMessage } from '@/lib/errors';
import { useI18n } from '@/i18n';

const SIZES: DeckSize[] = [10, 20, 30, 50];
let aiSuggestionsRequested = false; // como mucho una vez por sesión de la app

export default function VocabularyScreen() {
  const { t } = useI18n();
  const { prefs } = useGame();
  const [home, setHome] = useState<VocabularyHome | null>(() => cache.peek<VocabularyHome>('vocabHome'));
  const [suggestions, setSuggestions] = useState<TopicSuggestions | null>(null);
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<Level>(prefs.currentLevel ?? 'A2');
  const [size, setSize] = useState<DeckSize>(20);
  const [creating, setCreating] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(aiKnownUnavailable() ? t('vocab.aiOff') : null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [h, s] = await Promise.allSettled([getVocabularyHome(), getTopicSuggestions(level)]);
    if (h.status === 'fulfilled') setHome(h.value);
    if (s.status === 'fulfilled') {
      setSuggestions(s.value);
      // Sugerencias de Grok solo si la caché del servidor no está fresca (nunca en cada apertura)
      if (!s.value.ai_fresh && !aiSuggestionsRequested && !aiKnownUnavailable()) {
        aiSuggestionsRequested = true;
        refreshAiSuggestions(level)
          .then(() => getTopicSuggestions(level))
          .then(setSuggestions)
          .catch(() => {});
      }
    }
  }, [level]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function create() {
    const clean = topic.trim();
    if (clean.length < 2) return Alert.alert(t('vocab.topicMissingTitle'), t('vocab.topicMissingBody'));
    setCreating(true);
    setAiMessage(null);
    try {
      const res = await createAiDeck({ level, topic: clean, count: size });
      setTopic('');
      router.push({ pathname: '/deck/[id]', params: { id: String(res.deck_id), fresh: '1' } });
    } catch (e) {
      promptLoginIfNeeded(e);
      const msg = e instanceof AiError ? e.friendly : userMessage(e, 'createDeck');
      setAiMessage(msg);
    } finally {
      setCreating(false);
    }
  }

  async function addDeck(deck: CatalogDeck) {
    try {
      const id = await addCatalogDeck(deck.id);
      router.push({ pathname: '/deck/[id]', params: { id: String(id) } });
    } catch (e) {
      Alert.alert(t('vocab.addFailed'), userMessage(e, 'addDeck'));
    }
  }

  const topics = [
    ...(suggestions?.curated ?? []).map((t) => ({ label: t.fr, es: t.es, emoji: t.emoji })),
    ...(suggestions?.ai ?? []).map((t) => ({ label: t.label_fr, es: t.label_es, emoji: t.emoji })),
  ].filter((t, i, all) => all.findIndex((x) => x.label.toLowerCase() === t.label.toLowerCase()) === i).slice(0, 10);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('vocab.title')} subtitle={t('vocab.subtitle')} />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Crear mazo */}
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>{t('vocab.whatToLearn')}</Text>
          <TopicInput value={topic} onChange={setTopic} onSubmit={create} />
          <Text style={styles.label}>{t('vocab.level')}</Text>
          <LevelSelector value={level} onChange={setLevel} />
          <Text style={styles.label}>{t('vocab.words')}</Text>
          <View style={styles.row}>
            {SIZES.map((n) => (
              <Chip key={n} label={String(n)} selected={size === n} onPress={() => setSize(n)} />
            ))}
          </View>
          <AiCreditsIndicator />
          <Button title={creating ? t('vocab.creating') : t('vocab.create')} onPress={create} loading={creating}
            disabled={topic.trim().length < 2} variant="primary" icon="creation" />
          {creating && <Text style={styles.hint}>{t('vocab.creatingHint')}</Text>}
          {aiMessage && <Banner tone="warn" message={aiMessage} />}
        </View>

        {/* Recomendado para ti */}
        {topics.length > 0 && (
          <>
            <SectionTitle title={t('vocab.recommended')} />
            {suggestions?.unit && <Text style={styles.muted}>{t('misc.byYourPath', { level: suggestions.level, unit: suggestions.unit.title })}</Text>}
            <View style={styles.row}>
              {topics.map((tp) => (
                <Chip key={tp.label} label={`${tp.emoji} ${tp.label}`} onPress={() => setTopic(tp.label)} selected={topic === tp.label} />
              ))}
            </View>
          </>
        )}

        {/* Mis mazos */}
        <SectionTitle title={t('vocab.myDecks')} />
        {home && home.my_decks.length === 0 && (
          <Text style={styles.muted}>{t('vocab.noDecks')}</Text>
        )}
        {home?.my_decks.map((d) => <DeckCard key={d.id} deck={d} />)}

        {/* Catálogo */}
        {home && home.catalog.length > 0 && (
          <>
            <SectionTitle title={t('vocab.ouiouiDecks')} />
            {home.catalog.map((d) => (
              <View key={d.id} style={styles.catalog}>
                <Text style={styles.emoji}>{d.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.deckTitle}>{d.title}</Text>
                  <Text style={styles.muted} numberOfLines={2}>{d.level} · {d.card_count} palabras{d.description ? ` · ${d.description}` : ''}</Text>
                </View>
                <Pressable onPress={() => addDeck(d)} style={styles.addButton} accessibilityRole="button" accessibilityLabel={t('vocab.addDeckA11y', { title: d.title })}>
                  <MaterialCommunityIcons name="plus" size={22} color={colors.cream} />
                </Pressable>
              </View>
            ))}
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

function TopicInput({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit: () => void }) {
  const { t } = useI18n();
  const { scrollToFocused } = useKeyboardAware();
  const ref = useRef<TextInput>(null);
  return (
    <TextInput
      ref={ref}
      value={value}
      onChangeText={onChange}
      onFocus={scrollToFocused}
      placeholder={t('vocab.topicPlaceholder')}
      placeholderTextColor={colors.muted}
      maxLength={60}
      returnKeyType="go"
      onSubmitEditing={onSubmit}
      style={styles.input}
      accessibilityLabel={t('vocab.topicA11y')}
    />
  );
}

function DeckCard({ deck }: { deck: DeckSummary }) {
  const { t } = useI18n();
  const s = deck.stats;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/deck/[id]', params: { id: String(deck.id) } })}
      style={({ pressed }) => [styles.deck, pressed && { transform: [{ scale: 0.98 }] }]}
      accessibilityRole="button"
      accessibilityLabel={t('vocab.deckA11y', { title: deck.title, words: t('common.words', { count: s.total }), due: String(s.due) })}
    >
      <View style={styles.deckHead}>
        <Text style={styles.emoji}>{deck.emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.deckTitle} numberOfLines={2}>{deck.title}</Text>
          <Text style={styles.muted}>
            {t('vocab.deckMeta', { level: deck.level, words: t('common.words', { count: s.total }) })}{deck.source === 'ai' ? ` · ${t('common.ai')}` : ''}{s.streak > 0 ? ` · 🔥 ${s.streak}` : ''}
          </Text>
        </View>
        <View style={[styles.levelTag, { backgroundColor: levelColors[deck.level] }]}>
          <Text style={styles.levelTagText}>{deck.level}</Text>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat label={t('vocab.statNew')} value={s.new} color={colors.sky} />
        <Stat label={t('vocab.statLearning')} value={s.learning} color={colors.caution} />
        <Stat label={t('vocab.statToday')} value={s.due} color={colors.accent} />
        <Stat label={t('vocab.statMastered')} value={s.mastered} color={colors.success} />
      </View>
      <ProgressBar value={s.total ? s.mastered / s.total : 0} color={colors.success} height={8} />
    </Pressable>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  hero: { backgroundColor: colors.card, borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: colors.border, ...shadow, shadowOpacity: 0.06 },
  heroTitle: { fontSize: 22, fontWeight: '900', color: colors.primaryDark },
  input: {
    minHeight: 54,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.border,
    paddingHorizontal: 14,
    fontSize: 18,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  label: { fontWeight: '800', color: colors.muted, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.muted, textAlign: 'center' },
  muted: { color: colors.muted },
  deck: { backgroundColor: colors.card, borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border },
  deckHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emoji: { fontSize: 30 },
  deckTitle: { fontWeight: '900', fontSize: 17, color: colors.text },
  levelTag: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  levelTagText: { color: colors.cream, fontWeight: '900', fontSize: 12 },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  statValue: { fontSize: 20, fontWeight: '900' },
  statLabel: { fontSize: 11, color: colors.muted, fontWeight: '700' },
  catalog: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 18, padding: 12, borderWidth: 1, borderColor: colors.border },
  addButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
