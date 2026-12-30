// Preparar una conversación: escenario, nivel y modo (texto o voz).
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Chip, LevelSelector } from '@/components/kit';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { SpeakButton } from '@/components/SpeakButton';
import { Button, Card } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, space, type } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { AiError, promptLoginIfNeeded } from '@/lib/ai';
import { getScenarios, startConversation, type Scenario } from '@/lib/conversation';
import type { Level } from '@/lib/types';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function NewConversationScreen() {
  const { t } = useI18n();
  // variant: situación concreta pedida por una misión
  const params = useLocalSearchParams<{ scenarioId: string; level?: string; variant?: string; mission?: string }>();
  const { prefs } = useGame();
  const insets = useSafeAreaInsets();
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [level, setLevel] = useState<Level>((params.level as Level) || prefs.currentLevel || 'A2');
  const [mode, setMode] = useState<'text' | 'voice'>('text');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getScenarios()
      .then((all) => setScenario(all.find((s) => s.id === Number(params.scenarioId)) ?? null))
      .catch((e) => setError(loadErrorMessage(e)));
  }, [params.scenarioId]);

  async function start() {
    if (!scenario || starting) return;
    setStarting(true);
    setError(null);
    try {
      const res = await startConversation({ scenarioId: scenario.id, level, mode, variant: params.variant, missionId: params.mission ? Number(params.mission) : undefined });
      router.replace({ pathname: '/conversation/[id]', params: { id: res.conversation_id } });
    } catch (e) {
      promptLoginIfNeeded(e);
      setError(e instanceof AiError ? e.friendly : t('conversation.startFailed'));
    } finally {
      setStarting(false);
    }
  }

  if (!scenario) {
    return (
      <View style={styles.centered}>
        {error ? <Banner tone="error" message={error} /> : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
      <Stack.Screen options={{ title: scenario.title_fr }} />
      <View style={styles.hero}>
        <MaterialCommunityIcons name={scenario.icon as IconName} size={36} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{scenario.title_fr}</Text>
          <Text style={styles.muted}>{scenario.title_es}</Text>
        </View>
      </View>

      <Card style={{ gap: space.sm }}>
        <Text style={styles.label}>{t('conversation.yourRole')}</Text>
        <Text style={styles.body}>{scenario.user_role_es}</Text>
        <Text style={styles.label}>{t('conversation.goal')}</Text>
        <Text style={styles.body}>{scenario.goal_es}</Text>
      </Card>

      <Card style={{ gap: space.sm }}>
        <Text style={styles.label}>{t('conversation.usefulExpressions')}</Text>
        {scenario.expressions.map((e) => (
          <View key={e} style={styles.expr}>
            <Text style={[styles.body, { flex: 1 }]}>{e}</Text>
            <SpeakButton text={e} />
          </View>
        ))}
      </Card>

      <Text style={styles.label}>{t('conversation.level')}</Text>
      <LevelSelector value={level} onChange={setLevel} />
      <Text style={styles.label}>{t('conversation.howPractice')}</Text>
      <View style={styles.row}>
        <Chip label={t('conversation.writing')} icon="keyboard-outline" selected={mode === 'text'} onPress={() => setMode('text')} />
        <Chip label={t('conversation.speaking')} icon="microphone" selected={mode === 'voice'} onPress={() => setMode('voice')} />
      </View>
      <Text style={styles.small}>
        {t('conversation.howItWorks')}
      </Text>
      {error && <Banner tone="error" message={error} />}
      <AiCreditsIndicator />
      <Button title={t('conversation.start')} icon="forum-outline" onPress={start} loading={starting} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.background },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: type.title,
  muted: { ...type.body, color: colors.muted },
  label: { ...type.heading },
  body: type.body,
  small: type.caption,
  expr: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
});
