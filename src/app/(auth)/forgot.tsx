// «He olvidado mi contraseña»: envía un enlace de recuperación.
// La respuesta es siempre la misma, exista o no la cuenta (sin enumeración de usuarios).
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { AuthScreen } from '@/components/AuthScreen';
import { Banner } from '@/components/kit';
import { Button, Field } from '@/components/ui';
import { colors } from '@/constants/theme';
import { requestPasswordReset } from '@/lib/api';
import { authErrorMessage, isRateLimited, resetSentMessage, retryAfterSeconds, validateEmail } from '@/lib/auth-errors';
import { track } from '@/lib/analytics';
import { classifyError } from '@/lib/errors';
import { useI18n } from '@/i18n';

const COOLDOWN_SECONDS = 60;

export default function ForgotScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function onSubmit() {
    if (busy || cooldown > 0) return;
    const eErr = validateEmail(email);
    setEmailError(eErr);
    if (eErr) return;
    setBusy(true);
    setNotice(null);
    try {
      await requestPasswordReset(email.trim());
      setNotice({ tone: 'success', text: resetSentMessage() });
    } catch (e) {
      // Solo se distingue el límite de envíos y la falta de red; nunca «no existe la cuenta»
      const transient = isRateLimited(e) || /network|fetch/i.test((e as Error).message ?? '');
      setNotice(transient ? { tone: 'error', text: authErrorMessage(e, 'reset') } : { tone: 'success', text: resetSentMessage() });
      if (transient) track('auth_error', { action: 'reset', kind: isRateLimited(e) ? 'rate_limited' : classifyError(e) });
      // El botón espera lo que diga el servidor (o el minuto de siempre)
      setCooldown(retryAfterSeconds(e) ?? COOLDOWN_SECONDS);
      setBusy(false);
      return;
    }
    setBusy(false);
    setCooldown(COOLDOWN_SECONDS);
  }

  return (
    <AuthScreen subtitle={t('auth.forgotSubtitle')}>
      <Field
        label={t('auth.accountEmail')}
        value={email}
        onChangeText={(v) => { setEmail(v); if (emailError) setEmailError(null); }}
        error={emailError}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={onSubmit}
        maxLength={254}
      />
      {notice && <Banner tone={notice.tone} message={notice.text} />}
      <Button
        title={cooldown > 0 ? t('auth.resendIn', { s: String(cooldown) }) : t('auth.sendLink')}
        onPress={onSubmit}
        loading={busy}
        disabled={!email || cooldown > 0}
      />
      <Link href="/login" style={styles.link}>
        <Text style={styles.bold}>{t('auth.backToLogin')}</Text>
      </Link>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  link: { textAlign: 'center', marginTop: 20, color: colors.muted, padding: 10 },
  bold: { color: colors.primary, fontWeight: '700' },
});
