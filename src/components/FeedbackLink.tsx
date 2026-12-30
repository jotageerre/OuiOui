// Botón discreto «Reportar un problema» que abre /feedback con el contexto de la pantalla (sin datos personales).
import { type Href, router } from 'expo-router';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';

export function FeedbackLink({ screen, item, level, category }: { screen: string; item?: string; level?: string; category?: string }) {
  const { t } = useI18n();
  return (
    <Button title={t('preBeta.feedback.link')} icon="bug-outline" variant="ghost" testID="feedback-link"
      onPress={() => router.push({ pathname: '/feedback', params: { screen, ...(item ? { item } : {}), ...(level ? { level } : {}), ...(category ? { category } : {}) } } as unknown as Href)} />
  );
}
