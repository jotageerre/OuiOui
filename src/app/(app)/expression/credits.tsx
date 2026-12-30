// Créditos de las imágenes de «Décris l'image»: autor, licencia y enlace a la fuente de cada una (atribución exigida por CC BY / CC BY-SA).
import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Card } from '@/components/ui';
import { colors } from '@/constants/theme';
import { IMAGE_INFO } from '@/content/expression-images-info';
import { ALL_ACTIVITIES } from '@/content/expression';
import { useI18n } from '@/i18n';

const plain = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

export default function ImageCredits() {
  const { t } = useI18n();
  const items = ALL_ACTIVITIES.filter((a) => a.kind === 'image' && a.image && a.image.asset in IMAGE_INFO);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>{t('preBeta.expr.creditsIntro')}</Text>
      {items.map((a) => {
        const info = IMAGE_INFO[a.image!.asset];
        return (
          <Pressable key={a.id} accessibilityRole="link" onPress={() => { Linking.openURL(info.sourceUrl).catch(() => {}); }}>
            <Card style={{ gap: 2 }}>
              <Text style={styles.name}>{a.title_fr}</Text>
              <Text style={styles.muted}>{t('preBeta.expr.creditsItem', { author: plain(info.author), license: info.license })}</Text>
              <Text style={styles.muted}>{info.provenance}</Text>
            </Card>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  muted: { color: colors.muted, lineHeight: 20 },
  name: { fontWeight: '900', color: colors.text },
});
