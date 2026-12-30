// EXPRESIÓN LIBRE: lista de actividades disponibles (opinión y, cuando existan imágenes verificadas, «Décris l'image») e historial.
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionCard } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ALL_ACTIVITIES } from '@/content/expression';
import { useI18n } from '@/i18n';
import { isAvailable } from '@/lib/expression/core';
import { clearHistory, loadHistory, type Attempt } from '@/lib/expression/store';
import type { Level } from '@/lib/types';

const LEVELS: Level[] = ['A2', 'B1', 'B2', 'C1'];

export default function ExpressionIndex() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const [history, setHistory] = useState<Attempt[]>([]);
  useFocusEffect(useCallback(() => { loadHistory(userId).then(setHistory); }, [userId]));

  const available = useMemo(() => ALL_ACTIVITIES.filter(isAvailable), []);
  const hasImages = available.some((a) => a.kind === 'image');
  const best = (id: string) => history.filter((h) => h.activityId === id).reduce((m, h) => Math.max(m, h.result.total), -1);
  const open = (id: string) => router.push({ pathname: '/expression/[id]', params: { id } } as unknown as Href);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>{t('preBeta.expr.intro')}</Text>
      {!hasImages && <Text style={styles.note}>{t('preBeta.expr.imagesPending')}</Text>}

      {LEVELS.map((level) => {
        const items = available.filter((a) => a.level === level);
        if (!items.length) return null;
        return (
          <View key={level} style={{ gap: 8 }}>
            <Text style={[styles.h, { color: levelColors[level] }]} accessibilityRole="header">{t('preBeta.expr.levelHeading', { level })}</Text>
            {items.map((a) => (
              <ActionCard key={a.id} icon={a.kind === 'image' ? 'image-outline' : 'comment-text-outline'} color={levelColors[level]} title={a.title_fr}
                subtitle={`${a.title_es}${best(a.id) >= 0 ? ` · ${best(a.id)}/100` : ''}`} onPress={() => open(a.id)} />
            ))}
          </View>
        );
      })}

      <Button title={t('preBeta.expr.creditsLink')} variant="ghost" onPress={() => router.push('/expression/credits' as Href)} />

      <Text style={styles.h} accessibilityRole="header">{t('preBeta.expr.history')}</Text>
      {history.length === 0 ? <Text style={styles.muted}>{t('preBeta.expr.historyEmpty')}</Text> : (
        <>
          {history.slice(0, 10).map((h) => {
            const a = ALL_ACTIVITIES.find((x) => x.id === h.activityId);
            return (
              <Card key={h.id} style={{ gap: 2 }}>
                <Text style={styles.name}>{a?.title_fr ?? h.activityId}</Text>
                <Text style={styles.muted}>{new Date(h.at).toLocaleDateString()} · {t(`preBeta.expr.modality.${h.modality}` as 'preBeta.expr.modality.text')} · {t('preBeta.expr.words', { n: h.words })} · {h.result.total}/100</Text>
              </Card>
            );
          })}
          <Button title={t('preBeta.expr.historyDelete')} variant="ghost" onPress={() => Alert.alert(t('preBeta.expr.historyDelete'), '', [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('common.delete'), style: 'destructive', onPress: async () => { await clearHistory(userId); setHistory([]); } },
          ])} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  h: { fontWeight: '900', fontSize: 18, color: colors.text },
  muted: { color: colors.muted, lineHeight: 20 },
  note: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: radius, lineHeight: 20, fontWeight: '700' },
  name: { fontWeight: '900', color: colors.text },
});
