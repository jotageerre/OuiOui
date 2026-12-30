// Tema de gramática: explicación → regla → ejemplos → excepciones → errores
// frecuentes → PRACTICAR. Leer no cuenta como dominarlo: hay que hacer ejercicios.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mascot } from '@/components/Mascot';
import { SpeakButton } from '@/components/SpeakButton';
import { Button, Card } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, levelColors, radius } from '@/constants/theme';
import { getGrammarTopic } from '@/lib/learning';
import { ensureFreshPractice } from '@/lib/study';
import type { GrammarTopic } from '@/lib/types';
import { userMessage } from '@/lib/errors';
import { useI18n } from '@/i18n';
import { SaveFavorite } from '@/components/SaveFavorite';

export default function GrammarTopicScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ id: string; nodeId?: string }>();
  const topicId = Number(params.id);
  const nodeId = params.nodeId ? Number(params.nodeId) : null;
  const insets = useSafeAreaInsets();
  const [topic, setTopic] = useState<GrammarTopic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    getGrammarTopic(topicId)
      .then(setTopic)
      .catch((e) => setError(userMessage(e, 'loadRule')));
  }, [topicId]);

  // Desde la ruta: la práctica sustituye a esta pantalla para volver directo al mapa
  function practiceNode() {
    if (!nodeId || !topic) return;
    router.replace({ pathname: '/session', params: { nodeId: String(nodeId), title: topic.title } });
  }

  // "Pratiquer plus": ejercicios no vistos primero y, si se acaban, un lote nuevo con IA
  async function practiceTopic() {
    if (!topic || preparing) return;
    setPreparing(true);
    const { generated, notice } = await ensureFreshPractice(topic.id);
    setPreparing(false);
    if (notice) Alert.alert(t('session.practiceMore'), notice);
    else if (generated > 0) Alert.alert(t('session.practiceMore'), t('session.practiceMoreNew', { count: generated }));
    router.push({ pathname: '/session', params: { topicId: String(topic.id), title: t('path.practiceTitle', { title: topic.title }) } });
  }

  if (!topic) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: t('nav.screens.grammar') }} />
        {error ? <Mascot mood="oops" message={error} /> : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: t('nav.screens.grammar') }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 160 }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.level, { backgroundColor: levelColors[topic.level] }]}>{topic.level}</Text>
          <Text style={styles.title} accessibilityRole="header">{topic.title}</Text>
        </View>

        <Block icon="lightbulb-on-outline" title={t('practice.grammar.inShort')}>
          <Text style={styles.body}>{topic.summary}</Text>
        </Block>

        <Block icon="book-open-variant" title={t('practice.grammar.rule')} highlight>
          <Text style={styles.body}>{topic.rule}</Text>
        </Block>

        <Block icon="format-quote-open" title={t('practice.grammar.examples')}>
          {topic.examples.map((ex, i) => (
            <View key={i} style={styles.example}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fr}>{ex.fr}</Text>
                <Text style={styles.es}>{ex.es}</Text>
                <SaveFavorite kind="example" text={ex.fr} detail={ex.es} source="grammar" topicId={topic.id} label={t('personal.favorites.saveExample')} />
              </View>
              <SpeakButton text={ex.fr} />
            </View>
          ))}
        </Block>

        {topic.exceptions.length > 0 && (
          <Block icon="alert-circle-outline" title={t('practice.grammar.exceptions')}>
            {topic.exceptions.map((ex, i) => (
              <Text key={i} style={styles.bullet}>
                • {ex}
              </Text>
            ))}
          </Block>
        )}

        {topic.common_mistakes.length > 0 && (
          <Block icon="close-octagon-outline" title={t('practice.grammar.mistakes')}>
            {topic.common_mistakes.map((m, i) => (
              <View key={i} style={styles.mistake}>
                <Text style={styles.wrong}>✗ {m.wrong}</Text>
                <Text style={styles.right}>✓ {m.right}</Text>
                <Text style={styles.note}>{m.note}</Text>
              </View>
            ))}
          </Block>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        {nodeId ? (
          <>
            <Button title={t('practice.grammar.practice')} onPress={practiceNode} variant="primary" icon="arrow-right" />
            <Button title={t('session.practiceMore')} onPress={practiceTopic} loading={preparing} variant="secondary" icon="creation" />
          </>
        ) : (
          <Button title={t('practice.grammar.practice')} onPress={practiceTopic} loading={preparing} variant="primary" icon="arrow-right" />
        )}
      </View>
    </View>
  );
}

function Block({ icon, title, children, highlight }: {
  icon: IconName;
  title: string;
  children: ReactNode;
  highlight?: boolean;
}) {
  return (
    <Card style={[styles.block, highlight && styles.highlight]}>
      <View style={styles.blockHeader}>
        <MaterialCommunityIcons name={icon} size={20} color={colors.primary} />
        <Text style={styles.blockTitle}>{title}</Text>
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 },
  content: { padding: 16, gap: 14 },
  titleRow: { gap: 8 },
  level: {
    alignSelf: 'flex-start',
    color: colors.cream,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  title: { fontSize: 26, fontWeight: '900', color: colors.text },
  block: { gap: 8 },
  highlight: { borderColor: colors.primary, borderWidth: 2 },
  blockHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  blockTitle: { fontWeight: '900', color: colors.text, fontSize: 16 },
  body: { color: colors.text, lineHeight: 23, fontSize: 15 },
  example: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
    marginTop: 4,
  },
  fr: { fontWeight: '800', color: colors.primaryDark, fontSize: 15 },
  es: { color: colors.muted, fontStyle: 'italic', marginTop: 2 },
  bullet: { color: colors.text, lineHeight: 22 },
  mistake: { backgroundColor: colors.bg, borderRadius: radius, padding: 10, gap: 2 },
  wrong: { color: colors.error, fontWeight: '700', textDecorationLine: 'line-through' },
  right: { color: colors.success, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 13 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 4,
    backgroundColor: 'rgba(243,248,255,0.95)',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
