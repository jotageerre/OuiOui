// Una misión: contexto, pasos (cada uno abre la actividad de siempre) y, al terminar, el resultado:
// competencias medidas con las evidencias de la misión y conceptos «À revoir».
// Escenarios (v10): misiones largas con narración, pasos de decisión y un contexto persistente
// («Lo que ya sabemos»: decisiones y lo que el alumno dijo), que también recibe la conversación.
// Al volver a esta pantalla, el servidor detecta los pasos hechos (open_mission), sin que el cliente los declare.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StructuresCard } from '@/components/exercises/StructuresCard';
import { Banner } from '@/components/kit';
import { Button, ProgressBar } from '@/components/ui';
import type { IconName } from '@/constants/learning';
import { colors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { openMission, restartMission, scenarioDecide, skipMissionStep, type MissionDetail, type MissionStep } from '@/lib/experiences';
import { UsefulVocab } from '@/components/UsefulVocab';
import { playSound } from '@/lib/sound';
import { useI18n } from '@/i18n';
import { track } from '@/lib/analytics';
import { NextStepCard } from '@/components/progress/NextStepCard';
import { loadErrorMessage, userMessage } from '@/lib/errors';

const STEP_ICON: Record<MissionStep['type'], IconName> = {
  exercises: 'format-list-checks', speaking: 'microphone', writing: 'fountain-pen-tip', conversation: 'forum-outline', decision: 'call-split',
};

export default function MissionScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { refreshGame, refresh, showAchievements } = useGame();
  const { id } = useLocalSearchParams<{ id: string }>();
  const missionId = Number(id);
  const [m, setM] = useState<MissionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await openMission(missionId);
      setM((prev) => {
        if (next.kind === 'scenario' && !prev && next.status !== 'completed') track('scenario_started', { slug: next.slug, variant: next.variant?.key ?? 'base' });
        if (next.kind === 'scenario' && prev && prev.status !== 'completed' && next.status === 'completed') track('scenario_completed', { slug: next.slug });
        // Se acaba de completar al volver de su último paso: celebración (también visual)
        if (prev && prev.status !== 'completed' && next.status === 'completed') {
          playSound('lesson_complete');
          showAchievements(next.results?.new_achievements);
          refreshGame();
          refresh().catch(() => {});
        }
        return next;
      });
      setError(null);
    } catch (e) {
      setError(loadErrorMessage(e));
    }
  }, [missionId, refreshGame, refresh, showAchievements]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function openStep(s: MissionStep) {
    if (!m) return;
    switch (s.type) {
      case 'exercises':
        return router.push({ pathname: '/session', params: { mission: String(m.id), step: String(s.index), title: s.title } });
      case 'speaking':
        return s.speaking_prompt_id && router.push({ pathname: '/speaking/[id]', params: { id: String(s.speaking_prompt_id) } });
      case 'writing':
        return s.writing_prompt_id && router.push({ pathname: '/writing/[id]', params: { id: String(s.writing_prompt_id) } });
      case 'conversation':
        return s.scenario_id && router.push({ pathname: '/conversation/new', params: {
          scenarioId: String(s.scenario_id), level: m.level, ...(s.variant ? { variant: s.variant } : {}),
          // En un escenario, la conversación conoce el contexto (decisiones y lo ya dicho)
          ...(m.kind === 'scenario' ? { mission: String(m.id) } : {}) } });
      case 'decision':
        return;
    }
  }

  async function decide(s: MissionStep, option: string) {
    setBusy(true);
    try {
      setM(await scenarioDecide(missionId, s.index, option));
    } catch (e) {
      setError(userMessage(e, 'saveResult'));
    } finally {
      setBusy(false);
    }
  }

  async function skip(s: MissionStep) {
    setBusy(true);
    try {
      setM(await skipMissionStep(missionId, s.index));
    } catch (e) {
      setError(userMessage(e, 'saveResult'));
    } finally {
      setBusy(false);
    }
  }

  function redo() {
    Alert.alert(t('explore.missions.redo'), t('explore.missions.redoConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('explore.missions.redo'), onPress: async () => { setBusy(true); try { setM(await restartMission(missionId)); } finally { setBusy(false); } } },
    ]);
  }

  if (!m) {
    return error ? (
      <View style={styles.content}>
        <Banner tone="error" message={error} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  // V2: los pasos de otra rama o variante no cuentan; los que dependen de algo pendiente esperan
  const playable = m.steps.filter((s) => s.status !== 'not_applicable');
  const next = playable.find((s) => s.status === 'pending' && s.applies !== null);
  const done = playable.filter((s) => s.status !== 'pending').length;
  const hidden = m.steps.length - playable.length;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: m.title_fr }} />
      {error && <Banner tone="error" message={error} />}
      <View style={styles.card}>
        <Text style={styles.kicker}>{t('explore.missions.context')}</Text>
        <Text style={styles.body}>{m.context}</Text>
        {m.variant && (
          <Text style={styles.variant}>🎲 {t('usage.scenario.variant', { label: m.variant.label })}
            {m.variant.count > 1 ? ` · ${t('usage.scenario.variantHint')}` : ''}</Text>
        )}
        <ProgressBar value={done / Math.max(playable.length, 1)} color={colors.primary} height={8} />
        <Text style={styles.meta}>
          {m.kind === 'scenario' ? `${t('usage.scenario.badge')} · ` : ''}{t('explore.missions.progress', { done: String(done), total: String(playable.length) })} · {m.level}
        </Text>
        {hidden > 0 && <Text style={styles.small}>{t('usage.scenario.hiddenSteps', { count: hidden })}</Text>}
      </View>

      {/* Escenario: lo que ya sabemos (contexto persistente guardado en el servidor) */}
      {m.kind === 'scenario' && m.scenario && (Object.keys(m.scenario.decisions).length > 0 || Object.keys(m.scenario.facts).length > 0) && (
        <View style={styles.card}>
          <Text style={styles.kicker}>{t('usage.scenario.known')}</Text>
          {Object.entries(m.scenario.decisions).map(([k, d]) => (
            <Text key={k} style={styles.body}>✓ {t('usage.scenario.youChose', { text: d.fr })}</Text>
          ))}
          {Object.entries(m.scenario.facts).map(([k, f]) => (
            <Text key={k} style={styles.body} numberOfLines={3}>💬 {t('usage.scenario.youSaid', { text: f })}</Text>
          ))}
        </View>
      )}

      {/* Resultado al terminar */}
      {m.status === 'completed' && m.results && (
        <View style={[styles.card, { borderColor: colors.success }]}>
          <Text style={styles.resultTitle} accessibilityRole="header">{m.kind === 'scenario' ? t('usage.scenario.resultTitle') : t('explore.missions.resultTitle')}</Text>
          {/* Objetivo de la misión (solo con evidencias suficientes) */}
          {m.results.focus && <Text style={styles.kicker}>{t('explore.missions.focus')}</Text>}
          {m.results.focus && (
            <View style={styles.resultRow}>
              <Text style={[styles.body, { fontWeight: '900' }]}>{m.results.focus.label}</Text>
              <Text style={styles.score}>{m.results.focus.score} %</Text>
            </View>
          )}
          {Object.entries(m.results.skills).map(([skill, score]) => (
            <View key={skill} style={styles.resultRow}>
              <Text style={styles.body}>{t(`progress.skills.names.${skill as keyof typeof m.results.skills}`)}</Text>
              <Text style={styles.score}>{score} %</Text>
            </View>
          ))}
          <StructuresCard bare used={m.results.structures?.map((s) => s.label)} />
          <Text style={styles.kicker}>{t('explore.missions.toReview')}</Text>
          {m.results.to_review.length === 0
            ? <Text style={styles.body}>{t('explore.missions.nothingToReview')}</Text>
            : m.results.to_review.map((c) => (
              <Button key={c.concept} title={`• ${c.label}`} variant="secondary" icon="target"
                onPress={() => router.push({ pathname: '/session', params: { review: 'concept', key: c.concept, title: c.label } })} />
            ))}
          {m.kind === 'scenario' && (m.scenario?.vocabulary_used.length ?? 0) > 0 && (
            <>
              <Text style={styles.kicker}>{t('usage.scenario.vocabularyUsed')}</Text>
              <Text style={styles.body}>{m.scenario?.vocabulary_used.join(' · ')}</Text>
            </>
          )}
          {m.kind === 'scenario' && (m.scenario?.words.length ?? 0) > 0 && <UsefulVocab items={m.scenario?.words} />}
          {m.results.xp > 0 && <Text style={styles.xp}>{t('explore.missions.xpEarned', { xp: String(m.results.xp) })}</Text>}
          <Button title={t('explore.missions.redo')} variant="secondary" icon="restart" onPress={redo} loading={busy} />
        </View>
      )}
      {m.status === 'completed' && m.kind === 'scenario' && <NextStepCard />}

      {/* Pasos */}
      {playable.map((s) => (
        <View key={s.index} style={[styles.step, s === next && { borderColor: colors.primary }, s.recovery && styles.recoveryStep]}>
          <View style={styles.stepHead}>
            <MaterialCommunityIcons name={s.status === 'done' ? 'check-circle' : s.status === 'skipped' ? 'skip-next-circle-outline' : STEP_ICON[s.type]}
              size={24} color={s.status === 'done' ? colors.success : s.status === 'skipped' ? colors.muted : colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.stepTitle}>{s.recovery ? '🔧 ' : ''}{s.title}</Text>
              <Text style={styles.meta}>
                {t(`explore.missions.stepTypes.${s.type}`)}
                {s.status === 'done' ? ` · ${t('explore.missions.stepDone')}${s.score !== null ? ` · ${t('explore.missions.score', { n: String(s.score) })}` : ''}` : ''}
                {s.status === 'skipped' ? ` · ${t('explore.missions.stepSkipped')}` : ''}
                {s.recovery ? ` · ${t('usage.scenario.recovery')}` : ''}
              </Text>
              {s.status === 'pending' && s.applies === null && (
                <Text style={styles.small}>{s.recovery ? t('usage.scenario.recoveryPending') : t('usage.scenario.branchPending')}</Text>
              )}
            </View>
          </View>
          {!!s.narration && <Text style={styles.narration}>{s.narration}</Text>}
          {/* Decisión: elegir una opción (sin respuesta correcta; cambia el contexto) */}
          {s.type === 'decision' && s.decision && (
            <View style={{ gap: 6 }}>
              <Text style={styles.decisionPrompt}>{s.decision.prompt_fr}</Text>
              {s.decision.options.map((o) => {
                const chosen = s.decision?.chosen === o.key;
                return (
                  <Pressable key={o.key} disabled={s.status !== 'pending' || busy || m.status === 'completed'} onPress={() => decide(s, o.key)}
                    style={[styles.option, chosen && styles.optionChosen]} accessibilityRole="button" accessibilityState={{ selected: chosen }}>
                    <Text style={styles.optionFr}>{o.fr}</Text>
                    <Text style={styles.meta}>{o.label}</Text>
                  </Pressable>
                );
              })}
              {/* V2: consecuencia de la opción elegida */}
              {!!s.decision.consequence && <Text style={styles.consequence}>→ {s.decision.consequence}</Text>}
            </View>
          )}
          {s.status === 'pending' && s.applies !== null && m.status !== 'completed' && s.type !== 'decision' && (
            <>
              <Button title={t('explore.missions.start')} icon="play" variant={s === next ? 'primary' : 'secondary'} onPress={() => openStep(s)} />
              {s.type !== 'exercises' && (
                <>
                  <Text style={styles.small}>{t('explore.missions.skipHint')}</Text>
                  <Button title={t('explore.missions.skip')} variant="secondary" icon="skip-next" onPress={() => skip(s)} loading={busy} />
                </>
              )}
            </>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border },
  kicker: { fontWeight: '900', color: colors.muted, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.5 },
  body: { color: colors.text, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  step: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 8, borderWidth: 1.5, borderColor: colors.border },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepTitle: { fontWeight: '800', color: colors.text },
  resultTitle: { fontSize: 20, fontWeight: '900', color: colors.success },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between' },
  score: { fontWeight: '900', color: colors.text },
  xp: { fontWeight: '900', color: colors.gold },
  narration: { color: colors.text, fontStyle: 'italic', lineHeight: 20 },
  variant: { color: colors.primaryDark, fontWeight: '800' },
  consequence: { color: colors.primaryDark, fontWeight: '700', lineHeight: 20 },
  recoveryStep: { borderStyle: 'dashed' },
  decisionPrompt: { color: colors.primaryDark, fontWeight: '900', fontSize: 16 },
  option: { borderWidth: 2, borderColor: colors.border, borderRadius: radius, padding: 10, backgroundColor: colors.bg },
  optionChosen: { borderColor: colors.success, backgroundColor: colors.successBg },
  optionFr: { color: colors.text, fontWeight: '800' },
});
