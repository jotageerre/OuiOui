// Un intento del DELF: las cuatro pruebas (cada una abre el motor de siempre) y, al terminar, el resultado del
// servidor: notas sobre 25, total, estimación de preparación, points forts, à travailler, «Ajouter à mon plan»,
// las respuestas con su corrección y «Corregir mis errores». En el examen blanco nada de esto se ve antes del final.
// V2: tiempo restante de cada prueba empezada (reloj del servidor) y corrección de los textos que el servidor entregó
// solo al acabarse el tiempo.
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CorrectiveCta } from '@/components/progress/CorrectiveCta';
import { useDelfSeconds } from '@/components/delf/DelfClock';
import { clockOffset, formatClock } from '@/lib/delf-clock';
import { evaluateWriting } from '@/lib/study';
import { Banner } from '@/components/kit';
import { Button, ProgressBar } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import {
  addDelfToPlan, DELF_PARTS, finishDelfAttempt, getDelfAttempt, getDelfReview, refreshDelfResult,
  type DelfAttempt, type DelfPart, type DelfReviewItem,
} from '@/lib/delf-api';
import { useI18n } from '@/i18n';
import { track } from '@/lib/analytics';
import { NextStepCard } from '@/components/progress/NextStepCard';
import { loadErrorMessage } from '@/lib/errors';

