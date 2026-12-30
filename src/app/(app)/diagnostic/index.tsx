// Test de nivel: presentación. El test es una sesión normal del motor de ejercicios (?diagnostic=1)
// con los ítems de exercises.context = 'diagnostic'; no cuesta vidas ni da XP, y se reanuda si se deja a medias.
// Nunca cambia el nivel solo: el resultado propone y el alumno confirma.
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mascot } from '@/components/Mascot';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { getDiagnosticResult, type DiagnosticResult } from '@/lib/progress';
import { useI18n } from '@/i18n';

export default function DiagnosticIntro() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [last, setLast] = useState<DiagnosticResult | null>(null);

  // Último test terminado (si lo hay)
  useFocusEffect(useCallback(() => {
    getDiagnosticResult().then(setLast, () => setLast(null));
  }, []));

  const skills = (['grammar', 'vocabulary', 'reading', 'listening'] as const).map((k) => t(`loop.diagnostic.skills.${k}`));

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: t('loop.diagnostic.title') }} />
      <Mascot mood="happy" size={110} message={t('loop.diagnostic.intro')} />
      <View style={styles.card}>
        {skills.map((s) => <Text key={s} style={styles.item}>• {s}</Text>)}
        <Text style={styles.muted}>{t('loop.diagnostic.notMeasured')}</Text>
      </View>
      <Text style={styles.muted}>{t('loop.diagnostic.retakeHint')}</Text>
      <Button title={t('loop.diagnostic.start')} icon="play"
        onPress={() => router.push({ pathname: '/session', params: { diagnostic: '1' } })} />
      {last?.finished && (
        <Button title={t('loop.diagnostic.lastResult')} variant="secondary" icon="chart-box-outline"
          onPress={() => router.push({ pathname: '/diagnostic/result', params: { session: last.session_id } })} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 14 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 6 },
  item: { color: colors.text, fontWeight: '700', fontSize: 16 },
  muted: { color: colors.muted, lineHeight: 20 },
});
