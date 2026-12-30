// ⭐ Guardar en favoritos desde cualquier sitio (frase, ejemplo, corrección…). Guardar NO añade al repaso.
// Si ya estaba guardado (el servidor deduplica mayúsculas, espacios y puntuación), se indica sin duplicar.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import { addFavorite, type FavoriteKind } from '@/lib/personal';
import { useI18n } from '@/i18n';

interface Props {
  kind: FavoriteKind;
  text: string;
  /** traducción (frase / ejemplo) o forma errónea (corrección) */
  detail?: string | null;
  source: string;
  refId?: string | null;
  topicId?: number | null;
  /** solo la estrella (burbujas de conversación) */
  compact?: boolean;
  label?: string;
}

export function SaveFavorite({ kind, text, detail, source, refId, topicId, compact, label }: Props) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'saved' | 'duplicate'>('idle');
  if (!text.trim()) return null;
  async function save() {
    if (state !== 'idle') return;
    setState('saved');
    try {
      const r = await addFavorite({ kind, text_fr: text, detail: detail ?? null, source, ref_id: refId ?? null, topic_id: topicId ?? null });
      if (r.duplicate) setState('duplicate');
    } catch {
      setState('idle');
    }
  }
  const done = state !== 'idle';
  const caption = state === 'duplicate' ? t('personal.favorites.alreadySaved') : done ? t('personal.vocab.saved') : (label ?? t('personal.vocab.save'));
  return (
    <Pressable onPress={save} hitSlop={8} accessibilityRole="button" accessibilityState={{ selected: done }}
      accessibilityLabel={done ? caption : t('personal.vocab.a11ySave', { word: text.length > 60 ? `${text.slice(0, 57)}…` : text })}
      style={styles.btn}>
      <Text style={[styles.star, !done && styles.off]}>{done ? '★' : '☆'}</Text>
      {!compact && <Text style={[styles.text, done && styles.textOn]}>{caption}</Text>}
    </Pressable>
  );
}

/** Divide un texto en frases (para guardar una sola frase de una versión mejorada o una transcripción). */
export function splitSentences(text: string): string[] {
  return (text.match(/[^.!?…]+[.!?…]*/g) ?? []).map((x) => x.trim()).filter((x) => x.split(/\s+/).length >= 2);
}

/** Texto con una ⭐ por frase. */
export function SaveSentences({ text, source, refId }: { text: string; source: string; refId?: string | null }) {
  const sentences = splitSentences(text);
  if (sentences.length === 0) return null;
  return (
    <View style={{ gap: 6 }}>
      {sentences.map((s, i) => (
        <View key={`${i}-${s}`} style={styles.sentence}>
          <Text style={styles.sentenceText}>{s}</Text>
          <SaveFavorite kind="phrase" text={s} source={source} refId={refId} compact />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sentence: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  sentenceText: { flex: 1, color: colors.text, lineHeight: 24, fontSize: 16 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 32 },
  star: { color: colors.gold, fontSize: 18, fontWeight: '900' },
  text: { color: colors.primary, fontWeight: '800' },
  off: { color: colors.muted },
  textOn: { color: colors.muted },
});
