// Panel de eventos del SDK de anuncios SOLO EN DESARROLLO (__DEV__). En producción no se renderiza nada.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, space } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { clearAdsLog, useAdsLog } from '@/lib/ads-debug';

export function AdsDebugPanel() {
  const { t } = useI18n();
  const log = useAdsLog();
  if (typeof __DEV__ === 'undefined' || !__DEV__) return null;
  const t0 = log[0]?.t ?? 0;
  return (
    <View style={styles.box} testID="ads-debug-panel">
      <Pressable onPress={clearAdsLog} accessibilityRole="button" accessibilityLabel={t('errors.ai.credits.ads.debugClear')}>
        <Text style={styles.title}>{t('errors.ai.credits.ads.debugTitle')}</Text>
      </Pressable>
      {log.length === 0 ? <Text style={styles.line}>—</Text> : log.map((e, i) => (
        <Text key={i} style={styles.line}>{`+${((e.t - t0) / 1000).toFixed(1)}s  ${e.name}${e.detail ? `  ${e.detail}` : ''}`}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: space.sm, padding: space.sm, borderRadius: radii.small, borderWidth: 1, borderColor: colors.border, gap: 2 },
  title: { fontWeight: '800', fontSize: 11, color: colors.muted },
  line: { fontSize: 10, color: colors.muted, fontFamily: 'monospace' },
});
