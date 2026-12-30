// «Usos gratuitos de IA hoy: 3/5» — saldo REAL del servidor, compartido entre Écrire, Parler, Conversation, DELF, Carnet…
// Con usos extra (anuncios recompensados) se muestran aparte y con su fecha de caducidad.
// Con 0: «Has utilizado tus 5 usos gratuitos de hoy» + hora de renovación + (si el servidor lo permite) la oferta OPCIONAL de ver un
// anuncio para conseguir +1 uso. No muestra tokens, costes ni errores del proveedor. Las actividades sin IA siguen con 0 usos.
import { StyleSheet, Text, View } from 'react-native';
import { RewardedAdOffer } from '@/components/RewardedAdOffer';
import { colors, radii, space } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { adOffer } from '@/lib/ads-core';
import { adsSupported } from '@/lib/ads';
import { creditsView, renewalInfo, shortDate } from '@/lib/ai-credits-core';
import { useAiCredits } from '@/lib/ai-credits';

export function AiCreditsIndicator({ testID = 'ai-credits' }: { testID?: string }) {
  const { t } = useI18n();
  const credits = useAiCredits();
  const view = creditsView(credits);
  if (view.kind === 'hidden' || !credits) return null;

  if (view.kind === 'available') {
    const label = t('errors.ai.credits.label', { left: view.left, limit: view.limit });
    const extra = view.extra > 0
      ? `${t('errors.ai.credits.extra', { count: view.extra })}${credits.extraExpiresAt ? ` ${t('errors.ai.credits.extraExpires', { date: shortDate(credits.extraExpiresAt) })}` : ''}`
      : null;
    return (
      <View style={styles.box} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${label}${extra ? `. ${extra}` : ''}`} testID={testID}>
        <Text style={styles.text}>{label}{extra ? ` · ${extra}` : ''}</Text>
      </View>
    );
  }

  const renewal = renewalInfo(credits.resetsAt);
  return (
    <View style={[styles.box, styles.empty]} testID={testID}>
      <View accessible accessibilityLiveRegion="polite" style={styles.box}>
        <Text style={[styles.text, styles.emptyText]}>{t('errors.ai.credits.empty', { limit: view.limit })}</Text>
        <Text style={styles.sub}>
          {t(renewal.day === 'today' ? 'errors.ai.credits.renewsToday' : 'errors.ai.credits.renewsTomorrow', { time: renewal.time })}
        </Text>
      </View>
      <RewardedAdOffer offer={adOffer(credits, adsSupported())} testID={`${testID}-ad`} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: space.xs },
  empty: { backgroundColor: colors.card, borderRadius: radii.medium, padding: space.md },
  text: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  emptyText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  sub: { color: colors.muted, fontSize: 13, textAlign: 'center' },
});
