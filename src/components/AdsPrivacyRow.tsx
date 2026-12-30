// «Opciones de privacidad de anuncios» (Google UMP): aparece cuando UMP indica que son NECESARIAS (región con UMP y consentimiento ya gestionado en este
// móvil), AUNQUE el interruptor global de anuncios esté apagado: quien dio su consentimiento puede revisarlo o retirarlo siempre. Si UMP nunca se ha
// consultado (un menor, o quien nunca llegó a ver un anuncio) no hay estado y no se muestra nada. En Expo Go o web tampoco.
// Al cerrar el formulario se vuelve a leer el estado de UMP y la fila se actualiza al instante.
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Button } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { adsSupported, changePrivacyOptions } from '@/lib/ads';
import { privacyOptionsRequired } from '@/lib/ads-native';

export function AdsPrivacyRow() {
  const { t } = useI18n();
  const [required, setRequired] = useState(false);
  useEffect(() => {
    let alive = true;
    if (adsSupported()) privacyOptionsRequired().then((r) => { if (alive) setRequired(r); }, () => {});
    return () => { alive = false; };
  }, []);
  if (!adsSupported() || !required) return null;
  return (
    <>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{t('errors.ai.credits.ads.privacyOptionsHint')}</Text>
      <Button title={t('errors.ai.credits.ads.privacyOptions')} variant="ghost" icon="shield-account-outline"
        onPress={() => { void changePrivacyOptions().then((s) => setRequired(s.privacyOptionsRequired), () => {}); }} testID="ads-privacy-options" />
    </>
  );
}
