// Comprobación de edad neutral antes de ofrecer anuncios opcionales. Sin pistas sobre la «respuesta correcta», sin valor por defecto y sin
// poder reintentar desde aquí si se responde menor de edad. El año no se guarda: solo si se pueden ver anuncios o no.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, radii, space } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { submitBirthYear } from '@/lib/ads-age';

export default function AdsAgeScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [year, setYear] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'adult' | 'not_adult' | null>(null);

  async function send() {
    setError(null);
    setBusy(true);
    const r = await submitBirthYear(year);
    setBusy(false);
    setYear('');                                   // el año no se conserva en la pantalla
    if (!r.ok) return setError(t(r.reason === 'invalid' ? 'errors.ai.credits.ads.age.invalid' : 'errors.ai.credits.ads.age.error'));
    setDone(r.band);
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.title} accessibilityRole="header">{t('errors.ai.credits.ads.age.title')}</Text>
      {done === null ? (
        <Card style={{ gap: space.md }}>
          <Text style={styles.body}>{t('errors.ai.credits.ads.age.body')}</Text>
          <View style={{ gap: space.xs }}>
            <Text style={styles.label}>{t('errors.ai.credits.ads.age.label')}</Text>
            <TextInput value={year} onChangeText={(v) => setYear(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4}
              placeholder={t('errors.ai.credits.ads.age.placeholder')} placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel={t('errors.ai.credits.ads.age.label')} testID="ads-age-input" />
          </View>
          {error && <Banner tone="warn" message={error} />}
          <Button title={t('errors.ai.credits.ads.age.continue')} onPress={send} loading={busy} disabled={busy || year.length !== 4} testID="ads-age-send" />
          <Button title={t('errors.ai.credits.ads.age.later')} onPress={() => router.back()} variant="ghost" />
        </Card>
      ) : (
        <Card style={{ gap: space.md }}>
          <Text style={styles.body} testID="ads-age-result">{t(done === 'adult' ? 'errors.ai.credits.ads.age.adultDone' : 'errors.ai.credits.ads.age.notAdultDone')}</Text>
          <Button title={t('common.continue')} onPress={() => router.back()} />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  title: { fontSize: 20, fontWeight: '900', color: colors.text },
  body: { color: colors.text, lineHeight: 22 },
  label: { color: colors.muted, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radii.medium, padding: space.md, fontSize: 18, color: colors.text, backgroundColor: colors.bg },
});
