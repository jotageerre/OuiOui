// ESCUCHAS: 40 actividades (10 por nivel) con guion original leído por la voz del dispositivo.
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionCard } from '@/components/kit';
import { colors, levelColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { LISTENING } from '@/content/listening';
import { useI18n } from '@/i18n';
import { loadReading, type ReadingProgress } from '@/lib/alaune';
import type { Level } from '@/lib/types';

const LEVELS: Level[] = ['A2', 'B1', 'B2', 'C1'];

export default function ListeningIndex() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const [progress, setProgress] = useState<ReadingProgress>({});
  useFocusEffect(useCallback(() => { loadReading(userId).then(setProgress); }, [userId]));
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.note}>{t('preBeta.listen.intro')}</Text>
      {LEVELS.map((level) => (
        <View key={level} style={{ gap: 8 }}>
          <Text style={[styles.level, { color: levelColors[level] }]} accessibilityRole="header">{t('preBeta.expr.levelHeading', { level })}</Text>
          {LISTENING.filter((l) => l.level === level).map((l) => (
            <ActionCard key={l.id} icon="headphones" color={levelColors[level]} title={l.title_fr}
              subtitle={`${l.title_es}${progress[l.id] ? ` · ${progress[l.id].best} %` : ''}`}
              onPress={() => router.push({ pathname: '/listening/[id]', params: { id: l.id } } as unknown as Href)} />
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  level: { fontWeight: '900', fontSize: 15 },
  note: { color: colors.muted, lineHeight: 20, backgroundColor: colors.selected, padding: 12, borderRadius: 14 },
});
