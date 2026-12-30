// Gramática de las lecciones clásicas: explicación + ejemplos y, en lugar de
// "He terminado de leer", acceso al tema completo con ejercicios. Al aprobar
// esa práctica, el servidor marca la pestaña como completada.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import { getTopicIdForLegacySection } from '@/lib/learning';
import type { GrammarSection as GrammarSectionData } from '@/lib/types';
import { Button, Card } from './ui';
import { t } from '@/i18n/core';
import { SaveFavorite } from './SaveFavorite';

interface Props {
  sections: GrammarSectionData[];
  // Solo para secciones sin tema interactivo asociado (comportamiento antiguo)
  onFinish: (correct: number, total: number) => Promise<number>;
}

export function GrammarSection({ sections, onFinish }: Props) {
  // sección → tema interactivo (undefined = cargando, null = no tiene)
  const [topics, setTopics] = useState<Record<number, number | null | undefined>>({});
  const [earned, setEarned] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    sections.forEach((s) =>
      getTopicIdForLegacySection(s.id)
        .then((topicId) => setTopics((cur) => ({ ...cur, [s.id]: topicId })))
        .catch(() => setTopics((cur) => ({ ...cur, [s.id]: null }))),
    );
  }, [sections]);

  const withoutTopic = sections.filter((s) => topics[s.id] === null);

  async function markRead() {
    setSaving(true);
    setEarned(await onFinish(1, 1));
    setSaving(false);
  }

  return (
    <View>
      {sections.map((s) => {
        const topicId = topics[s.id];
        return (
          <Card key={s.id} style={styles.card}>
            <Text style={styles.title}>{s.title}</Text>
            <Text style={styles.explanation}>{s.explanation}</Text>
            {s.examples.map((ex, i) => (
              <View key={i} style={styles.example}>
                <Text style={styles.fr}>🇫🇷 {ex.fr}</Text>
                <Text style={styles.es}>{ex.es}</Text>
                <SaveFavorite kind="example" text={ex.fr} detail={ex.es} source="grammar" topicId={typeof topicId === 'number' ? topicId : null}
                  label={t('personal.favorites.saveExample')} />
              </View>
            ))}
            {typeof topicId === 'number' && (
              <Button
                title={t('legacy.seeFullRule')}
                variant="primary"
                icon="arrow-right"
                onPress={() => router.push({ pathname: '/grammar/[id]', params: { id: String(topicId) } })}
              />
            )}
          </Card>
        );
      })}

      {withoutTopic.length > 0 &&
        (earned === null ? (
          <Button title={t('legacy.doneReading')} onPress={markRead} loading={saving} />
        ) : (
          <Text style={styles.done}>{earned > 0 ? t('legacy.donePoints', { n: String(earned) }) : t('legacy.alreadyDone')}</Text>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 14 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  explanation: { marginTop: 8, color: colors.text, lineHeight: 22 },
  example: {
    marginTop: 10,
    paddingLeft: 12,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
  },
  fr: { fontWeight: '700', color: colors.primaryDark },
  es: { color: colors.muted, fontStyle: 'italic', marginTop: 2 },
  done: { textAlign: 'center', marginTop: 12, fontWeight: '800', color: colors.success, fontSize: 16 },
});
