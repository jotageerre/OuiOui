// Estructuras detectadas por el servidor (sin IA) en una respuesta, un texto o una grabación:
//   «Structures utilisées»  ✓ las bien usadas
//   «À revoir»              ⚠ errores de estructura con la forma incorrecta y la correcta
// No inventa nada: si el servidor no detectó ninguna, no se muestra.
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import type { StructureIssue } from '@/lib/types';
import { t } from '@/i18n/core';

interface Props {
  used?: string[];
  issues?: StructureIssue[];
  /** Dentro del panel de feedback: sin tarjeta propia. */
  bare?: boolean;
}

export function StructuresCard({ used = [], issues = [], bare }: Props) {
  if (!used.length && !issues.length) return null;
  return (
    <View style={[styles.wrap, !bare && styles.card]}>
      {issues.length > 0 && (
        <View style={styles.block}>
          <Text style={styles.title}>{t('session.structures.toReview')}</Text>
          {issues.map((i, n) => (
            <View key={`${i.label}-${n}`} style={styles.issue}>
              <Text style={styles.label}>⚠ {i.label}</Text>
              <Text style={styles.wrong} accessibilityLabel={t('session.structures.a11yWrong', { text: i.wrong })}>{i.wrong} ❌</Text>
              <Text style={styles.right} accessibilityLabel={t('session.structures.a11yRight', { text: i.right })}>{i.right} ✅</Text>
              {!!i.note && <Text style={styles.note}>{i.note}</Text>}
            </View>
          ))}
        </View>
      )}
      {used.length > 0 && (
        <View style={styles.block}>
          <Text style={styles.title}>{t('session.structures.used')}</Text>
          <View style={styles.chips}>
            {used.map((u) => <Text key={u} style={styles.chip}>✓ {u}</Text>)}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, borderWidth: 1, borderColor: colors.border },
  block: { gap: 6 },
  title: { fontWeight: '900', color: colors.text },
  issue: { gap: 2 },
  label: { color: colors.warning, fontWeight: '800' },
  wrong: { color: colors.error, textDecorationLine: 'line-through', fontWeight: '700' },
  right: { color: colors.success, fontWeight: '900' },
  note: { color: colors.muted, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: colors.successBg, color: colors.success, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
});
