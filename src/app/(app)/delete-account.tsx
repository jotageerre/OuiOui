// Eliminar la cuenta: explicación, contraseña y una palabra de confirmación (ELIMINAR / DELETE).
// El borrado lo hace el servidor (Edge Function delete-account), que vuelve a comprobar la contraseña.
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAware';
import { Banner } from '@/components/kit';
import { Button, Card, Field, PasswordField } from '@/components/ui';
import { colors, space, type } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { AiError, invokeAi } from '@/lib/ai';
import * as cache from '@/lib/cache';
import { clearUserLocalData } from '@/lib/local-data';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';

// El servidor espera siempre esta palabra; la que escribe el usuario depende del idioma
const SERVER_CONFIRM = 'ELIMINAR';

export default function DeleteAccountScreen() {
  const { t } = useI18n();
  const userId = useAuth().session?.user.id ?? null;
  const word = t('deleteAccount.word');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = password.length >= 6 && confirm.trim().toUpperCase() === word;

  function ask() {
    if (!ready || busy) return;
    Alert.alert(t('deleteAccount.confirmTitle'), t('deleteAccount.confirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: remove },
    ]);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await invokeAi<{ deleted: boolean }>('delete-account', { password, confirm: SERVER_CONFIRM });
      await cache.clearAll();
      if (userId) await clearUserLocalData(userId);
      await supabase.auth.signOut().catch(() => {}); // la sesión local se cierra; el layout vuelve al login
      Alert.alert(t('deleteAccount.doneTitle'), t('deleteAccount.doneBody'));
    } catch (e) {
      const code = e instanceof AiError ? e.code : null;
      setError(code === 'forbidden' ? t('deleteAccount.wrongPassword')
        : code === 'rate_limited' ? t('deleteAccount.tooMany')
        : e instanceof AiError ? e.friendly : t('deleteAccount.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: t('deleteAccount.title') }} />
      <Card style={{ gap: space.sm }}>
        <Text style={styles.h}>{t('deleteAccount.whatTitle')}</Text>
        {(['user', 'progress', 'content', 'ai'] as const).map((k) => <Text key={k} style={styles.body}>• {t(`deleteAccount.what.${k}`)}</Text>)}
      </Card>
      <Banner tone="warn" message={t('deleteAccount.warning')} />

      <PasswordField label={t('deleteAccount.password')} value={password} onChangeText={setPassword} autoComplete="current-password" maxLength={72} />
      <Field
        label={t('deleteAccount.typeWord', { word })}
        value={confirm}
        onChangeText={setConfirm}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
      />
      {error && <Banner tone="error" message={error} />}
      <View>
        <Button title={t('deleteAccount.button')} variant="danger" icon="delete-outline" onPress={ask} loading={busy} disabled={!ready} />
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  h: type.heading,
  body: type.body,
});
