// MON CARNET: frases propias del alumno. Editar, eliminar, añadir al repaso (tarjeta personal que solo ve su dueño)
// y ver el vocabulario relevante del glosario que aparece en la frase.
// V2: «Corregir» usa el motor de Écrire (evaluate-writing en modo carnet): Original / Suggestion / Explication y tres
// decisiones del alumno: Accepter (se guarda la versión original y la aceptada, con fecha), Garder l'original y
// Ajouter l'erreur au repaso. Corregir o aceptar NO cuenta como dominio; «Practicar esta corrección» abre la mini
// sesión de «Corregir mis errores» con esos conceptos.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { Banner, EmptyState } from '@/components/kit';
import { LoadError } from '@/components/LoadError';
import { CorrectiveCta } from '@/components/progress/CorrectiveCta';
import { SpeakButton } from '@/components/SpeakButton';
import { UsefulVocab } from '@/components/UsefulVocab';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { AiError } from '@/lib/ai';
import {
  decideNotebookCorrection, deleteNotebookEntry, evaluateNotebookCorrection, getNotebook, getNotebookCorrection, notebookCorrectionToReview,
  notebookEntryVocab, notebookToReview, requestNotebookCorrection, saveNotebookEntry, type NotebookCorrection, type NotebookEntry, type VocabItem,
} from '@/lib/personal';
import { useI18n } from '@/i18n';
import { userMessage } from '@/lib/errors';
import { notebookTextError } from '@/lib/forms';

