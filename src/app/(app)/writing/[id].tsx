// ÉCRIRE: consigna + editor con contador de palabras. El texto se guarda
// siempre (submit_writing) y después, si la IA está activa, se corrige con Grok.
// DELF (V2): la Production écrite usa el reloj del SERVIDOR (start_delf_production). El borrador se guarda en el
// servidor cada pocos segundos (y en el móvil como copia); en el examen blanco, al acabarse el tiempo la edición se
// bloquea y el servidor entrega lo escrito a tiempo (submit_delf_writing). Nunca se pierde el texto.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView, useKeyboardAware } from '@/components/KeyboardAware';
import { Banner, Chip } from '@/components/kit';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { Button } from '@/components/ui';
import { colors, levelColors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { AiError } from '@/lib/ai';
import { countWords } from '@/lib/srs';
import { targetBand } from '@/lib/words';
import { track } from '@/lib/analytics';
import { wordBand } from '@/lib/analytics-core';
import { evaluateWriting, getWritingPrompt, getWritingSubmission, submitWriting } from '@/lib/study';
import { DelfClockChip, useDelfSeconds } from '@/components/delf/DelfClock';
import { type DelfProduction, type DelfWritingState, saveDelfDraft, startDelfProduction, submitDelfWriting } from '@/lib/delf-api';
import { clockOffset } from '@/lib/delf-clock';
import type { WritingPrompt } from '@/lib/study-types';
import { userMessage } from '@/lib/errors';
import { type MessageKey, useI18n } from '@/i18n';

const draftKey = (promptId: number) => `ouioui:draft:writing:${promptId}`;
// Copia local del borrador de un examen (por si no hay conexión al guardar en el servidor)
const delfDraftKey = (attemptId: string) => `ouioui:draft:delf:${attemptId}`;

export default function WriteScreen() {
  const { t } = useI18n();
  // delf / mock: Production écrite de un examen (el texto se enlaza al intento; en el examen blanco no se ve la corrección)
  const params = useLocalSearchParams<{ id: string; nodeId?: string; previousId?: string; delf?: string; mock?: string }>();
  const delfAttempt = params.delf ?? null;
  const mock = params.mock === '1';
  const promptId = Number(params.id);
  const nodeId = params.nodeId ? Number(params.nodeId) : null;
  const { addXp, showAchievements } = useGame();
  const [prompt, setPrompt] = useState<WritingPrompt | null>(null);
  const [text, setText] = useState('');
  const [previous, setPrevious] = useState<string | null>(null);
  const [showPrevious, setShowPrevious] = useState(false);
  const [busy, setBusy] = useState<null | 'saving' | 'correcting'>(null);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  // DELF: estado de la producción en el servidor, desfase del reloj y guardado del borrador
  const [production, setProduction] = useState<DelfProduction<DelfWritingState> | null>(null);
  const [offset, setOffset] = useState(0);
  const [draftState, setDraftState] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const locked = !!production?.locked;
  const secondsLeft = useDelfSeconds(mock ? production?.state.deadline : null, offset);
  const autoSubmitted = useRef(false);

  const applyProduction = useCallback((p: DelfProduction<DelfWritingState>) => {
    setProduction(p);
    setOffset(clockOffset(p.server_now));
    // Bloqueado: el texto que cuenta es el del servidor (lo entregado)
    if (p.locked) setText(p.draft ?? '');
  }, []);

  useEffect(() => {
    if (!delfAttempt) return;
    startDelfProduction<DelfWritingState>(delfAttempt, 'writing')
      .then(async (p) => {
        applyProduction(p);
        if (!p.locked) {
          // Borrador del servidor; si está vacío y hay copia local (sin conexión la última vez), se recupera
          const local = await AsyncStorage.getItem(delfDraftKey(delfAttempt)).catch(() => null);
          setText(p.draft || local || '');
        }
        loaded.current = true;
      })
      .catch((e) => setError(userMessage(e, 'loadPrompt')));
  }, [delfAttempt, applyProduction]);

  useEffect(() => {
    getWritingPrompt(promptId)
      .then(setPrompt)
      .catch((e) => setError(userMessage(e, 'loadPrompt')));
    // Borrador guardado en el dispositivo (el del DELF vive en el servidor)
    if (!delfAttempt) {
      AsyncStorage.getItem(draftKey(promptId))
        .then((d) => {
          if (d) setText((t) => t || d);
        })
        .catch(() => {})
        .finally(() => {
          loaded.current = true;
        });
    }
    if (params.previousId) {
      getWritingSubmission(params.previousId).then((s) => setPrevious(s.text)).catch(() => {});
    }
  }, [promptId, params.previousId, delfAttempt]);

  // Autoguardado del borrador (DELF: en el servidor cada 2,5 s sin teclear, con copia local)
  useEffect(() => {
    if (!loaded.current || locked) return;
    if (!delfAttempt) {
      const t = setTimeout(() => {
        AsyncStorage.setItem(draftKey(promptId), text).catch(() => {});
      }, 600);
      return () => clearTimeout(t);
    }
    AsyncStorage.setItem(delfDraftKey(delfAttempt), text).catch(() => {});
    const t = setTimeout(() => {
      setDraftState('saving');
      saveDelfDraft(delfAttempt, text)
        .then((r) => {
          setDraftState(r.saved ? 'saved' : 'idle');
          if (!r.saved || r.production.locked) applyProduction(r.production);
        })
        .catch(() => setDraftState('offline'));
    }, 2500);
    return () => clearTimeout(t);
  }, [text, promptId, delfAttempt, locked, applyProduction]);

  // Examen blanco: al llegar a 0 se bloquea y se entrega (el servidor acepta lo enviado dentro del margen de red;
  // después entrega el último borrador guardado a tiempo)
  useEffect(() => {
    if (!delfAttempt || !mock || secondsLeft !== 0 || locked || autoSubmitted.current) return;
    autoSubmitted.current = true;
    (async () => {
      setBusy('saving');
      try {
        const r = await submitDelfWriting(delfAttempt, text);
        AsyncStorage.removeItem(delfDraftKey(delfAttempt)).catch(() => {});
        if (r.submission_id) evaluateWriting(r.submission_id).catch(() => {});
      } catch {
        // ya entregado por el servidor (cierre automático): se recarga el estado
      }
      try {
        applyProduction(await startDelfProduction<DelfWritingState>(delfAttempt, 'writing'));
      } catch {
        // sin conexión: el servidor entregará el borrador al volver
      }
      setBusy(null);
      Alert.alert(t('usage.delf.parts.writing'), t('usage.delf.v2.timeUpWriting'));
    })();
  }, [secondsLeft, mock, delfAttempt, locked, text, applyProduction, t]);

  const words = countWords(text);
  const tooShort = prompt ? words < prompt.min_words : true;
  // recommended = orientativo (avisa, no bloquea) · required = obligatorio (no se envía fuera del rango)
  const required = prompt?.word_target_mode === 'required';
  const band = prompt ? targetBand(words, { min: prompt.min_words, max: prompt.max_words }) : 'none';
  const outOfRange = band !== 'in' && band !== 'none';

  async function submit() {
    if (!prompt || busy) return;
    if (words < 3) return Alert.alert(t('writing.writeMoreTitle'), t('writing.writeMoreBody'));
    if (required && outOfRange) {
      return Alert.alert(t('writing.shortTitle'), t('loop.writing.requiredBlocked', { min: String(prompt.min_words), max: String(prompt.max_words) }));
    }
    if (tooShort) {
      const ok = await new Promise<boolean>((resolve) =>
        Alert.alert(t('writing.shortTitle'), t('writing.shortBody', { words: t('common.words', { count: words }), min: String(prompt.min_words) }), [
          { text: t('writing.keepWriting'), style: 'cancel', onPress: () => resolve(false) },
          { text: t('writing.send'), onPress: () => resolve(true) },
        ]));
      if (!ok) return;
    }
    setBusy('saving');
    setError(null);
    if (delfAttempt) return submitDelf();
    try {
      const res = await submitWriting({ promptId, text, nodeId, previousId: params.previousId ?? null });
      if (prompt) track('writing_submitted', { delf: false, band: wordBand(words, prompt.min_words, prompt.max_words) });
      addXp(res.xp + (res.node?.xp_awarded ?? 0));
      AsyncStorage.removeItem(draftKey(promptId)).catch(() => {});
      setBusy('correcting');
      let aiError: string | undefined;
      try {
        showAchievements((await evaluateWriting(res.submission_id)).new_achievements);
      } catch (e) {
        aiError = e instanceof AiError ? e.code : 'server_error';
      }
      router.replace({
        pathname: '/writing/result/[id]',
        params: { id: res.submission_id, ...(aiError ? { ai: aiError } : {}), ...(res.node ? { nodeDone: '1' } : {}) },
      });
    } catch (e) {
      setError((e as Error).message === 'WORDS_REQUIRED'
        ? t('loop.writing.requiredBlocked', { min: String(prompt.min_words), max: String(prompt.max_words) })
        : userMessage(e, 'saveText'));
    } finally {
      setBusy(null);
    }
  }

  // DELF: entrega con el reloj del servidor; la corrección es la de Écrire. Examen blanco → vuelta al examen.
  async function submitDelf() {
    if (!delfAttempt || !prompt) return;
    try {
      const r = await submitDelfWriting(delfAttempt, text);
      track('writing_submitted', { delf: true, band: wordBand(words, prompt.min_words, prompt.max_words) });
      AsyncStorage.removeItem(delfDraftKey(delfAttempt)).catch(() => {});
      if (!r.submission_id) {
        router.back();
        return;
      }
      setBusy('correcting');
      let aiError: string | undefined;
      try {
        await evaluateWriting(r.submission_id);
      } catch (e) {
        aiError = e instanceof AiError ? e.code : 'server_error';
      }
      if (mock) {
        if (r.timed_out) Alert.alert(t('usage.delf.parts.writing'), t('usage.delf.v2.timeUpWriting'));
        router.back();
        return;
      }
      router.replace({ pathname: '/writing/result/[id]', params: { id: r.submission_id, ...(aiError ? { ai: aiError } : {}) } });
    } catch (e) {
      const code = (e as Error).message;
      setError(code === 'WORDS_REQUIRED'
        ? t('loop.writing.requiredBlocked', { min: String(prompt.min_words), max: String(prompt.max_words) })
        : code === 'DELF_PART_DONE' ? t('usage.delf.v2.lockedWriting')
        : userMessage(e, 'saveText'));
    } finally {
      setBusy(null);
    }
  }

  if (!prompt || (delfAttempt && !production && !error)) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: t('nav.screens.writing') }} />
        {error ? <Banner tone="error" message={error} /> : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: prompt.title }} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <View style={styles.taskCard}>
          <View style={styles.row}>
            <Text style={[styles.level, { backgroundColor: levelColors[prompt.level] }]}>{prompt.level}</Text>
            <Text style={styles.type}>{t(`writing.textTypes.${TEXT_TYPE_KEYS.includes(prompt.text_type) ? prompt.text_type : 'other'}` as MessageKey)}</Text>
          </View>
          <Text style={styles.task}>{prompt.task_fr}</Text>
          <Text style={styles.taskEs}>{prompt.task_es}</Text>
          {prompt.context_es && <Text style={styles.context}>{prompt.context_es}</Text>}
          <Text style={[styles.context, required && styles.required]}>
            {required
              ? t('loop.writing.targetRequired', { min: String(prompt.min_words), max: String(prompt.max_words) })
              : t('writing.targetBefore', { min: String(prompt.min_words), max: String(prompt.max_words) })}
          </Text>
        </View>

        {prompt.objectives.length > 0 && (
          <View style={styles.box}>
            <Text style={styles.boxTitle}>{t('writing.objective')}</Text>
            {prompt.objectives.map((o) => <Text key={o} style={styles.bullet}>• {o}</Text>)}
          </View>
        )}

        {prompt.hint_words.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={styles.boxTitle}>{t('writing.usefulWords')}</Text>
            <View style={styles.chips}>
              {prompt.hint_words.map((w) => (
                <Chip key={w} label={w} onPress={() => !locked && setText((cur) => (cur.trim() ? `${cur.trimEnd()} ${w}` : w))} />
              ))}
            </View>
          </View>
        )}

        {previous && (
          <Pressable onPress={() => setShowPrevious((v) => !v)} style={styles.previous} accessibilityRole="button">
            <Text style={styles.boxTitle}>{showPrevious ? '▾' : '▸'} {t('writing.previousVersion')}</Text>
            {showPrevious && <Text style={styles.previousText}>{previous}</Text>}
          </Pressable>
        )}

        {delfAttempt && production && (
          <View style={styles.delfBar}>
            {mock && secondsLeft !== null && !locked && <DelfClockChip seconds={secondsLeft} label={t('usage.delf.parts.writing')} />}
            <Text style={styles.delfNote}>
              {locked ? (production.state.empty ? t('usage.delf.v2.submittedEmpty')
                : production.state.timed_out ? t('usage.delf.v2.timeUpWriting') : t('usage.delf.v2.lockedWriting'))
                : mock ? t('usage.delf.v2.clockNote') : t('usage.delf.v2.trainingClock')}
            </Text>
            {!locked && draftState !== 'idle' && (
              <Text style={[styles.delfNote, draftState === 'offline' && { color: colors.caution }]}>
                {draftState === 'saving' ? t('usage.delf.v2.draftSaving') : draftState === 'saved' ? t('usage.delf.v2.draftSaved') : t('usage.delf.v2.draftOffline')}
              </Text>
            )}
          </View>
        )}

        <Editor value={text} onChange={setText} editable={!busy && !locked} />

        <WordCounter words={words} min={prompt.min_words} max={prompt.max_words} band={band} required={required} />

        {error && <Banner tone="error" message={error} />}
        {!locked && <AiCreditsIndicator />}
        {locked ? (
          <Button title={t('usage.delf.v2.backToExam')} onPress={() => router.back()} variant="primary" icon="arrow-left" />
        ) : (
          <Button
            title={busy === 'saving' ? t('writing.saving') : busy === 'correcting' ? t('writing.correcting') : t('writing.submit')}
            onPress={submit}
            loading={!!busy}
            disabled={words < 3}
            variant="primary"
            icon="creation"
          />
        )}
        <Text style={styles.note}>{t('writing.disclaimer')}</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const TEXT_TYPE_KEYS = ['message', 'email', 'story', 'opinion', 'description', 'letter', 'essay', 'report'];
