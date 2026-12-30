// «Estas palabras te están dando problemas»: tarjetas del catálogo que has fallado en ≥ 2 intentos distintos
// (últimos 60 días) y aún no estudias. Solo se añaden a FSRS si el alumno lo confirma; «Ahora no» las descarta.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { colors, radii, shadow } from '@/constants/theme';
import { acceptVocabSuggestions, dismissVocabSuggestion, getVocabSuggestions, type VocabSuggestion } from '@/lib/progress';
import { useI18n } from '@/i18n';

export function VocabSuggestionsCard({ onAdded }: { onAdded?: () => void }) {
  const { t } = useI18n();
  const [items, setItems] = useState<VocabSuggestion[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<number | null>(null);

  useFocusEffect(useCallback(() => {
    getVocabSuggestions().then((list) => {
      setItems(list);
      setSelected(new Set(list.map((x) => x.card_id)));
    }, () => setItems([]));
  }, []));

  async function add() {
    if (!selected.size) return;
    setBusy(true);
    try {
      const r = await acceptVocabSuggestions([...selected]);
      setAdded(r.added);
      setItems((cur) => cur.filter((x) => !selected.has(x.card_id)));
      onAdded?.();
    } catch {
      // Sin conexión: la lista se queda como estaba
    } finally {
      setBusy(false);
    }
  }

  async function dismiss(id: number) {
    setItems((cur) => cur.filter((x) => x.card_id !== id));
    dismissVocabSuggestion(id).catch(() => {});
  }

  if (!items.length) {
    return added ? <Text style={styles.ok}>✓ {t('loop.vocab.added', { count: added })}</Text> : null;
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('loop.vocab.title')}</Text>
      <Text style={styles.muted}>{t('loop.vocab.subtitle')}</Text>
      {items.map((w) => {
        const on = selected.has(w.card_id);
        return (
          <View key={w.card_id} style={styles.row}>
            <Pressable style={{ flex: 1, flexDirection: 'row', gap: 10, alignItems: 'center' }} accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => setSelected((cur) => { const n = new Set(cur); if (on) n.delete(w.card_id); else n.add(w.card_id); return n; })}>
              <Text style={[styles.check, on && styles.checkOn]}>{on ? '✓' : ''}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.word} numberOfLines={2}>{w.french}</Text>
                <Text style={styles.muted} numberOfLines={2}>{w.meaning} · {t('loop.vocab.fails', { count: w.fails })}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => dismiss(w.card_id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t('loop.vocab.dismiss')}: ${w.french}`}>
              <Text style={styles.dismiss}>{t('loop.vocab.dismiss')}</Text>
            </Pressable>
          </View>
        );
      })}
      <Button title={`${t('loop.vocab.add')} (${selected.size})`} onPress={add} loading={busy} disabled={!selected.size} icon="plus" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radii.large, padding: 16, gap: 10, ...shadow },
  title: { fontSize: 17, fontWeight: '900', color: colors.primaryDark },
  muted: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.border, textAlign: 'center', fontWeight: '900', color: colors.cream },
  checkOn: { backgroundColor: colors.success, borderColor: colors.success },
  word: { fontWeight: '800', color: colors.text, fontSize: 16 },
  dismiss: { color: colors.muted, fontWeight: '700' },
  ok: { color: colors.success, fontWeight: '800' },
});
