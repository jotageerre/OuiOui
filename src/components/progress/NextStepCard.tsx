// «PROCHAINE ÉTAPE» al terminar un DELF, un escenario, Écrire, Parler o Shadowing. No decide nada por su cuenta: es la
// misma recomendación del Review Engine que el «Siguiente paso» del resumen de sesión (la primera sección pendiente de
// get_review_plan). Así la recomendación es una sola en toda la app.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { getReviewPlan, type ReviewSection } from '@/lib/progress';
import { useI18n } from '@/i18n';
import { openReviewSection, reviewSectionTitle } from './ReviewPlanCard';

export function NextStepCard() {
  const { t } = useI18n();
  const [next, setNext] = useState<ReviewSection | null | undefined>(undefined);

  // Se recalcula al volver (lo que se acaba de hacer ya cuenta en el servidor)
  useFocusEffect(useCallback(() => {
    getReviewPlan().then((p) => setNext(p.sections.find((s) => !s.done) ?? null), () => setNext(undefined));
  }, []));

  if (next === undefined) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>{t('usage.next.title')}</Text>
      {next ? (
        <Pressable onPress={() => openReviewSection(next)} accessibilityRole="button" style={styles.row}>
          <Text style={styles.item} numberOfLines={2}>
            → {t('loop.summary.nextMinutes', { label: reviewSectionTitle(next), n: String(next.minutes) })}
          </Text>
          <Text style={styles.hint}>{t('usage.next.hint')}</Text>
        </Pressable>
      ) : (
        <Text style={styles.hint}>✓ {t('usage.next.allDone')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.selectedBg, borderRadius: radius, padding: 14, gap: 6 },
  kicker: { color: colors.primaryDark, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { gap: 2 },
  item: { color: colors.primaryDark, fontWeight: '900', fontSize: 16 },
  hint: { color: colors.muted, lineHeight: 19 },
});
