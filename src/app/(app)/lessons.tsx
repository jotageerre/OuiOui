// Lecciones clásicas (formato original de OuiOui), agrupadas por nivel.
// Se conservan tal cual; la nueva ruta reutiliza su contenido.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { colors, levelColors, radius } from '@/constants/theme';
import { progressKey, useGame } from '@/context/GameContext';
import { getLessonsByLevel } from '@/lib/api';
import { LEVELS, SECTIONS, type Lesson, type Level } from '@/lib/types';
import { t } from '@/i18n/core';
import { loadErrorMessage } from '@/lib/errors';

export default function ClassicLessonsScreen() {
  const [sections, setSections] = useState<{ level: Level; data: Lesson[] }[]>([]);
  const [loading, setLoading] = useState(true);
  const { progress } = useGame();

  // Carga las lecciones una vez
  useEffect(() => {
    getLessonsByLevel()
      .then((grouped) => setSections(LEVELS.map((level) => ({ level, data: grouped[level] }))))
      .catch((e) => Alert.alert(t('legacy.error'), loadErrorMessage(e)))
      .finally(() => setLoading(false));
  }, []);

  // Cuántas de las 3 secciones ha completado el usuario en una lección
  const doneCount = (lessonId: number) => SECTIONS.filter((s) => progress[progressKey(lessonId, s)] !== undefined).length;

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => String(item.id)}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <Text style={styles.intro}>{t('legacy.intro')}</Text>
      }
      renderSectionHeader={({ section }) => (
        <View style={[styles.levelChip, { backgroundColor: levelColors[section.level] }]}>
          <Text style={styles.levelText}>{t('legacy.level', { level: section.level })}</Text>
        </View>
      )}
      renderItem={({ item }) => {
        const done = doneCount(item.id);
        return (
          <Pressable
            onPress={() => router.push({ pathname: '/lesson/[id]', params: { id: String(item.id) } })}
            style={({ pressed }) => [styles.lesson, pressed && { opacity: 0.8 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.lessonTitle}>{item.title}</Text>
              {item.description && <Text style={styles.lessonDesc}>{item.description}</Text>}
            </View>
            <Text style={[styles.count, done === SECTIONS.length && styles.countDone]}>
              {done === SECTIONS.length ? '✅' : `${done}/${SECTIONS.length}`}
            </Text>
          </Pressable>
        );
      }}
      renderSectionFooter={({ section }) =>
        section.data.length === 0 ? <Text style={styles.empty}>{t('legacy.soon')}</Text> : null
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 40 },
  intro: { color: colors.muted },
  levelChip: { alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6, marginTop: 20, marginBottom: 10 },
  levelText: { color: colors.cream, fontWeight: '800' },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginBottom: 10,
  },
  lessonTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  lessonDesc: { color: colors.muted, marginTop: 2 },
  count: { fontWeight: '800', color: colors.muted, marginLeft: 12 },
  countDone: { fontSize: 20 },
  empty: { color: colors.muted, fontStyle: 'italic' },
});
