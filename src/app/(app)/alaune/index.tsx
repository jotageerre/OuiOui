// À LA UNE: textos educativos originales con preguntas de comprensión, «Écoute guidée» y enlace a recursos.
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionCard } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, levelColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { GUIDED_LISTENING, READING } from '@/content/alaune';
import { useI18n } from '@/i18n';
import { loadReading, type ReadingProgress } from '@/lib/alaune';
import type { Level } from '@/lib/types';

const LEVELS: Level[] = ['A2', 'B1', 'B2', 'C1'];

export default function AlaUneIndex() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const [progress, setProgress] = useState<ReadingProgress>({});
  useFocusEffect(useCallback(() => { loadReading(userId).then(setProgress); }, [userId]));
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.note}>{t('preBeta.alaune.original')}</Text>
      <Text style={styles.h} accessibilityRole="header">{t('preBeta.alaune.readingHeading')}</Text>
      {LEVELS.map((level) => {
        const items = READING.filter((r) => r.level === level);
        if (!items.length) return null;
        return (
          <View key={level} style={{ gap: 8 }}>
            <Text style={[styles.level, { color: levelColors[level] }]}>{t('preBeta.expr.levelHeading', { level })}</Text>
            {items.map((r) => (
              <ActionCard key={r.id} icon="newspaper-variant-outline" color={levelColors[level]} title={r.title_fr}
                subtitle={`${r.title_es}${progress[r.id] ? ` · ${progress[r.id].best} %` : ''}`}
                onPress={() => router.push({ pathname: '/alaune/[id]', params: { id: r.id } } as unknown as Href)} />
            ))}
          </View>
        );
      })}
      <Card style={{ gap: 8 }}>
        <Text style={styles.h} accessibilityRole="header">{t('preBeta.alaune.listening')}</Text>
        <Text style={styles.body}>{t('preBeta.alaune.listeningIntro')}</Text>
        {GUIDED_LISTENING.map((s, i) => <Text key={s.id} style={styles.body}>{i + 1}. {s.es}</Text>)}
        <Button title={t('preBeta.listen.link')} icon="headphones" onPress={() => router.push('/listening' as Href)} />
        <Button title={t('preBeta.alaune.listeningLink')} variant="secondary" icon="headphones" onPress={() => router.push('/resources' as Href)} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  h: { fontWeight: '900', fontSize: 18, color: colors.text },
  level: { fontWeight: '900', fontSize: 15 },
  body: { color: colors.text, lineHeight: 21 },
  note: { color: colors.muted, lineHeight: 20, backgroundColor: colors.selected, padding: 12, borderRadius: 14 },
});