export default function DelfAttemptScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [a, setA] = useState<DelfAttempt | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [planMsg, setPlanMsg] = useState<string | null>(null);
  const [review, setReview] = useState<Partial<Record<'listening' | 'reading', DelfReviewItem[]>>>({});

  const load = useCallback(async () => {
    try {
      setA(await getDelfAttempt(id));
      setFailed(null);
    } catch (e) {
      setFailed(e ?? true);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const offset = useMemo(() => clockOffset(a?.server_now), [a?.server_now]);

  // Texto entregado por el servidor al acabarse el tiempo (o al terminar): se lanza su corrección real una vez
  const evaluating = useRef<string | null>(null);
  const w = a?.parts.writing;
  useEffect(() => {
    if (!w?.done || w.evaluated || w.empty || !w.submission_id || evaluating.current === w.submission_id) return;
    evaluating.current = w.submission_id;
    evaluateWriting(w.submission_id)
      .then(() => (a?.status === 'finished' ? refreshDelfResult(a.id).then(setA) : load()))
      .catch(() => {});
  }, [w?.done, w?.evaluated, w?.empty, w?.submission_id, a?.status, a?.id, load]);

  if (!a) {
    return failed ? (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    ) : <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  }

  const mock = a.mode === 'mock';
  const finished = a.status === 'finished';
  const doneCount = DELF_PARTS.filter((p) => a.parts[p].done).length;

  function openPart(p: DelfPart) {
    if (!a) return;
    const delf = { delf: a.id, ...(mock ? { mock: '1' } : {}) };
    if (p === 'listening' || p === 'reading') return router.push({ pathname: '/session', params: { delf: a.id, part: p } });
    if (p === 'writing' && a.exam.writing_prompt_id) return router.push({ pathname: '/writing/[id]', params: { id: String(a.exam.writing_prompt_id), ...delf } });
    if (p === 'speaking' && a.exam.speaking_prompt_id) return router.push({ pathname: '/speaking/[id]', params: { id: String(a.exam.speaking_prompt_id), ...delf } });
  }

  function finish() {
    const missing = doneCount < DELF_PARTS.length;
    const run = async () => {
      setBusy(true);
      try {
        const done = await finishDelfAttempt(a!.id);
        setA(done);
        track('delf_completed', { level: done.exam.level, mode: done.mode, sufficient: !!done.result?.sufficient });
      } finally { setBusy(false); }
    };
    if (!missing) return run();
    Alert.alert(t('usage.delf.finishConfirmTitle'), t('usage.delf.finishConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('usage.delf.finish'), style: 'destructive', onPress: run },
    ]);
  }

  async function toPlan() {
    setBusy(true);
    try {
      const r = await addDelfToPlan(a!.id);
      setPlanMsg(r.added > 0 ? t('usage.delf.addedToPlan', { count: r.added }) : t('usage.delf.alreadyInPlan'));
    } finally {
      setBusy(false);
    }
  }

  async function loadReview(p: 'listening' | 'reading') {
    try {
      const items = await getDelfReview(a!.id, p);
      setReview((cur) => ({ ...cur, [p]: items }));
    } catch {
      // bloqueado hasta terminar (el servidor decide)
    }
  }

  const res = a.result;
  const showResult = !!res && (finished || !mock);

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: `${a.exam.title} · ${mock ? t('usage.delf.mock') : t('usage.delf.training')}` }} />
      <Banner tone="info" message={t('usage.delf.disclaimer')} />

      {/* Pruebas */}
      {!finished && (
        <View style={styles.card}>
          <ProgressBar value={doneCount / DELF_PARTS.length} color={colors.primary} height={8} />
          {DELF_PARTS.map((p) => {
            const st = a.parts[p];
            const evaluating = (p === 'writing' || p === 'speaking') && st.done && !(st as { evaluated: boolean }).evaluated;
            const canRetry = !mock && st.done;
            // Empezada y sin terminar: se continúa (en el examen blanco con el reloj que ya corre)
            const started = st.started && !st.done;
            const deadline = mock && started
              ? (p === 'speaking' ? a.parts.speaking.deadline : (st as { deadline: string | null }).deadline) : null;
            return (
              <View key={p} style={styles.part}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.partTitle}>{t(`usage.delf.parts.${p}`)}</Text>
                  <Text style={styles.meta}>
                    {t('usage.delf.minutes', { n: String(a.exam.minutes[p]) })}
                    {p === 'listening' || p === 'reading' ? ` · ${t('usage.delf.items', { count: a.exam.items[p] })}` : ''}
                    {' · '}{st.done ? (evaluating ? t('usage.delf.partEvaluating') : t('usage.delf.partDone')) : t('usage.delf.partPending')}
                  </Text>
                  {deadline && <PartClock deadline={deadline} offset={offset} />}
                  {p === 'writing' && a.parts.writing.timed_out && <Text style={styles.tag}>{t('usage.delf.v2.timedOutTag')}</Text>}
                </View>
                {(!st.done || canRetry) && (
                  <Button title={st.done ? t('usage.delf.newAttempt') : started ? t('usage.delf.v2.continue') : t('usage.delf.start')}
                    variant={st.done ? 'secondary' : 'primary'} icon="play" onPress={() => openPart(p)} />
                )}
              </View>
            );
          })}
          <Button title={t('usage.delf.finish')} icon="flag-checkered" onPress={finish} loading={busy} variant={doneCount === 4 ? 'primary' : 'secondary'} />
        </View>
      )}

      {/* Resultado (en el examen blanco, solo al terminar) */}
      {showResult && res && (
        <View style={styles.card}>
          <Text style={styles.resultTitle}>{finished ? t('usage.delf.resultTitle') : t('usage.delf.trainingResult')}</Text>
          {DELF_PARTS.map((p) => (
            <View key={p} style={styles.scoreRow}>
              <Text style={styles.scoreLabel}>{t(`usage.delf.parts.${p}`)}</Text>
              <Text style={styles.score}>
                {res.scores[p] !== null ? `${res.scores[p]} / 25`
                  : a.parts[p].done ? t('usage.delf.pending') : t('usage.delf.notDone')}
                {p === 'writing' && res.writing_timed_out ? ` · ${t('usage.delf.v2.timedOutTag')}` : ''}
                {p === 'speaking' && res.speaking_missed ? ` · ${t('usage.delf.v2.speakingMissed')}` : ''}
              </Text>
            </View>
          ))}
          <View style={[styles.scoreRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>{t('usage.delf.total')}</Text>
            <Text style={styles.total}>{res.total !== null ? `${res.total} / 100` : '—'}</Text>
          </View>
          {res.estimation ? (
            <Text style={styles.estimation}>{t('usage.delf.resultTitle')}: {t(`usage.delf.estimation.${res.estimation}`)}</Text>
          ) : (
            <Text style={styles.meta}>{t('usage.delf.insufficient')}</Text>
          )}
          <Text style={styles.small}>{t('usage.delf.officialNote')}</Text>
          {finished && (a.parts.writing.done || a.parts.speaking.done) && (
            <Button title={t('usage.delf.refresh')} variant="ghost" icon="refresh" loading={busy}
              onPress={async () => { setBusy(true); try { setA(await refreshDelfResult(a.id)); } finally { setBusy(false); } }} />
          )}

          <Text style={styles.kicker}>{t('usage.delf.strengths')}</Text>
          {res.strengths.length === 0 ? <Text style={styles.meta}>{t('usage.delf.noStrengths')}</Text>
            : res.strengths.map((s) => <Text key={s} style={styles.item}>✓ {t(`usage.delf.skills.${s as 'listening'}`)}</Text>)}
          <Text style={styles.kicker}>{t('usage.delf.toWork')}</Text>
          {res.to_work.map((c) => <Text key={c.concept} style={styles.item}>• {c.label}</Text>)}
          {finished && res.to_work.some((c) => c.practicable) && (
            <Button title={t('usage.delf.addToPlan')} icon="calendar-plus" onPress={toPlan} loading={busy} />
          )}
          {planMsg && <Text style={styles.ok}>{planMsg}</Text>}
        </View>
      )}
      {finished && <NextStepCard />}

      {/* Corrección: comprensión (respuestas), producción (texto y grabación) y «Corregir mis errores» */}
      {(finished || !mock) && (['listening', 'reading'] as const).filter((p) => a.parts[p].done).map((p) => (
        <View key={p} style={styles.card}>
          <Text style={styles.kicker}>{t(`usage.delf.parts.${p}`)}</Text>
          {!review[p] ? (
            <Button title={t('usage.delf.review')} variant="secondary" icon="eye-outline" onPress={() => loadReview(p)} />
          ) : review[p]!.map((r, i) => (
            <View key={r.exercise_id} style={styles.reviewItem}>
              <Text style={styles.item}>{i + 1}. {r.prompt}</Text>
              <Text style={[styles.meta, { color: r.correct ? colors.success : colors.error }]}>
                {t('usage.delf.yourAnswer')}: {r.answered ? r.given : t('usage.delf.noAnswer')}
              </Text>
              {!r.correct && <Text style={styles.meta}>{t('usage.delf.correctAnswer')}: {r.correct_answer}</Text>}
              <Text style={styles.small}>{r.explanation}</Text>
            </View>
          ))}
        </View>
      ))}
      {finished && res?.writing && (
        <View style={styles.card}>
          <Text style={styles.kicker}>{t('usage.delf.parts.writing')}</Text>
          <Button title={t('usage.delf.seeWriting')} variant="secondary" icon="file-document-outline"
            onPress={() => router.push({ pathname: '/writing/result/[id]', params: { id: res.writing!.submission_id } })} />
          <CorrectiveCta source="writing" refId={res.writing.submission_id} />
        </View>
      )}
      {finished && res?.speaking && (
        <View style={styles.card}>
          <Text style={styles.kicker}>{t('usage.delf.parts.speaking')}</Text>
          <Text style={styles.meta}>{t('usage.delf.transcript')}: « {res.speaking.transcript} »</Text>
          {!!res.speaking.feedback && <Text style={styles.item}>{res.speaking.feedback}</Text>}
          {res.speaking.errors.map((e, i) => (
            <Text key={i} style={styles.small}>✗ {e.original} → ✓ {e.correction} · {e.explanation_es}</Text>
          ))}
          <CorrectiveCta source="speaking" refId={res.speaking.attempt_id} />
        </View>
      )}
    </ScrollView>
  );
}

