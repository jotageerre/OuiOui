// MES FAVORIS: palabras, frases, reglas, correcciones y ejemplos guardados (⭐). Guardar NO es repasar:
// «Añadir al repaso» es una acción aparte (FSRS: una palabra del catálogo o una frase como tarjeta personal).
// V2: búsqueda (sin acentos), filtros por tipo y por origen, traducción editable (hace falta para repasar una frase)
// y el estado «En el repaso» se recuerda (la tarjeta queda enlazada al favorito).
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, EmptyState } from '@/components/kit';
import { LoadError } from '@/components/LoadError';
import { SpeakButton } from '@/components/SpeakButton';
import { colors, radius } from '@/constants/theme';
import { favoriteToReview, getFavorites, removeFavorite, updateFavorite, type Favorite, type FavoriteKind } from '@/lib/personal';
import { type MessageKey, useI18n } from '@/i18n';
import { userMessage } from '@/lib/errors';

const KINDS: (FavoriteKind | 'all')[] = ['all', 'word', 'phrase', 'example', 'correction', 'rule'];
const SOURCES = ['listening', 'feedback', 'transformation', 'dictation', 'grammar', 'conversation', 'writing', 'speaking', 'carnet'];

export default function FavoritesScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<FavoriteKind | 'all'>('all');
  const [source, setSource] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Favorite[] | null>(null);
  const [all, setAll] = useState<Favorite[]>([]);   // para saber qué orígenes hay
  const [translating, setTranslating] = useState<{ id: number; text: string } | null>(null);

  // La búsqueda se lanza al dejar de teclear
  useEffect(() => {
    const id = setTimeout(() => setQ(query.trim()), 300);
    return () => clearTimeout(id);
  }, [query]);

  const [loadFailed, setLoadFailed] = useState<unknown>(null);
  const load = useCallback(() => {
    getFavorites({ kind: kind === 'all' ? null : kind, query: q || null, source })
      .then((x) => { setItems(x); setLoadFailed(null); }, (e) => { setItems(null); setLoadFailed(e ?? true); });
  }, [kind, q, source]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useFocusEffect(useCallback(() => { getFavorites().then(setAll, () => {}); }, []));
  const presentSources = SOURCES.filter((s) => all.some((f) => f.source === s));

  async function toReview(f: Favorite, translation?: string) {
    if (!f.reviewable) return Alert.alert(t('personal.favorites.title'), t('personal.favorites.tooLong'));
    try {
      await favoriteToReview(f.id, translation ?? null);
      setTranslating(null);
      load();
    } catch (e) {
      const code = (e as Error).message;
      if (code === 'TRANSLATION_REQUIRED') return setTranslating({ id: f.id, text: '' });
      Alert.alert(t('personal.favorites.title'), code === 'PHRASE_TOO_LONG' ? t('personal.favorites.tooLong') : userMessage(e, 'saveReview'));
    }
  }

  async function saveTranslation(f: Favorite, text: string) {
    if (!text.trim()) return;
    // una corrección guarda la forma errónea en su detalle: la traducción va solo a la tarjeta
    if (f.kind === 'correction') return toReview(f, text.trim());
    await updateFavorite(f.id, text.trim()).catch(() => {});
    await toReview(f, text.trim());
  }

  async function remove(f: Favorite) {
    setItems((cur) => cur?.filter((x) => x.id !== f.id) ?? null);
    removeFavorite(f.id).catch(load);
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>{t('personal.favorites.subtitle')}</Text>
      <View style={styles.search}>
        <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('personal.favorites.search')} placeholderTextColor={colors.muted}
          style={styles.searchInput} autoCorrect={false} autoCapitalize="none" accessibilityLabel={t('personal.favorites.search')} returnKeyType="search" />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
            <MaterialCommunityIcons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>
      <View style={styles.chips}>
        {KINDS.map((k) => <Chip key={k} label={t(`personal.favorites.kinds.${k}`)} selected={kind === k} onPress={() => setKind(k)} />)}
      </View>
      {presentSources.length > 1 && (
        <View style={styles.chips}>
          <Chip label={t('personal.favorites.sources.all')} selected={source === null} onPress={() => setSource(null)} />
          {presentSources.map((s) => (
            <Chip key={s} label={t(`personal.favorites.sources.${s}` as MessageKey)} selected={source === s} onPress={() => setSource(s)} />
          ))}
        </View>
      )}
      {loadFailed ? <LoadError error={loadFailed} onRetry={load} />
        : !items ? <ActivityIndicator color={colors.primary} />
        : items.length === 0 ? <EmptyState title={t('personal.favorites.title')} message={q || source ? t('personal.favorites.noResults') : t('personal.favorites.empty')} />
        : items.map((f) => (
          <View key={f.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.kind}>
                {t(`personal.favorites.kinds.${f.kind}`)}
                {f.source && SOURCES.includes(f.source) ? ` · ${t(`personal.favorites.sources.${f.source}` as MessageKey)}` : ''}
              </Text>
              <View style={{ flex: 1 }} />
              {f.kind !== 'rule' && <SpeakButton text={f.text_fr} size={20} />}
              <Pressable onPress={() => remove(f)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('personal.favorites.remove')}>
                <MaterialCommunityIcons name="star-off-outline" size={22} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.fr}>{f.text_fr}</Text>
            {!!f.detail && <Text style={styles.detail}>{f.kind === 'correction' ? `✗ ${f.detail}` : f.detail}</Text>}
            {translating?.id === f.id && (
              <View style={{ gap: 6 }}>
                <TextInput value={translating.text} onChangeText={(v) => setTranslating({ id: f.id, text: v })} autoFocus
                  placeholder={t('personal.favorites.translationPlaceholder')} placeholderTextColor={colors.muted} style={styles.input}
                  maxLength={300} accessibilityLabel={t('personal.favorites.translationPlaceholder')} onSubmitEditing={() => saveTranslation(f, translating.text)} />
                <Pressable onPress={() => saveTranslation(f, translating.text)} accessibilityRole="button" disabled={!translating.text.trim()}>
                  <Text style={[styles.link, !translating.text.trim() && { color: colors.muted }]}>✓ {t('personal.favorites.saveTranslation')}</Text>
                </Pressable>
              </View>
            )}
            <View style={styles.row}>
              {f.topic_id !== null && (
                <Pressable onPress={() => router.push(`/grammar/${f.topic_id}`)} accessibilityRole="link">
                  <Text style={styles.link}>{t('personal.favorites.openRule')}</Text>
                </Pressable>
              )}
              {f.kind !== 'rule' && (f.in_review
                ? <Text style={styles.ok}>✓ {t('personal.favorites.inReview')}</Text>
                : f.reviewable && translating?.id !== f.id && (
                  <Pressable onPress={() => toReview(f)} accessibilityRole="button"><Text style={styles.link}>🧠 {t('personal.favorites.addReview')}</Text></Pressable>
                ))}
            </View>
          </View>
        ))}
      {!!items?.length && <Text style={styles.small}>{t('personal.favorites.reviewHint')}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: colors.border, borderRadius: 14,
    paddingHorizontal: 12, backgroundColor: colors.card },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kind: { color: colors.muted, fontWeight: '800', fontSize: 12, textTransform: 'uppercase' },
  fr: { color: colors.text, fontWeight: '900', fontSize: 16 },
  detail: { color: colors.muted },
  link: { color: colors.primary, fontWeight: '800' },
  ok: { color: colors.success, fontWeight: '800' },
  input: { borderWidth: 2, borderColor: colors.border, borderRadius: 12, padding: 10, color: colors.text, backgroundColor: colors.bg, fontSize: 16 },
});
