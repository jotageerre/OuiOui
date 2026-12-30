// «Corregir mis errores» tras Écrire, Parler o una corrección de Mon carnet («Practicar esta corrección»): 2–5 ejercicios de los conceptos fallados EN ESA actividad
// (errores de la evaluación + evidencias guardadas). Solo se ofrece si hay ejercicios reales para practicarlos;
// la pronunciación no entra (no hay errores fonéticos medidos, no se inventan).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { getCorrectivePreview, type CorrectivePreview, type CorrectiveSource } from '@/lib/progress';
import { useI18n } from '@/i18n';

export function CorrectiveCta({ source, refId }: { source: CorrectiveSource; refId: string | null | undefined }) {
  const { t } = useI18n();
  const [preview, setPreview] = useState<CorrectivePreview | null>(null);

  // Al volver de la mini sesión se recalcula (los conceptos siguen ahí; el estado de dominio ya mejoró en el servidor)
  useFocusEffect(useCallback(() => {
    if (!refId) return;
    getCorrectivePreview(source, refId).then(setPreview, () => setPreview(null));
  }, [source, refId]));

  if (!refId || !preview || preview.concepts.length === 0) return null;
  const practicable = preview.concepts.filter((c) => c.practicable);
  if (!preview.available || practicable.length === 0) {
    return <Text style={styles.muted}>{t('loop.corrective.none')}</Text>;
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>🎯 {t('loop.corrective.title')}</Text>
      <Text style={styles.muted} numberOfLines={3}>
        {t('loop.corrective.concepts', { list: practicable.map((c) => c.label).join(' · ') })}
      </Text>
      <Text style={styles.muted}>{t('loop.corrective.hint')}</Text>
      <Button title={t('loop.corrective.cta')} icon="play"
        onPress={() => router.push({ pathname: '/session', params: { corrective: source, ref: refId } })} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.primary, padding: 14, gap: 8 },
  title: { color: colors.primaryDark, fontWeight: '900', fontSize: 17 },
  muted: { color: colors.muted, lineHeight: 20 },
});