function PartClock({ deadline, offset }: { deadline: string; offset: number }) {
  const { t } = useI18n();
  const left = useDelfSeconds(deadline, offset);
  if (left === null) return null;
  return <Text style={[styles.clock, left < 60 && { color: colors.error }]}>⏱ {t('usage.delf.v2.remaining', { time: formatClock(left) })}</Text>;
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 10 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  partTitle: { color: colors.text, fontWeight: '900' },
  meta: { color: colors.muted, lineHeight: 19 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  kicker: { color: colors.muted, fontWeight: '900', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  resultTitle: { color: colors.primaryDark, fontWeight: '900', fontSize: 20 },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  scoreLabel: { color: colors.text, flex: 1 },
  score: { color: colors.text, fontWeight: '900' },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  totalLabel: { color: colors.text, fontWeight: '900', fontSize: 16 },
  total: { color: colors.primary, fontWeight: '900', fontSize: 18 },
  estimation: { color: colors.primaryDark, fontWeight: '900' },
  item: { color: colors.text, fontWeight: '700' },
  ok: { color: colors.success, fontWeight: '800' },
  reviewItem: { gap: 2, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  clock: { color: colors.primaryDark, fontWeight: '900', fontVariant: ['tabular-nums'] },
  tag: { color: colors.caution, fontWeight: '800', fontSize: 12 },
});
