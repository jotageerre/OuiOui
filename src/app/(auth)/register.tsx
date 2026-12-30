// Registro: crea el usuario en Supabase Auth (el trigger crea su perfil con el nombre validado)
import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, type TextInput } from 'react-native';
import { AuthScreen } from '@/components/AuthScreen';
import { Banner } from '@/components/kit';
import { Button, Field, PasswordField } from '@/components/ui';
import { colors } from '@/constants/theme';
import { signUpUser } from '@/lib/api';
import { authErrorMessage, validateEmail, validateNewPassword, validateUsername } from '@/lib/auth-errors';
import { useI18n } from '@/i18n';

type Errors = Partial<Record<'username' | 'email' | 'password', string | null>>;

export default function RegisterScreen() {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  async function onSubmit() {
    if (busy) return; // sin doble envío
    const next: Errors = {
      username: validateUsername(username),
      email: validateEmail(email),
      password: validateNewPassword(password),
    };
    setErrors(next);
    if (next.username || next.email || next.password) return;
    setBusy(true);
    setError(null);
    try {
      const session = await signUpUser(email.trim(), password, username.trim().replace(/\s+/g, ' '));
      // Sin sesión = el proyecto exige confirmar el email antes de entrar
      if (!session) {
        Alert.alert(t('auth.checkMailTitle'), t('auth.checkMailBody'));
        router.replace('/login');
      }
    } catch (e) {
      setError(authErrorMessage(e, 'signup'));
    } finally {
      setBusy(false);
    }
  }

  const clear = (k: keyof Errors) => {
    if (errors[k]) setErrors((x) => ({ ...x, [k]: null }));
  };

  return (
    <AuthScreen subtitle={t('auth.registerSubtitle')}>
      <Field
        label={t('auth.username')}
        hint={t('auth.usernameHint')}
        value={username}
        onChangeText={(v) => { setUsername(v); clear('username'); }}
        error={errors.username}
        autoComplete="username"
        textContentType="nickname"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
        maxLength={24}
      />
      <Field
        ref={emailRef}
        label={t('auth.email')}
        value={email}
        onChangeText={(v) => { setEmail(v); clear('email'); }}
        error={errors.email}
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
        label={t('auth.newPassword')}
        value={password}
        onChangeText={(v) => { setPassword(v); clear('password'); }}
        error={errors.password}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        maxLength={72}
      />
      {error && <Banner tone="error" message={error} />}
      <Text style={styles.legal}>
        {t('auth.dataNotice')}
        <Link href={{ pathname: '/legal', params: { doc: 'privacy' } }} style={styles.bold} testID="register-privacy">{t('help.privacy')}</Link>
        {' · '}
        <Link href={{ pathname: '/legal', params: { doc: 'terms' } }} style={styles.bold} testID="register-terms">{t('help.terms')}</Link>
      </Text>
      <Button title={t('auth.createAccount')} onPress={onSubmit} loading={busy} disabled={!username || !email || !password} />
      <Link href="/login" style={styles.link}>
        {t('auth.haveAccount')}<Text style={styles.bold}>{t('auth.goLogin')}</Text>
      </Link>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  link: { textAlign: 'center', marginTop: 20, color: colors.muted, padding: 8 },
  bold: { color: colors.primary, fontWeight: '700' },
  legal: { color: colors.muted, fontSize: 12, marginTop: 8 },
});
