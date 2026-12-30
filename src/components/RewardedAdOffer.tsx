// Oferta OPCIONAL de un anuncio recompensado cuando se agotan los usos de IA del día. Nunca bloquea nada: sin anuncios, el resto de OuiOui
// (Ruta, repasos, ejercicios) sigue igual y los usos gratuitos vuelven mañana. El crédito lo concede el SERVIDOR tras la verificación
// firmada de Google; aquí solo se muestra el estado («verificando», «pendiente», «listo»).
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AdsDebugPanel } from '@/components/AdsDebugPanel';
import { Button } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { type AdOffer } from '@/lib/ads-core';
import { useAdPhase, watchRewardedAd } from '@/lib/ads';

export function RewardedAdOffer({ offer, testID = 'ai-credits-ad' }: { offer: AdOffer; testID?: string }) {
  const { t } = useI18n();
  const phase = useAdPhase();
  if (offer.kind === 'hidden') return null;

  const busy = phase === 'preparing' || phase === 'loading' || phase === 'showing' || phase === 'verifying';
  const status: Record<string, string | undefined> = {
    preparing: t('errors.ai.credits.ads.preparing'), loading: t('errors.ai.credits.ads.loading'), showing: t('errors.ai.credits.ads.showing'),
    verifying: t('errors.ai.credits.ads.verifying'), delayed: t('errors.ai.credits.ads.delayed'), confirmed: t('errors.ai.credits.ads.confirmed'),
    no_fill: t('errors.ai.credits.ads.noFill'), consent: t('errors.ai.credits.ads.consent'), error: t('errors.ai.credits.ads.error'),
  };

  return (
    <View style={styles.box} testID={testID}>
      {offer.kind === 'unsupported' && <Text style={styles.sub} testID={`${testID}-unsupported`}>{t('errors.ai.credits.ads.unsupported')}</Text>}
      {offer.kind === 'age_needed' && (
        <Button title={t('errors.ai.credits.ads.age.cta')} onPress={() => router.push('/ads-age')} variant="secondary" icon="account-check-outline" testID={`${testID}-age`} />
      )}
      {offer.kind === 'unavailable' && <Text style={styles.sub} testID={`${testID}-unavailable`}>{t('errors.ai.credits.ads.unavailable')}</Text>}
      {offer.kind === 'blocked' && (
        <Text style={styles.sub} testID={`${testID}-blocked`}>
          {offer.reason === 'daily_cap' ? t('errors.ai.credits.ads.dailyCap', { count: offer.dailyCap }) : t('errors.ai.credits.ads.extraCap', { count: offer.extraMax })}
        </Text>
      )}
      {offer.kind === 'ready' && (
        <>
          <Button title={t('errors.ai.credits.watchAd')} onPress={() => { void watchRewardedAd(); }} variant="secondary" icon="play-circle-outline"
            loading={busy} disabled={busy || phase === 'delayed'} testID={`${testID}-button`} />
          <Text style={styles.sub}>{t('errors.ai.credits.ads.left', { count: offer.adsLeft })}</Text>
          <Text style={styles.hint}>{t('errors.ai.credits.ads.rule', { days: offer.ttlDays, max: offer.extraMax })}</Text>
          <Text style={styles.hint}>{t('errors.ai.credits.ads.optional')}</Text>
        </>
      )}
      <AdsDebugPanel />
      {status[phase] && offer.kind === 'ready' && (
        <Text style={[styles.sub, phase === 'confirmed' && styles.ok]} accessibilityLiveRegion="polite" testID={`${testID}-status`}>{status[phase]}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'stretch', gap: space.xs, marginTop: space.sm },
  sub: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  ok: { color: colors.success, fontWeight: '700' },
});