function Editor({ value, onChange, editable }: { value: string; onChange: (v: string) => void; editable: boolean }) {
  const { t } = useI18n();
  const { scrollToFocused } = useKeyboardAware();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      onFocus={scrollToFocused}
      editable={editable}
      multiline
      placeholder={t('writing.placeholder')}
      placeholderTextColor={colors.muted}
      autoCapitalize="sentences"
      autoCorrect={false}
      spellCheck={false}
      textAlignVertical="top"
      maxLength={4000}
      style={styles.editor}
      accessibilityLabel={t('writing.editorA11y')}
    />
  );
}

// Contador de palabras (regla DELF, la misma que el servidor). Orientativo: por debajo es neutro («todavía no»),
// dentro ✓, un poco por encima neutro y bastante por encima en ámbar. Obligatorio: fuera del rango en rojo.
function WordCounter({ words, min, max, band, required }: {
  words: number; min: number; max: number; band: ReturnType<typeof targetBand>; required: boolean;
}) {
  const { t } = useI18n();
  const color = band === 'in' ? colors.success
    : required ? colors.error
    : band === 'well_above' ? colors.caution
    : colors.muted;
  const state = band === 'in' ? t('loop.writing.inRange')
    : band === 'below' ? t('loop.writing.notYet')
    : band === 'slightly_above' ? t('loop.writing.slightlyAbove')
    : band === 'well_above' ? t('loop.writing.wellAbove')
    : '';
  return (
    <View style={styles.counterBox} accessibilityLiveRegion="polite">
      <View style={styles.counterRow}>
        <MaterialCommunityIcons name="counter" size={18} color={color} />
        <Text style={[styles.counter, { color }]}>
          {t('writing.counter', { words: t('common.words', { count: words }), min: String(min), max: String(max) })}
        </Text>
      </View>
      <View style={styles.counterTrack}>
        {/* Zona objetivo marcada sobre la barra (escala hasta un 30 % por encima del máximo) */}
        <View style={[styles.counterZone, { left: `${(100 * min) / (max * 1.3)}%`, width: `${(100 * (max - min)) / (max * 1.3)}%` }]} />
        <View style={[styles.counterFill, { width: `${Math.min(100, (100 * words) / (max * 1.3))}%`, backgroundColor: color }]} />
      </View>
      {!!state && <Text style={[styles.counterState, { color }]}>{state}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  taskCard: { backgroundColor: colors.primaryDark, borderRadius: 22, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { color: colors.cream, fontWeight: '900', fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  type: { color: colors.gold, fontWeight: '900', textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.6 },
  task: { color: colors.cream, fontWeight: '800', fontSize: 18, lineHeight: 26 },
  taskEs: { color: colors.cream, opacity: 0.8, lineHeight: 20 },
  context: { color: colors.cream, opacity: 0.9, fontStyle: 'italic' },
  box: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 4, borderWidth: 1, borderColor: colors.border },
  boxTitle: { fontWeight: '900', color: colors.text },
  bullet: { color: colors.text, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  previous: { backgroundColor: colors.card, borderRadius: radius, padding: 12, gap: 6, borderWidth: 1, borderColor: colors.border },
  previousText: { color: colors.muted, lineHeight: 21 },
  editor: {
    minHeight: 220,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 14,
    fontSize: 17,
    lineHeight: 25,
    color: colors.text,
  },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  counter: { fontWeight: '800' },
  counterBox: { gap: 6 },
  counterTrack: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  counterZone: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.successBg },
  counterFill: { height: '100%', borderRadius: 4, opacity: 0.85 },
  counterState: { fontWeight: '700', fontSize: 13 },
  required: { opacity: 1, fontStyle: 'normal', fontWeight: '900' },
  note: { color: colors.muted, textAlign: 'center', fontSize: 12 },
  delfBar: { gap: 6 },
  delfNote: { color: colors.muted, fontSize: 13, lineHeight: 18 },
});
