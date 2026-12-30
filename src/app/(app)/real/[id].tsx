// Un contenido de Français réel: texto (con audio), vocabulario clave y preguntas con el motor de sesiones.
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, SectionTitle } from '@/components/kit';
import { SpeakButton } from '@/components/SpeakButton';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { getRealItem, type RealItem } from '@/lib/experiences';
import { useI18n } from '@/i18n';
import { loadErrorMessage } from '@/lib/errors';

export default function RealItemScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<RealItem | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setItem(await getRealItem(Number(id)));
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!item) return failed ? <View style={styles.content}><Banner tone="error" message={loadErrorMessage(failed)} /><Button title={t('common.retry')} onPress={load} icon="refresh" /></View>
    : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: item.title_fr }} />
      <Text style={styles.meta}>{item.level} · {t(`explore.real.kinds.${item.kind}`)}</Text>
      <View style={styles.card}>
        <Text style={styles.body}>{item.body_fr}</Text>
        {item.tts && item.body_fr && (
          <View style={styles.row}>
            <SpeakButton text={item.body_fr} size={22} />
            <Text style={styles.meta}>{t('explore.real.listen')}</Text>
          </View>
        )}
      </View>
      {item.vocabulary && item.vocabulary.length > 0 && (
        <>
          <SectionTitle title={t('explore.real.vocabulary')} />
          <View style={styles.card}>
            {item.vocabulary.map((v) => (
              <View key={v.fr} style={styles.vocab}>
                <Text style={styles.fr}>{v.fr}</Text>
                <Text style={styles.meaning}>{v.meaning}</Text>
                <SpeakButton text={v.fr} size={18} />
              </View>
            ))}
          </View>
        </>
      )}
      {item.questions > 0 && (
        <Button title={`${t('explore.real.answer')} (${t('explore.real.questions', { count: item.questions })})`} icon="play"
          onPress={() => router.push({ pathname: '/session', params: { content: String(item.id), title: item.title_fr } })} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border },
  body: { color: colors.text, fontSize: 17, lineHeight: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  vocab: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  fr: { fontWeight: '800', color: colors.text, flex: 1 },
  meaning: { color: colors.muted, flex: 1 },
});
