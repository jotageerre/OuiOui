// «Vocabulaire utile»: última etapa de la escucha progresiva (y de la lectura). 3–6 palabras del glosario que
// aparecen en el audio, elegidas por el servidor (get_exercise_vocab). Dos acciones distintas por palabra:
// ⭐ Guardar (favoritos) y 🧠 Añadir al repaso (FSRS). Si el audio no tiene vocabulario del glosario, no se muestra.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { addCardsToReview, addFavorite, getExerciseVocab, removeFavoriteCard, type VocabItem } from '@/lib/personal';
import { useI18n } from '@/i18n';
import { SpeakButton } from './SpeakButton';

export function UsefulVocab({ exerciseId, items: given }: { exerciseId?: number; items?: VocabItem[] }) {
  const { t } = useI18n();
  const [items, setItems] = useState<VocabItem[]>(given ?? []);

  useEffect(() => {
    if (given || !exerciseId) return;
    let alive = true;
    getExerciseVocab(exerciseId).then((v) => alive && setItems(v), () => {});
    return () => { alive = false; };
  }, [exerciseId, given]);

  if (!items.length) return null;

  const patch = (id: number, p: Partial<VocabItem>) => setItems((cur) => cur.map((x) => (x.card_id === id ? { ...x, ...p } : x)));

  async function toggleSave(v: VocabItem) {
    patch(v.card_id, { saved: !v.saved });
    try {
      if (v.saved) await removeFavoriteCard(v.card_id);
      else await addFavorite({ kind: 'word', text_fr: v.french, detail: v.meaning, card_id: v.card_id, source: 'listening' });
    } catch {
      patch(v.card_id, { saved: v.saved });
    }
  }

  async function addReview(v: VocabItem) {
    patch(v.card_id, { in_review: true });
    try {
      await addCardsToReview([v.card_id]);
    } catch {
      patch(v.card_id, { in_review: false });
    }
  }

  return (
    <View style={styles.box} accessibilityLabel={t('personal.vocab.title')}>
      <Text style={styles.title}>{t('personal.vocab.title')}</Text>
      {items.map((v) => (
        <View key={v.card_id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.fr}>{v.french}</Text>
            <Text style={styles.meaning}>{v.meaning}</Text>
            {!!v.example_fr && <Text style={styles.example} numberOfLines={2}>« {v.example_fr} »</Text>}
          </View>
          <SpeakButton text={v.french} size={20} />
          <Pressable onPress={() => toggleSave(v)} hitSlop={8} style={styles.icon} accessibilityRole="button"
            accessibilityLabel={v.saved ? t('personal.vocab.a11yUnsave', { word: v.french }) : t('personal.vocab.a11ySave', { word: v.french })}
            accessibilityState={{ selected: v.saved }}>
            <MaterialCommunityIcons name={v.saved ? 'star' : 'star-outline'} size={22} color={v.saved ? colors.gold : colors.muted} />
          </Pressable>
          <Pressable onPress={() => !v.in_review && addReview(v)} disabled={v.in_review} hitSlop={8} style={styles.icon} accessibilityRole="button"
            accessibilityLabel={v.in_review ? t('personal.vocab.inReview') : t('personal.vocab.a11yReview', { word: v.french })}>
            <MaterialCommunityIcons name={v.in_review ? 'check-circle' : 'brain'} size={22} color={v.in_review ? colors.success : colors.primary} />
          </Pressable>
        </View>
      ))}
      <Text style={styles.legend}>⭐ {t('personal.vocab.save')} · 🧠 {t('personal.vocab.addReview')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 10, marginTop: 14 },
  title: { color: colors.primaryDark, fontWeight: '900', fontSize: 16, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fr: { color: colors.text, fontWeight: '900', fontSize: 16 },
  meaning: { color: colors.muted, fontWeight: '600' },
  example: { color: colors.muted, fontStyle: 'italic', fontSize: 13, marginTop: 2 },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  legend: { color: colors.muted, fontSize: 12 },
});
