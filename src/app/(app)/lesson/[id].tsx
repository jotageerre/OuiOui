// Detalle de lección: pestañas Vocabulario / Audio / Gramática
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AudioQuiz } from '@/components/AudioQuiz';
import { GrammarSection } from '@/components/GrammarSection';
import { VocabularyCards } from '@/components/VocabularyCards';
import { colors, radius } from '@/constants/theme';
import { progressKey, useGame } from '@/context/GameContext';
import * as api from '@/lib/api';
import type { AudioExercise, GrammarSection as GrammarData, Lesson, SectionKind, VocabularyExercise } from '@/lib/types';
import { t } from '@/i18n/core';
import { loadErrorMessage, userMessage } from '@/lib/errors';

const TABS: { key: SectionKind; readonly label: string }[] = [
  { key: 'vocabulary', get label() { return t('legacy.tabs.vocabulary'); } },
  { key: 'audio', get label() { return t('legacy.tabs.audio'); } },
  { key: 'grammar', get label() { return t('legacy.tabs.grammar'); } },
];

interface LessonData {
  lesson: Lesson;
  vocabulary: VocabularyExercise[];
  audio: AudioExercise[];
  grammar: GrammarData[];
}

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lessonId = Number(id);
  const [tab, setTab] = useState<SectionKind>('vocabulary');
  const [data, setData] = useState<LessonData | null>(null);
  const { completeSection, progress } = useGame();

  // Carga las tres secciones en paralelo
  useEffect(() => {
    Promise.all([
      api.getLesson(lessonId),
      api.getVocabularyExercises(lessonId),
      api.getAudioExercises(lessonId),
      api.getGrammarSections(lessonId),
    ])
      .then(([lesson, vocabulary, audio, grammar]) => setData({ lesson, vocabulary, audio, grammar }))
      .catch((e) => Alert.alert(t('legacy.error'), loadErrorMessage(e)));
  }, [lessonId]);

  // Crea el callback de cada sección: guarda en Supabase y devuelve los puntos ganados
  const finish = (section: SectionKind) => async (correct: number, total: number) => {
    try {
      const result = await completeSection(lessonId, section, correct, total);
      return result.points_awarded;
    } catch (e) {
      Alert.alert(t('legacy.saveFailed'), userMessage(e, 'saveResult'));
      return 0;
    }
  };

  if (!data) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  // Contenido de la pestaña activa (o aviso si está vacía)
  const content = ({
    vocabulary: data.vocabulary.length ? (
      <VocabularyCards exercises={data.vocabulary} onFinish={finish('vocabulary')} />
    ) : null,
    audio: data.audio.length ? <AudioQuiz exercises={data.audio} onFinish={finish('audio')} /> : null,
    grammar: data.grammar.length ? <GrammarSection sections={data.grammar} onFinish={finish('grammar')} /> : null,
  } satisfies Record<SectionKind, ReactNode>)[tab];

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: data.lesson.title }} />

      {/* Selector de pestañas con ✓ en las completadas */}
      <View style={styles.tabs}>
        {TABS.map((item) => {
          const done = progress[progressKey(lessonId, item.key)] !== undefined;
          const active = tab === item.key;
          return (
            <Pressable key={item.key} onPress={() => setTab(item.key)} style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {item.label}
                {done ? ' ✓' : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {content ?? <Text style={styles.empty}>{t('legacy.emptySection')}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, padding: 16, paddingBottom: 0 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { fontWeight: '700', color: colors.text },
  tabTextActive: { color: colors.cream },
  content: { padding: 16, paddingBottom: 48 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
