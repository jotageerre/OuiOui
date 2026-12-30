// No se pudo cargar una lista: mensaje según el tipo de fallo (sin conexión, servidor, tiempo…) y Reintentar.
// Para no confundir «ha fallado» con «no tienes nada todavía» (estado vacío).
import { View } from 'react-native';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';
import { Banner } from './kit';
import { Button } from './ui';

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: 10 }} testID="load-error">
      <Banner tone="error" message={loadErrorMessage(error)} />
      <Button title={t('common.retry')} icon="refresh" variant="secondary" onPress={onRetry} testID="load-retry" />
    </View>
  );
}
