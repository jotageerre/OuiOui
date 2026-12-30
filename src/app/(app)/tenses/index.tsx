// GRAMÁTICA AMPLIADA: lista de lecciones de tiempos verbales + conjugador + comparador.
import { type Href, router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionCard } from '@/components/kit';
import { colors, levelColors } from '@/constants/theme';
import { TENSE_LESSONS } from '@/content/tenses';
import { useI18n } from '@/i18n';

export default function TensesHub() {
  const { t } = useI18n();
  const core = TENSE_LESSONS.filter((l) => l.priority === 'core');
  const advanced = TENSE_LESSONS.filter((l) => l.priority === 'advanced');
  const open = (id: string) => router.push({ pathname: '/tenses/[id]', params: { id } } as unknown as Href);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h}>{t('preBeta.tenses.tools')}</Text>
      <ActionCard icon="alphabetical-variant" color="#7C3AED" title={t('preBeta.tenses.openConjugator')} subtitle={t('preBeta.conj.hubSubtitle')}
        onPress={() => router.push('/conjugator' as Href)} />
      <ActionCard icon="table-column" color="#0F766E" title={t('preBeta.tenses.openCompare')} subtitle={t('preBeta.compare.pick')}
        onPress={() => router.push('/conjugator/compare' as Href)} />
      <Text style={styles.h}>{t('preBeta.tenses.core')}</Text>
      {core.map((l) => (
        <ActionCard key={l.id} icon="clock-outline" color={levelColors[l.level]} title={l.title} subtitle={l.spanish} badge={l.level} onPress={() => open(l.id)} />
      ))}
      <Text style={styles.h}>{t('preBeta.tenses.advanced')}</Text>
      {advanced.map((l) => (
        <ActionCard key={l.id} icon="clock-outline" color={levelColors[l.level]} title={l.title} subtitle={l.spanish} badge={l.level} onPress={() => open(l.id)} />
      ))}
      <View style={{ height: 12 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  h: { fontWeight: '900', fontSize: 18, color: colors.text, marginTop: 6 },
});
