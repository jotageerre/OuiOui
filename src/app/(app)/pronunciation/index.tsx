// Prononciation: frases por categoría (u/ou, é/è, nasales, R, liaison, frases frecuentes).
// Cada frase abre Parler en modo «repetir»: escuchar, grabarse, ver qué palabras entendió el
// reconocimiento de voz y volver a intentarlo. No hay análisis fonético ni porcentajes por sonido.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, SectionTitle } from '@/components/kit';
import { SpeakButton } from '@/components/SpeakButton';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { getPronunciationLab, type PronunciationItem } from '@/lib/experiences';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

type Lab = Awaited<ReturnType<typeof getPronunciationLab>>;

export default function PronunciationScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [lab, setLab] = useState<Lab | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setLab(await getPronunciationLab());
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.muted}>{t('explore.pronunciation.intro')}</Text>
      <Banner tone="info" message={t('explore.pronunciation.honesty')} />
      {!!failed && <><Banner tone="error" message={loadErrorMessage(failed)} /><Button title={t('common.retry')} onPress={load} icon="refresh" /></>}
      {!lab && !failed && <ActivityIndicator color={colors.primary} />}
      {lab?.map((c) => (
        <View key={c.category} style={{ gap: 8 }}>
          <SectionTitle title={t(`explore.pronunciation.categories.${c.category}`)} />
          {c.items.map((it) => <Item key={it.id} it={it} />)}
        </View>
      ))}
    </ScrollView>
  );
}

function Item({ it }: { it: PronunciationItem }) {
  const { t } = useI18n();
  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <Text style={styles.phrase}>{it.target_text}</Text>
        <SpeakButton text={it.target_text} size={22} />
      </View>
      <Text style={styles.meta}>{it.best !== null ? t('explore.pronunciation.best', { n: String(it.best) }) : t('explore.pronunciation.notTried')}</Text>
      <Pressable onPress={() => router.push({ pathname: '/speaking/[id]', params: { id: String(it.id) } })}
        style={({ pressed }) => [styles.practice, pressed && { opacity: 0.8 }]} accessibilityRole="button"
        accessibilityLabel={`${t('explore.pronunciation.practice')}: ${it.target_text}`}>
        <MaterialCommunityIcons name="microphone" size={18} color={colors.cream} />
        <Text style={styles.practiceText}>{t('explore.pronunciation.practice')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  item: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 6, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  phrase: { flex: 1, fontSize: 17, fontWeight: '800', color: colors.text },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  practice: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.primary,
    borderRadius: 999, paddingHorizontal: 14, minHeight: 40 },
  practiceText: { color: colors.cream, fontWeight: '800' },
});
