// COMPARADOR DE TIEMPOS: una tabla con las personas fijas a la izquierda y los tiempos elegidos, con desplazamiento horizontal.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CellText, Legend } from '@/components/conjugation/parts';
import { Chip } from '@/components/kit';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { conjugate, findVerb, PERSON_LABELS, TENSE_NAMES, TENSES } from '@/lib/conjugation/engine';
import type { TenseId } from '@/lib/conjugation/types';

const DEFAULT: TenseId[] = ['present', 'imparfait', 'passe_compose', 'plus_que_parfait', 'futur_simple', 'conditionnel_present'];
const COMPARABLE = TENSES.filter((x) => x !== 'imperatif');
const ROW_H = 56;

export default function CompareScreen() {
  const { t } = useI18n();
  const { verb: verbParam } = useLocalSearchParams<{ verb?: string }>();
  const [query, setQuery] = useState(verbParam ?? 'parler');
  const [selected, setSelected] = useState<TenseId[]>(DEFAULT);
  const verb = findVerb(query);
  const toggle = (id: TenseId) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : COMPARABLE.filter((x) => x === id || cur.includes(x))));
  const tenses = COMPARABLE.filter((x) => selected.includes(x));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.label}>{t('preBeta.compare.verb')}</Text>
      <TextInput value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} spellCheck={false} style={styles.input}
        accessibilityLabel={t('preBeta.compare.verb')} placeholder={t('preBeta.conj.searchPlaceholder')} placeholderTextColor={colors.muted} testID="compare-input" />
      <Text style={styles.label}>{t('preBeta.compare.pick')}</Text>
      <View style={styles.wrap}>
        {COMPARABLE.map((id) => <Chip key={id} label={TENSE_NAMES[id]} selected={selected.includes(id)} onPress={() => toggle(id)} />)}
      </View>
      <Legend />
      {!verb ? <Text style={styles.warn}>{t('preBeta.conj.notFound', { q: query.trim() })}</Text> : tenses.length === 0 ? (
        <Text style={styles.warn}>{t('preBeta.compare.atLeastOne')}</Text>
      ) : verb.impersonal ? <Text style={styles.warn}>{t('preBeta.compare.unsupported')}</Text> : (
        <>
          <Text style={styles.muted}>{t('preBeta.compare.help')}</Text>
          <View style={styles.tableWrap}>
            {/* Columna fija: personas */}
            <View>
              <View style={[styles.head, { width: 92 }]}><Text style={styles.headText}>{t('preBeta.compare.person')}</Text></View>
              {PERSON_LABELS.map((p) => (
                <View key={p} style={[styles.cell, { width: 92 }]}><Text style={styles.person}>{p}</Text></View>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator accessibilityLabel={t('preBeta.compare.help')}>
              {tenses.map((id) => {
                const cells = conjugate(verb, id);
                return (
                  <View key={id}>
                    <View style={[styles.head, { width: 172 }]}><Text style={styles.headText}>{TENSE_NAMES[id]}</Text></View>
                    {cells.map((c, i) => (
                      <View key={i} style={[styles.cell, { width: 172 }, i % 2 === 1 && styles.alt]}><CellText cell={c} size={15} /></View>
                    ))}
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  label: { fontWeight: '900', color: colors.text, fontSize: 15 },
  muted: { color: colors.muted },
  warn: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: radius, fontWeight: '700' },
  input: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.border, padding: 12, fontSize: 18, color: colors.text, minHeight: 52 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tableWrap: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  head: { height: 44, justifyContent: 'center', paddingHorizontal: 10, backgroundColor: colors.selected, borderBottomWidth: 1, borderColor: colors.border },
  headText: { fontWeight: '900', color: colors.primaryDark, fontSize: 13 },
  cell: { height: ROW_H, justifyContent: 'center', paddingHorizontal: 10, borderBottomWidth: 1, borderColor: colors.border },
  alt: { backgroundColor: '#F8FAFD' },
  person: { fontWeight: '800', color: colors.muted, fontSize: 13 },
});
