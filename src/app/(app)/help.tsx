import { FeedbackLink } from '@/components/FeedbackLink';
// Perfil → Ayuda y contacto: email de soporte (configurable en app.json → extra.supportEmail; no se inventa),
// responsable (pendiente), documentos legales y versión + build leídos de la configuración / el binario.
import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { router, Stack } from 'expo-router';
import { Linking, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdsPrivacyRow } from '@/components/AdsPrivacyRow';
import { Button, Card } from '@/components/ui';
import { colors, space, type } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { appVersionInfo } from '@/lib/app-info';
import { LEGAL_CONFIG } from '@/config/legal';

export default function HelpScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const info = appVersionInfo({
    version: Constants.expoConfig?.version ?? null,
    nativeBuild: Application.nativeBuildVersion ?? null,
    expoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
    supportEmail: (Constants.expoConfig?.extra as { supportEmail?: unknown } | undefined)?.supportEmail ?? null,
  });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
      <Stack.Screen options={{ title: t('help.title') }} />

      <Card style={styles.card}>
        <Text style={styles.h} accessibilityRole="header">{t('help.supportTitle')}</Text>
        <Text style={styles.label}>{t('help.email')}</Text>
        {info.supportEmail ? (
          <>
            <Text style={styles.body} selectable testID="support-email">{info.supportEmail}</Text>
            <Button title={t('help.write')} icon="email-outline" variant="secondary"
              onPress={() => Linking.openURL(`mailto:${info.supportEmail}`).catch(() => {})} />
            {/* Beta: comentarios por email con la versión ya puesta (sin datos de la cuenta ni del dispositivo) */}
            <Button title={t('help.feedback')} icon="message-text-outline" variant="secondary" testID="send-feedback"
              onPress={() => Linking.openURL(feedbackMailto(info.supportEmail!, t('help.feedbackSubject', { version: info.version }),
                t('help.feedbackBody', { version: info.version, build: info.build, platform: Platform.OS }))).catch(() => {})} />
            <Text style={styles.muted}>{t('help.feedbackHint')}</Text>
            <FeedbackLink screen="help" />
          </>
        ) : __DEV__ ? (
          // Solo en desarrollo: una build de tienda no se puede generar sin email (app.config.js y check:release)
          <Text style={styles.pending} testID="support-email-pending">{t('help.emailPending')}</Text>
        ) : null}
        <Text style={styles.muted}>{t('help.report')}</Text>
      </Card>

      {(LEGAL_CONFIG.controllerName || __DEV__) && (
        <Card style={styles.card}>
          <Text style={styles.h} accessibilityRole="header">{t('help.addressTitle')}</Text>
          {LEGAL_CONFIG.controllerName ? (
            <Text style={styles.body} selectable>{[LEGAL_CONFIG.controllerName, LEGAL_CONFIG.controllerAddress].filter(Boolean).join(' · ')}</Text>
          ) : (
            <Text style={styles.pending}>{t('help.addressPending')}</Text>
          )}
        </Card>
      )}

      <Card style={styles.card}>
        <Text style={styles.h} accessibilityRole="header">{t('help.legalTitle')}</Text>
        <Button title={t('help.privacy')} variant="ghost" icon="shield-account-outline"
          onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })} />
        <Button title={t('help.terms')} variant="ghost" icon="file-document-outline"
          onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })} />
        <Button title={t('help.about')} variant="ghost" icon="information-outline" onPress={() => router.push('/about')} />
        <AdsPrivacyRow />
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h} accessibilityRole="header">{t('help.versionTitle')}</Text>
        <Text style={styles.body} testID="app-version">{t('help.version', { version: info.version })}</Text>
        <Text style={styles.muted} testID="app-build">{info.expoGo ? t('help.buildExpoGo') : t('help.build', { build: info.build })}</Text>
      </Card>
    </ScrollView>
  );
}

/** mailto con asunto y cuerpo codificados (sin datos personales: solo versión, build y plataforma). */
const feedbackMailto = (to: string, subject: string, body: string) =>
  `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  card: { gap: space.sm },
  h: type.heading,
  label: { ...type.caption, color: colors.muted },
  body: type.body,
  muted: { ...type.body, color: colors.muted },
  pending: { ...type.body, color: colors.secondary, fontWeight: '800' },
});
