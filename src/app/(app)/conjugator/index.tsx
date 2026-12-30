import { FeedbackLink } from '@/components/FeedbackLink';
// CONJUGADOR: busca un verbo y muestra sus conjugaciones verificadas (reglas y tablas, nunca IA).
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Legend, TenseTable } from '@/components/conjugation/parts';
import { Chip } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { lessonById } from '@/content/tenses';
import { useI18n } from '@/i18n';
import { conjugate, findVerb, suggestVerbs, TENSE_NAMES, TENSES } from '@/lib/conjugation/engine';
import { loadFavoriteVerbs, toggleFavoriteVerb } from '@/lib/conjugation/favorites';
import type { Gender, TenseId, VerbDef } from '@/lib/conjugation/types';
import { VERB_COUNT } from '@/lib/conjugation/verbs';
import { blockSfxFor } from '@/lib/sound';

const DEFAULT_TENSES: TenseId[] = ['present', 'imparfait', 'passe_compose', 'futur_simple', 'conditionnel_present', 'subjonctif_present'];

export default function ConjugatorScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const { verb: verbParam } = useLocalSearchParams<{ verb?: string }>();
  const [query, setQuery] = useState(verbParam ?? '');
  const [verb, setVerb] = useState<VerbDef | null>(() => (verbParam ? findVerb(verbParam) : null));
  const [searched, setSearched] = useState(!!verbParam);
  const [tenses, setTenses] = useState<TenseId[]>(DEFAULT_TENSES);
  const [negative, setNegative] = useState(false);
  const [question, setQuestion] = useState(false);
  const [gender, setGender] = useState<Gender>('neutral');
  const [aux, setAux] = useState<'avoir' | 'etre'>('etre');
  const [favs, setFavs] = useState<string[]>([]);

  useEffect(() => { loadFavoriteVerbs(userId).then(setFavs); }, [userId]);

  const suggestions = useMemo(() => (query.trim() && !verb ? suggestVerbs(query) : []), [query, verb]);

  function search(q = query) {
    const found = findVerb(q);
    setVerb(found);
    setSearched(true);
    if (found) setQuery(found.inf);
  }

  function pick(v: VerbDef) { setQuery(v.inf); setVerb(v); setSearched(true); }

  function toggleTense(id: TenseId) { setTenses((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : TENSES.filter((x) => x === id || cur.includes(x)))); }

  const isFav = !!verb && favs.includes(verb.inf);
  const needsGender = !!verb && (verb.aux !== 'avoir' || verb.pronominal);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>{t('preBeta.conj.supported', { n: VERB_COUNT })}</Text>
      <View style={styles.searchRow}>
        <TextInput value={query} onChangeText={(v) => { setQuery(v); setVerb(null); setSearched(false); }} placeholder={t('preBeta.conj.searchPlaceholder')}
          placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="search"
          onSubmitEditing={() => search()} style={styles.input} accessibilityLabel={t('preBeta.conj.searchPlaceholder')} testID="conj-input" />
        <Button title={t('preBeta.conj.search')} icon="magnify" onPress={() => search()} testID="conj-search" />
      </View>

      {searched && !verb && query.trim() ? (
        <Text style={styles.warn} accessibilityRole="alert">{t('preBeta.conj.notFound', { q: query.trim() })}</Text>
      ) : null}

      {suggestions.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>{t('preBeta.conj.suggestions')}</Text>
          <View style={styles.wrap}>{suggestions.map((v) => <Chip key={v.inf} label={v.inf} onPress={() => pick(v)} />)}</View>
        </View>
      )}

      {!verb && favs.length > 0 && !query.trim() && (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>{t('preBeta.conj.favorites')}</Text>
          <View style={styles.wrap}>{favs.map((f) => { const v = findVerb(f); return v ? <Chip key={f} label={f} icon="star" onPress={() => pick(v)} /> : null; })}</View>
        </View>
      )}

      {verb && (
        <>
          <Card style={{ gap: 8 }}>
            <View style={styles.titleRow}>
              <Text style={styles.verbTitle} accessibilityRole="header">{verb.inf}</Text>
              <Pressable onPress={() => { Speech.stop(); blockSfxFor(1500); Speech.speak(verb.inf, { language: 'fr-FR', rate: 0.9 }); }} hitSlop={8}
                accessibilityRole="button" accessibilityLabel={t('preBeta.conj.listen', { text: verb.inf })} style={styles.iconBtn}>
                <MaterialCommunityIcons name="volume-high" size={24} color={colors.primary} />
              </Pressable>
              <Pressable onPress={async () => setFavs(await toggleFavoriteVerb(userId, verb.inf))} hitSlop={8} accessibilityRole="button"
                accessibilityState={{ selected: isFav }} accessibilityLabel={isFav ? t('preBeta.conj.unfavorite') : t('preBeta.conj.favorite')} style={styles.iconBtn}>
                <MaterialCommunityIcons name={isFav ? 'star' : 'star-outline'} size={26} color={isFav ? colors.gold : colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.translation}>{verb.es}</Text>
            <View style={styles.wrap}>
              <Text style={styles.badge}>{t('preBeta.conj.group', { n: verb.group })}</Text>
              <Text style={styles.badge}>{verb.regular ? t('preBeta.conj.regular') : t('preBeta.conj.irregular')}</Text>
              <Text style={styles.badge}>{verb.aux === 'both' ? t('preBeta.conj.auxBoth') : verb.aux === 'etre' ? t('preBeta.conj.auxEtre') : t('preBeta.conj.auxAvoir')}</Text>
              <Text style={styles.badge}>{verb.pattern}</Text>
            </View>
            <Text style={styles.line}>{t('preBeta.conj.pp')}: <Text style={styles.strong}>{verb.pp}</Text>{verb.pr ? `  ·  ${t('preBeta.conj.pr')}: ` : ''}{verb.pr ? <Text style={styles.strong}>{verb.pr}</Text> : null}</Text>
            {verb.impersonal && <Text style={styles.warn}>{t('preBeta.conj.impersonal')}</Text>}
            {verb.pronominal && <Text style={styles.muted}>{t('preBeta.conj.pronominal')}</Text>}
            {verb.example && (
              <View style={styles.example}>
                <Text style={styles.label}>{t('preBeta.conj.example')}</Text>
                <Text style={styles.exFr}>{verb.example.fr}</Text>
                <Text style={styles.muted}>{verb.example.es}</Text>
              </View>
            )}
          </Card>

          <View style={styles.actions}>
            <Button title={t('preBeta.conj.practice')} icon="dumbbell" onPress={() => router.push({ pathname: '/conjugator/practice', params: { verb: verb.inf } } as unknown as Href)} />
            <Button title={t('preBeta.conj.toCards')} icon="cards-outline" variant="secondary" onPress={() => router.push({ pathname: '/cartes', params: { verb: verb.inf } } as unknown as Href)} />
            <Button title={t('preBeta.conj.compare')} icon="table-column" variant="secondary" onPress={() => router.push({ pathname: '/conjugator/compare', params: { verb: verb.inf } } as unknown as Href)} />
          </View>

          <Text style={styles.label}>{t('preBeta.conj.tenses')}</Text>
          <View style={styles.wrap}>
            {TENSES.map((id) => <Chip key={id} label={TENSE_NAMES[id]} selected={tenses.includes(id)} onPress={() => toggleTense(id)} />)}
          </View>
          <View style={styles.wrap}>
            <Chip label={t('preBeta.conj.negative')} selected={negative} onPress={() => { setNegative((v) => !v); setQuestion(false); }} />
            <Chip label={t('preBeta.conj.question')} selected={question} onPress={() => { setQuestion((v) => !v); setNegative(false); }} />
          </View>
          {needsGender && (
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>{t('preBeta.conj.gender')}</Text>
              <View style={styles.wrap}>
                <Chip label={t('preBeta.conj.genderNeutral')} selected={gender === 'neutral'} onPress={() => setGender('neutral')} />
                <Chip label={t('preBeta.conj.genderM')} selected={gender === 'm'} onPress={() => setGender('m')} />
                <Chip label={t('preBeta.conj.genderF')} selected={gender === 'f'} onPress={() => setGender('f')} />
              </View>
              {verb.aux === 'both' && (
                <View style={styles.wrap}>
                  <Text style={styles.label}>{t('preBeta.conj.auxChoice')}</Text>
                  <Chip label={t('preBeta.conj.auxEtre')} selected={aux === 'etre'} onPress={() => setAux('etre')} />
                  <Chip label={t('preBeta.conj.auxAvoir')} selected={aux === 'avoir'} onPress={() => setAux('avoir')} />
                </View>
              )}
            </View>
          )}
          <Legend />

          {tenses.map((id) => {
            const cells = conjugate(verb, id, { gender, aux, negative, question: question ? 'inversion' : undefined });
            const lesson = lessonById(id);
            return cells.length ? (
              <TenseTable key={id} title={TENSE_NAMES[id]} cells={cells}
                onTitlePress={lesson ? () => router.push({ pathname: '/tenses/[id]', params: { id } } as unknown as Href) : undefined} />
            ) : (
              <Text key={id} style={styles.muted}>{TENSE_NAMES[id]}: {t('preBeta.conj.noImperative')}</Text>
            );
          })}

          {(verb.mistakes?.length || verb.notes?.length) ? (
            <Card style={{ gap: 6 }}>
              {verb.notes?.length ? <Text style={styles.label}>{t('preBeta.conj.notes')}</Text> : null}
              {verb.notes?.map((n, i) => <Text key={`n${i}`} style={styles.line}>• {n}</Text>)}
              {verb.mistakes?.length ? <Text style={[styles.label, { marginTop: 6 }]}>{t('preBeta.conj.mistakes')}</Text> : null}
              {verb.mistakes?.map((m, i) => <Text key={`m${i}`} style={styles.line}>• {m}</Text>)}
            </Card>
          ) : null}
        </>
      )}
      <FeedbackLink screen="conjugator/index" category="conjugation" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  searchRow: { gap: 8 },
  input: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.border, padding: 14, fontSize: 18, color: colors.text, minHeight: 56 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  label: { fontWeight: '900', color: colors.text, fontSize: 15 },
  muted: { color: colors.muted, lineHeight: 20 },
  warn: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: radius, lineHeight: 20, fontWeight: '700' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verbTitle: { flex: 1, fontSize: 28, fontWeight: '900', color: colors.primaryDark },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  translation: { color: colors.muted, fontSize: 16, fontWeight: '700' },
  badge: { backgroundColor: colors.selected, color: colors.primaryDark, fontWeight: '800', fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  line: { color: colors.text, lineHeight: 21 },
  strong: { fontWeight: '900' },
  example: { gap: 2, marginTop: 4 },
  exFr: { color: colors.text, fontWeight: '800', fontSize: 16 },
  actions: { gap: 8 },
});
