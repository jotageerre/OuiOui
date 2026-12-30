// Inicio de sesión con email y contraseña (Supabase Auth)
import { Link, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, type TextInput } from 'react-native';
import { AuthScreen } from '@/components/AuthScreen';
import { Banner } from '@/components/kit';
import { Button, Field, PasswordField } from '@/components/ui';
import { colors } from '@/constants/theme';
import { loginUser } from '@/lib/api';
import { authErrorMessage, isRateLimited, retryAfterSeconds, validateEmail } from '@/lib/auth-errors';
import { track } from '@/lib/analytics';
import { classifyError } from '@/lib/errors';
import { useI18n } from '@/i18n';

export default function LoginScreen() {
  const { t } = useI18n();
  // Vuelta desde «Crear nueva contraseña»: se confirma el cambio
  const { changed } = useLocalSearchParams<{ changed?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const passwordRef = useRef<TextInput>(null);

  // Si va bien, AuthContext recibe la sesión y el layout cambia a la app solo
  async function onSubmit() {
    if (busy || wait > 0) return; // sin doble envío ni insistir durante la espera
    const eErr = validateEmail(email);
    setEmailError(eErr);
    if (eErr || !password) return;
    setBusy(true);
    setError(null);
    try {
      await loginUser(email.trim(), password);
    } catch (e) {
      setError(authErrorMessage(e, 'login'));
      track('auth_error', { action: 'login', kind: isRateLimited(e) ? 'rate_limited' : classifyError(e) });
      if (isRateLimited(e)) setWait(retryAfterSeconds(e) ?? 30);
    } finally {
      setBusy(false);
    }
  }

  // Cuenta atrás tras un límite de intentos
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  return (
    <AuthScreen subtitle={t('auth.loginSubtitle')}>
      {changed === '1' && <Banner tone="success" message={t('auth.passwordChangedLogin')} />}
      <Field
        label={t('auth.email')}
        value={email}
        onChangeText={(v) => { setEmail(v); if (emailError) setEmailError(null); }}
        error={emailError}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        maxLength={254}
      />
      <PasswordField
        ref={passwordRef}
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        maxLength={72}
      />
      {error && <Banner tone="error" message={error} />}
      <Button title={wait > 0 ? t('auth.waitSeconds', { s: String(wait) }) : t('auth.login')} onPress={onSubmit} loading={busy} disabled={!email || !password || wait > 0} />
      <Link href="/forgot" style={styles.link}>
        <Text style={styles.bold}>{t('auth.forgot')}</Text>
      </Link>
      <Link href="/register" style={styles.link}>
        {t('auth.noAccount')}<Text style={styles.bold}>{t('auth.register')}</Text>
      </Link>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  link: { textAlign: 'center', marginTop: 12, color: colors.muted, padding: 10 },
  bold: { color: colors.primary, fontWeight: '700' },
});
