// Destino del enlace de recuperación: ouiouiapp://reset-password (o exp://…/--/reset-password en Expo Go).
// Ruta pública: valida el enlace, abre la sesión de recuperación y pide la contraseña nueva (dos veces).
// El enlace llega por +native-intent (memoria) aunque Supabase lo haya devuelto sin la ruta; mientras se
// procesa se muestra «Comprobando el enlace…» y nunca se redirige a otra pantalla sin que lo pida el usuario.
import * as Linking from 'expo-linking';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, type TextInput, View } from 'react-native';
import { AuthScreen } from '@/components/AuthScreen';
import { Banner } from '@/components/kit';
import { Button, PasswordField } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { authErrorMessage } from '@/lib/auth-errors';
import { describeLink, parseRecoveryLink, recoveryErrorKind, validatePasswordPair } from '@/lib/recovery';
import { setRecoveryUrl, useRecoveryUrl } from '@/lib/recovery-inbox';
import { abandonRecovery, completeRecovery, openRecoverySession } from '@/lib/recovery-session';
import { useI18n } from '@/i18n';

type State = 'checking' | 'ready' | 'expired' | 'invalid' | 'network';

export default function ResetPasswordScreen() {
  const { t } = useI18n();
  // Enlace capturado al llegar (+native-intent); si no lo hay, el que conoce Linking
  const captured = useRecoveryUrl();
  const linkingUrl = Linking.useLinkingURL();
  const url = captured ?? linkingUrl;
  const link = useMemo(() => parseRecoveryLink(url), [url]);
  const [opened, setOpened] = useState<{ url: string; state: 'ready' | 'expired' | 'invalid' | 'network' } | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password: string | null; confirm: string | null }>({ password: null, confirm: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handled = useRef<string | null>(null); // cada enlace se procesa una sola vez
  const confirmRef = useRef<TextInput>(null);
  const { session } = useAuth();
  const [next, setNext] = useState<'/login' | '/forgot' | null>(null);

  // Se navega cuando la sesión de recuperación ya se ha cerrado (las rutas de login dependen de ello)
  useEffect(() => {
    if (!next || session) return;
    setRecoveryUrl(null); // el enlace ya no sirve: fuera de la memoria
    if (next === '/login') router.replace({ pathname: '/login', params: { changed: '1' } });
    else router.replace('/forgot');
  }, [next, session]);

  // Abre la sesión de recuperación una sola vez por enlace (el resultado llega de forma asíncrona)
  useEffect(() => {
    if (!url || handled.current === url) return;
    if (link.kind !== 'tokens' && link.kind !== 'code' && link.kind !== 'token_hash') return;
    handled.current = url;
    openRecoverySession(link)
      .then(() => setOpened({ url, state: 'ready' }))
      .catch((e) => setOpened({ url, state: recoveryErrorKind(e) }));
  }, [url, link]);

  // Sin enlace (p. ej. se abrió la ruta a mano): no se queda cargando para siempre
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  // Estado de la pantalla, derivado: enlace con error → directo; si no, el resultado de abrir la sesión
  const state: State = link.kind === 'expired' || link.kind === 'invalid' ? link.kind
    : opened && opened.url === url ? opened.state
    : link.kind === 'none' && timedOut ? 'invalid'
    : 'checking';

  async function onSubmit() {
    if (busy) return;
    const v = validatePasswordPair(password, confirm);
    setErrors(v);
    if (v.password || v.confirm) return;
    setBusy(true);
    setError(null);
    try {
      await completeRecovery(password);
      // Recuperación terminada: se entra de nuevo con la contraseña nueva
      setNext('/login');
    } catch (e) {
      setError(authErrorMessage(e, 'update'));
    } finally {
      setBusy(false);
    }
  }

  async function requestNew() {
    const closed = await abandonRecovery();
    // Si había una sesión normal (no de recuperación) se mantiene y se vuelve a la app
    if (!closed && session) router.replace('/');
    else setNext('/forgot');
  }

  // Diagnóstico en desarrollo (sin tokens): qué enlace se procesa y en qué estado está la pantalla
  useEffect(() => {
    if (__DEV__) console.log('[recovery] pantalla', { state, ...describeLink(url), hasSession: !!session });
  }, [state, url, session]);

  const failed = state === 'expired' || state === 'invalid' || state === 'network';

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <AuthScreen subtitle={t('auth.resetTitle')}>
        {state === 'checking' && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.note}>{t('auth.checkingLink')}</Text>
          </View>
        )}
        {failed && (
          <>
            <Banner
              tone="error"
              message={state === 'expired' ? t('auth.linkExpired') : state === 'network' ? t('auth.linkNetwork') : t('auth.linkInvalidShort')}
            />
            <Button title={t('auth.requestNewLink')} onPress={requestNew} icon="email-outline" />
          </>
        )}
        {state === 'ready' && (
          <>
            <PasswordField
              label={t('auth.newPasswordReset')}
              value={password}
              onChangeText={(v) => { setPassword(v); if (errors.password) setErrors((x) => ({ ...x, password: null })); }}
              error={errors.password}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => confirmRef.current?.focus()}
              maxLength={72}
            />
            <PasswordField
              ref={confirmRef}
              label={t('auth.confirmPassword')}
              value={confirm}
              onChangeText={(v) => { setConfirm(v); if (errors.confirm) setErrors((x) => ({ ...x, confirm: null })); }}
              error={errors.confirm}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={onSubmit}
              maxLength={72}
            />
            {error && <Banner tone="error" message={error} />}
            <Button title={t('auth.savePassword')} onPress={onSubmit} loading={busy} disabled={!password || !confirm} />
            <Text style={styles.note}>{t('auth.notRequested')}</Text>
          </>
        )}
      </AuthScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 12 },
  note: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 16 },
});
