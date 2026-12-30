// PRACTICAR: Écrire (producción escrita), Parler (oral), Conversation (escenarios con IA) y Grammaire.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionCard, LevelSelector, ScreenHeader } from '@/components/kit';
import { speakingKinds, type IconName } from '@/constants/learning';
import { colors, levelColors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { practiceTopic } from '@/lib/navigation';
import { getSpeakingPrompts, getWritingPrompts, listGrammarTopics } from '@/lib/study';
import { getConversationHistory, getScenarios, type Scenario } from '@/lib/conversation';
import type { SpeakingPrompt, WritingPrompt } from '@/lib/study-types';
import type { Level } from '@/lib/types';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

type Section = 'write' | 'speak' | 'talk' | 'grammar';

const SECTIONS: { key: Section; icon: IconName }[] = [
  { key: 'write', icon: 'fountain-pen-tip' },
  { key: 'speak', icon: 'microphone' },
  { key: 'talk', icon: 'forum-outline' },
  { key: 'grammar', icon: 'book-open-variant' },
];

export default function PracticeScreen() {
  const { t } = useI18n();
  const { prefs } = useGame();
  const [level, setLevel] = useState<Level>(prefs.currentLevel ?? 'A2');
  const [section, setSection] = useState<Section>('write');
  const [writing, setWriting] = useState<WritingPrompt[] | null>(null);
  const [speaking, setSpeaking] = useState<SpeakingPrompt[] | null>(null);
  const [topics, setTopics] = useState<{ id: number; title: string; summary: string; level: Level }[] | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getConversationHistory>> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [scenariosError, setScenariosError] = useState<unknown>(null);

  const load = useCallback(async () => {
    const [w, s, t, c, h] = await Promise.allSettled([
      getWritingPrompts(level), getSpeakingPrompts(level), listGrammarTopics(level), getScenarios(), getConversationHistory(),
    ]);
    if (w.status === 'fulfilled') setWriting(w.value);
    if (s.status === 'fulfilled') setSpeaking(s.value);
    if (t.status === 'fulfilled') setTopics(t.value);
    if (c.status === 'fulfilled') { setScenarios(c.value); setScenariosError(null); } else setScenariosError(c.reason ?? true);
    if (h.status === 'fulfilled') setHistory(h.value);
  }, [level]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('practice.title')} subtitle={t('practice.subtitle')} />
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        {/* Usar el francés (v10): DELF, Scénarios, Shadowing y lo guardado */}
        <Text style={styles.hubTitle} accessibilityRole="header">{t('usage.hub.title')}</Text>
        <View style={styles.hub}>
          <ActionCard icon="cards-outline" color="#1D5BD8" title={t('preBeta.cartes.title')} subtitle={t('preBeta.cartes.hubSubtitle')}
            onPress={() => router.push('/cartes' as Href)} style={styles.hubCard} />
          <ActionCard icon="image-text" color="#BE185D" title={t('preBeta.expr.title')} subtitle={t('preBeta.expr.hubSubtitle')}
            onPress={() => router.push('/expression' as Href)} style={styles.hubCard} />
          <ActionCard icon="newspaper-variant" color="#B45309" title={t('preBeta.alaune.title')} subtitle={t('preBeta.alaune.hubSubtitle')}
            onPress={() => router.push('/alaune' as Href)} style={styles.hubCard} />
          <ActionCard icon="certificate-outline" color="#B45309" title={t('usage.hub.delf')} subtitle={t('usage.hub.delfHint')}
            onPress={() => router.push('/delf' as Href)} style={styles.hubCard} />
          <ActionCard icon="home-search-outline" color="#047857" title={t('usage.hub.scenarios')} subtitle={t('usage.hub.scenariosHint')}
            onPress={() => router.push({ pathname: '/missions', params: { kind: 'scenario' } })} style={styles.hubCard} />
          <ActionCard icon="account-voice" color="#0E7490" title={t('usage.hub.shadowing')} subtitle={t('usage.hub.shadowingHint')}
            onPress={() => router.push('/shadowing')} style={styles.hubCard} />
          <ActionCard icon="star-outline" color="#CA8A04" title={t('personal.menu.favorites')} subtitle={t('personal.favorites.kinds.all')}
            onPress={() => router.push('/favorites')} style={styles.hubCard} />
          <ActionCard icon="notebook-outline" color="#7C3AED" title={t('personal.menu.carnet')} subtitle={t('personal.carnet.add')}
            onPress={() => router.push('/carnet')} style={styles.hubCard} />
        </View>

        <ActionCard icon="newspaper-variant-outline" color="#0F766E" title={t('preBeta.resources.title')} subtitle={t('preBeta.resources.hubSubtitle')}
          onPress={() => router.push('/resources' as Href)} />
        {/* Explorar: Missions, Histoires, Français réel y Prononciation */}
        <Text style={styles.hubTitle} accessibilityRole="header">{t('explore.hubTitle')}</Text>
        <View style={styles.hub}>
          <ActionCard icon="map-marker-path" color="#0F766E" title={t('nav.screens.missions')} subtitle={t('explore.hub.missions')}
            onPress={() => router.push('/missions')} style={styles.hubCard} />
          <ActionCard icon="book-open-page-variant" color="#7C3AED" title={t('nav.screens.stories')} subtitle={t('explore.hub.stories')}
            onPress={() => router.push('/stories')} style={styles.hubCard} />
          <ActionCard icon="newspaper-variant-outline" color="#B45309" title={t('nav.screens.realFrench')} subtitle={t('explore.hub.real')}
            onPress={() => router.push('/real')} style={styles.hubCard} />
          <ActionCard icon="account-voice" color="#BE185D" title={t('nav.screens.pronunciation')} subtitle={t('explore.hub.pronunciation')}
            onPress={() => router.push('/pronunciation')} style={styles.hubCard} />
        </View>

        <LevelSelector value={level} onChange={setLevel} />

        {/* Selector de sección */}
        <View style={styles.segment} accessibilityRole="tablist">
          {SECTIONS.map((s) => {
            const active = section === s.key;
            return (
              <Pressable key={s.key} onPress={() => setSection(s.key)} style={[styles.segmentItem, active && styles.segmentActive]}
                accessibilityRole="tab" accessibilityState={{ selected: active }}>
                <MaterialCommunityIcons name={s.icon} size={18} color={active ? colors.cream : colors.primaryDark} />
                <Text style={[styles.segmentText, active && { color: colors.cream }]}>{t(`practice.sections.${s.key}`)}</Text>
              </Pressable>
            );
          })}
        </View>

        {section === 'write' && (
          <>
            <ActionCard icon="history" color="#C2410C" title={t('practice.myTexts')} subtitle={t('practice.myTextsSubtitle')}
              onPress={() => router.push('/writing/history')} />
            {writing?.map((p) => (
              <Pressable key={p.id} onPress={() => router.push({ pathname: '/writing/[id]', params: { id: String(p.id) } })}
                style={({ pressed }) => [styles.prompt, pressed && { transform: [{ scale: 0.99 }] }]} accessibilityRole="button">
                <View style={styles.promptHead}>
                  <Text style={[styles.level, { backgroundColor: levelColors[p.level] }]}>{p.level}</Text>
                  <Text style={styles.promptTitle} numberOfLines={2}>{p.title}</Text>
                  {p.best_score !== null && <Text style={styles.score}>{p.best_score}</Text>}
                </View>
                <Text style={styles.task} numberOfLines={3}>{p.task_fr}</Text>
                <Text style={styles.meta}>
                  {t('practice.wordRange', { min: String(p.min_words), max: String(p.max_words) })}{p.attempts > 0 ? ` · ${t('common.attempts', { count: p.attempts })}` : ''}
                  {p.node_id ? t('practice.inYourPath') : ''}
                </Text>
              </Pressable>
            ))}
            {writing?.length === 0 && <Text style={styles.muted}>{t('practice.promptsSoon')}</Text>}
          </>
        )}

        {section === 'speak' && (
          <>
            <ActionCard icon="history" color="#C2410C" title={t('practice.myAudios')} subtitle={t('practice.myAudiosSubtitle')}
              onPress={() => router.push('/audios')} />
            {(['repeat', 'answer', 'situation'] as const).map((kind) => {
              const items = speaking?.filter((p) => p.kind === kind) ?? [];
              if (items.length === 0) return null;
              return (
                <View key={kind} style={{ gap: 8 }}>
                  <Text style={styles.group}>{speakingKinds[kind].label} · {speakingKinds[kind].description}</Text>
                  {items.map((p) => (
                    <Pressable key={p.id} onPress={() => router.push({ pathname: '/speaking/[id]', params: { id: String(p.id) } })}
                      style={styles.speak} accessibilityRole="button">
                      <MaterialCommunityIcons name={speakingKinds[kind].icon} size={22} color="#BE185D" />
                      <Text style={styles.speakText} numberOfLines={2}>{p.prompt_fr}</Text>
                      {p.attempts > 0 && <MaterialCommunityIcons name="check-circle" size={20} color={colors.success} />}
                    </Pressable>
                  ))}
                </View>
              );
            })}
          </>
        )}

        {section === 'talk' && (
          <>
            <Text style={styles.muted}>
              {t('practice.talkIntro')}
            </Text>
            {scenarios?.map((sc) => (
              <Pressable key={sc.id}
                onPress={() => router.push({ pathname: '/conversation/new', params: { scenarioId: String(sc.id), level } })}
                style={({ pressed }) => [styles.speak, pressed && { opacity: 0.85 }]} accessibilityRole="button"
                accessibilityLabel={`${sc.title_fr}: ${sc.goal_es}`}>
                <MaterialCommunityIcons name={sc.icon as IconName} size={26} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.promptTitle}>{sc.title_fr}</Text>
                  <Text style={styles.meta} numberOfLines={2}>{sc.goal_es}</Text>
                  {sc.recommended && <Text style={styles.recommended}>{t('progress.goal.recommended')}</Text>}
                </View>
                <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
              </Pressable>
            ))}
            {scenarios === null && !scenariosError && <ActivityIndicator color={colors.primary} />}
            {scenarios === null && !!scenariosError && <Text style={styles.muted}>{loadErrorMessage(scenariosError)}</Text>}
            {history && history.length > 0 && (
              <>
                <Text style={styles.group}>{t('practice.yourConversations')}</Text>
                {history.slice(0, 5).map((h) => (
                  <Pressable key={h.id} onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: h.id } })}
                    style={styles.speak} accessibilityRole="button">
                    <MaterialCommunityIcons name={h.icon as IconName} size={22} color={colors.muted} />
                    <Text style={styles.speakText} numberOfLines={2}>{h.title_fr} · {h.level}</Text>
                    <Text style={styles.meta}>
                      {h.status === 'finished' ? t('practice.summary') : h.status === 'active' ? t('practice.continue') : '—'}
                    </Text>
                  </Pressable>
                ))}
              </>
            )}
          </>
        )}

        {section === 'grammar' && (
          <>
            <ActionCard icon="clock-outline" color="#1D5BD8" title={t('preBeta.tenses.title')} subtitle={t('preBeta.tenses.hubSubtitle')}
              onPress={() => router.push('/tenses' as Href)} />
            <ActionCard icon="alphabetical-variant" color="#7C3AED" title={t('preBeta.conj.title')} subtitle={t('preBeta.conj.hubSubtitle')}
              onPress={() => router.push('/conjugator' as Href)} />
            <Text style={styles.muted}>{t('practice.grammarIntro')}</Text>
            {topics?.map((topic) => (
              <View key={topic.id} style={styles.topic}>
                <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/grammar/[id]', params: { id: String(topic.id) } })}
                  accessibilityRole="button" accessibilityLabel={t('practice.seeRuleA11y', { title: topic.title })}>
                  <Text style={styles.promptTitle}>{topic.title}</Text>
                  <Text style={styles.muted} numberOfLines={2}>{topic.summary}</Text>
                </Pressable>
                <Pressable onPress={() => practiceTopic(topic.id, topic.title)} style={styles.play}
                  accessibilityRole="button" accessibilityLabel={t('practice.practiceA11y', { title: topic.title })}>
                  <MaterialCommunityIcons name="play" size={24} color={colors.cream} />
                </Pressable>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hubTitle: { fontWeight: '900', fontSize: 18, color: colors.text },
  hub: { gap: 8 },
  hubCard: {},
  recommended: { color: colors.success, fontWeight: '800', fontSize: 12, marginTop: 2 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, backgroundColor: colors.card, borderRadius: 18, padding: 4, borderWidth: 1, borderColor: colors.border },
  segmentItem: { flexGrow: 1, flexBasis: '45%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 14 },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { fontWeight: '900', color: colors.primaryDark },
  prompt: { backgroundColor: colors.card, borderRadius: 20, padding: 14, gap: 6, borderWidth: 1, borderColor: colors.border },
  promptHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { color: colors.cream, fontWeight: '900', fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  promptTitle: { flex: 1, fontWeight: '900', color: colors.text, fontSize: 16 },
  score: { fontWeight: '900', color: colors.success, fontSize: 16 },
  task: { color: colors.text, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  muted: { color: colors.muted, lineHeight: 20 },
  group: { fontWeight: '900', color: colors.text, marginTop: 4 },
  speak: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius, padding: 14, borderWidth: 1, borderColor: colors.border, minHeight: 56 },
  speakText: { flex: 1, color: colors.text, fontWeight: '700' },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colors.border },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