export default function CarnetScreen() {
  const { t, formatDate } = useI18n();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<NotebookEntry[] | null>(null);
  const [editing, setEditing] = useState<{ id: number | null; text_fr: string; translation: string; note: string } | null>(null);
  const [vocab, setVocab] = useState<Record<number, VocabItem[]>>({});
  const [busy, setBusy] = useState(false);
  // Corrección abierta por nota (y la que se está pidiendo)
  const [corrections, setCorrections] = useState<Record<number, NotebookCorrection>>({});
  const [correcting, setCorrecting] = useState<number | null>(null);
  const [notice, setNotice] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [loadFailed, setLoadFailed] = useState<unknown>(null);
  const load = useCallback(() => {
    getNotebook().then((x) => { setItems(x); setLoadFailed(null); }, (e) => setLoadFailed(e ?? true));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // Al volver: las correcciones hechas y aún sin decidir se recuperan (no se pierde ni se paga otra)
  useEffect(() => {
    for (const n of items ?? []) {
      if (n.pending_correction && !corrections[n.id]) {
        getNotebookCorrection(n.pending_correction).then((c) => setCorrections((cur) => ({ ...cur, [n.id]: c })), () => {});
      }
    }
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps -- solo al cargar la lista

  async function save() {
    if (!editing) return;
    const invalid = notebookTextError(editing.text_fr);
    if (invalid) return setFormError(t(invalid === 'required' ? 'forms.carnetRequired' : 'forms.carnetTooLong'));
    setFormError(null);
    setBusy(true);
    try {
      await saveNotebookEntry({ id: editing.id, text_fr: editing.text_fr, translation: editing.translation, note: editing.note });
      setEditing(null);
      setSaved(true);
      load();
    } catch (e) {
      setFormError(userMessage(e, 'saveNote'));
    } finally {
      setBusy(false);
    }
  }

  function remove(n: NotebookEntry) {
    Alert.alert(t('personal.carnet.deleteTitle'), t('personal.carnet.deleteBody'), [
      { text: t('personal.carnet.cancel'), style: 'cancel' },
      { text: t('personal.carnet.delete'), style: 'destructive', onPress: async () => { await deleteNotebookEntry(n.id).catch(() => {}); load(); } },
    ]);
  }

  async function toReview(n: NotebookEntry) {
    if (!n.translation) return Alert.alert(t('personal.carnet.title'), t('personal.favorites.needTranslation'));
    if (n.text_fr.length > 80) return Alert.alert(t('personal.carnet.title'), t('personal.favorites.tooLong'));
    try {
      await notebookToReview(n.id);
      load();
    } catch (e) {
      Alert.alert(t('personal.carnet.title'), userMessage(e, 'saveReview'));
    }
  }

  async function showVocab(n: NotebookEntry) {
    const v = await notebookEntryVocab(n.id).catch(() => []);
    setVocab((cur) => ({ ...cur, [n.id]: v }));
  }

  // Corrección con el motor de Écrire: se pide (o se reutiliza la del mismo texto) y se corrige si aún no lo está
  async function correct(n: NotebookEntry) {
    setCorrecting(n.id);
    setNotice((cur) => ({ ...cur, [n.id]: '' }));
    try {
      let c = await requestNotebookCorrection(n.id);
      if (c.status !== 'evaluated') {
        await evaluateNotebookCorrection(c.id);
        c = await getNotebookCorrection(c.id);
      }
      setCorrections((cur) => ({ ...cur, [n.id]: c }));
    } catch (e) {
      setNotice((cur) => ({ ...cur, [n.id]: e instanceof AiError ? e.friendly : t('personal.carnet.failed') }));
    } finally {
      setCorrecting(null);
    }
  }

  async function decide(n: NotebookEntry, decision: 'accepted' | 'kept') {
    const c = corrections[n.id];
    if (!c) return;
    try {
      const d = await decideNotebookCorrection(c.id, decision);
      setCorrections((cur) => ({ ...cur, [n.id]: d }));
      load();
    } catch (e) {
      Alert.alert(t('personal.carnet.title'), userMessage(e, 'saveNote'));
    }
  }

  async function errorsToReview(n: NotebookEntry) {
    const c = corrections[n.id];
    if (!c) return;
    try {
      const r = await notebookCorrectionToReview(c.id);
      setNotice((cur) => ({ ...cur, [n.id]: r.already ? t('personal.carnet.errorsAlready') : t('personal.carnet.errorsAdded', { count: r.added }) }));
      setCorrections((cur) => ({ ...cur, [n.id]: { ...c, errors_added: Math.max(1, r.added) } }));
    } catch (e) {
      Alert.alert(t('personal.carnet.title'), userMessage(e, 'saveReview'));
    }
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>{t('personal.carnet.subtitleV2')}</Text>
      {saved && !editing && <Banner tone="success" message={t('forms.carnetSaved')} />}
      {editing ? (
        <View style={styles.card}>
          <TextInput value={editing.text_fr} onChangeText={(v) => setEditing({ ...editing, text_fr: v })} placeholder={t('personal.carnet.textFr')}
            style={styles.input} multiline maxLength={500} accessibilityLabel={t('personal.carnet.textFr')} placeholderTextColor={colors.muted} />
          <TextInput value={editing.translation} onChangeText={(v) => setEditing({ ...editing, translation: v })} placeholder={t('personal.carnet.translation')}
            style={styles.input} maxLength={300} accessibilityLabel={t('personal.carnet.translation')} placeholderTextColor={colors.muted} />
          <TextInput value={editing.note} onChangeText={(v) => setEditing({ ...editing, note: v })} placeholder={t('personal.carnet.note')}
            style={styles.input} maxLength={500} accessibilityLabel={t('personal.carnet.note')} placeholderTextColor={colors.muted} />
          {formError && <Banner tone="error" message={formError} />}
          <AiCreditsIndicator />
          <Button title={t('personal.carnet.save')} icon="content-save-outline" onPress={save} loading={busy} testID="carnet-save" />
          <Button title={t('personal.carnet.cancel')} variant="ghost" onPress={() => { setEditing(null); setFormError(null); }} />
        </View>
      ) : (
        <Button title={t('personal.carnet.add')} icon="plus" onPress={() => { setSaved(false); setEditing({ id: null, text_fr: '', translation: '', note: '' }); }} />
      )}

      {loadFailed && !items ? <LoadError error={loadFailed} onRetry={load} />
        : !items ? <ActivityIndicator color={colors.primary} />
        : items.length === 0 ? <EmptyState title={t('personal.carnet.title')} message={t('personal.carnet.empty')} />
        : items.map((n) => {
          const c = corrections[n.id];
          return (
            <View key={n.id} style={styles.card}>
              <View style={styles.row}>
                <Text style={[styles.fr, { flex: 1 }]}>{n.text_fr}</Text>
                <SpeakButton text={n.text_fr} size={20} />
              </View>
              {!!n.translation && <Text style={styles.muted}>{n.translation}</Text>}
              {!!n.note && <Text style={styles.note}>📝 {n.note}</Text>}
              <View style={styles.actions}>
                <Pressable onPress={() => { setSaved(false); setEditing({ id: n.id, text_fr: n.text_fr, translation: n.translation ?? '', note: n.note ?? '' }); }} accessibilityRole="button">
                  <Text style={styles.link}>{t('personal.carnet.edit')}</Text>
                </Pressable>
                <Pressable onPress={() => remove(n)} accessibilityRole="button"><Text style={[styles.link, { color: colors.error }]}>{t('personal.carnet.delete')}</Text></Pressable>
                {n.in_review ? <Text style={styles.ok}>✓ {t('personal.carnet.inReview')}</Text>
                  : <Pressable onPress={() => toReview(n)} accessibilityRole="button"><Text style={styles.link}>🧠 {t('personal.carnet.addReview')}</Text></Pressable>}
                <Pressable onPress={() => showVocab(n)} accessibilityRole="button"><Text style={styles.link}>{t('personal.carnet.vocab')}</Text></Pressable>
                <Pressable onPress={() => correct(n)} accessibilityRole="button" disabled={correcting !== null}>
                  <Text style={styles.link}>✍️ {correcting === n.id ? t('personal.carnet.correcting') : t('personal.carnet.correct')}</Text>
                </Pressable>
              </View>
              {correcting === n.id && <ActivityIndicator color={colors.primary} />}
              {!!notice[n.id] && <Text style={styles.notice}>{notice[n.id]}</Text>}

              {/* Original / Suggestion / Explication */}
              {c && c.status === 'evaluated' && (
                <View style={styles.correction}>
                  {c.unchanged ? <Text style={styles.ok}>✓ {t('personal.carnet.unchanged')}</Text> : (
                    <>
                      <Text style={styles.kicker}>{t('personal.carnet.original')}</Text>
                      <Text style={styles.wrong}>{c.original}</Text>
                      <Text style={styles.kicker}>{t('personal.carnet.suggestion')}</Text>
                      <Text style={styles.right}>{c.suggestion}</Text>
                      {(c.errors.length > 0 || !!c.feedback) && <Text style={styles.kicker}>{t('personal.carnet.explanation')}</Text>}
                      {c.errors.map((e, i) => (
                        <Text key={i} style={styles.muted}>• {e.original} → {e.correction} · {e.explanation_es}</Text>
                      ))}
                      {!!c.feedback && <Text style={styles.muted}>{c.feedback}</Text>}
                    </>
                  )}
                  {!c.decision && !c.unchanged && (
                    <View style={styles.actions}>
                      <Button title={t('personal.carnet.accept')} icon="check" onPress={() => decide(n, 'accepted')} />
                      <Button title={t('personal.carnet.keep')} variant="secondary" onPress={() => decide(n, 'kept')} />
                    </View>
                  )}
                  {c.decision && (
                    <Text style={styles.small}>
                      {c.decision === 'accepted' ? t('personal.carnet.accepted', { date: formatDate(c.decided_at ?? new Date()) })
                        : t('personal.carnet.kept', { date: formatDate(c.decided_at ?? new Date()) })}
                    </Text>
                  )}
                  {c.errors.some((e) => e.concept) && c.errors_added === 0 && (
                    <Button title={t('personal.carnet.addErrors')} variant="ghost" icon="playlist-plus" onPress={() => errorsToReview(n)} />
                  )}
                  <Text style={styles.small}>{t('personal.carnet.noMastery')}</Text>
                  {/* «Practicar esta corrección»: mini sesión con los conceptos de estos errores */}
                  {c.errors.some((e) => e.concept) && <CorrectiveCta source="carnet" refId={c.id} />}
                </View>
              )}

              {/* Historial: versión original y la decidida, con fecha */}
              {(n.history?.length ?? 0) > 0 && (
                <View style={{ gap: 2 }}>
                  <Text style={styles.kicker}>{t('personal.carnet.history')}</Text>
                  {n.history!.map((h) => (
                    <Text key={h.id} style={styles.small}>
                      {h.decision === 'accepted' ? t('personal.carnet.accepted', { date: formatDate(h.decided_at) })
                        : t('personal.carnet.kept', { date: formatDate(h.decided_at) })}
                      {h.decision === 'accepted' ? ` · ${t('personal.carnet.was', { text: h.original })}` : ''}
                    </Text>
                  ))}
                </View>
              )}
              {vocab[n.id] && (vocab[n.id].length ? <UsefulVocab items={vocab[n.id]} /> : <Text style={styles.muted}>{t('personal.carnet.noVocab')}</Text>)}
            </View>
          );
        })}
      <Pressable onPress={() => router.push('/favorites')} accessibilityRole="link">
        <Text style={[styles.link, { textAlign: 'center' }]}>⭐ {t('personal.menu.favorites')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  muted: { color: colors.muted, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fr: { color: colors.text, fontWeight: '900', fontSize: 16, lineHeight: 22 },
  note: { color: colors.text },
  notice: { color: colors.primaryDark, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '800' },
  ok: { color: colors.success, fontWeight: '800' },
  correction: { gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  kicker: { color: colors.muted, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  wrong: { color: colors.error, fontWeight: '700', textDecorationLine: 'line-through' },
  right: { color: colors.success, fontWeight: '900' },
  input: { borderWidth: 2, borderColor: colors.border, borderRadius: 12, padding: 10, color: colors.text, backgroundColor: colors.bg, fontSize: 16 },
});
