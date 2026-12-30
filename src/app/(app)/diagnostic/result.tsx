// Resultado del test de nivel. Todo viene de public._diagnostic_result (reglas documentadas, sin IA):
//   nivel global = el más alto con ≥ 65 % en ese nivel y ≥ 55 % en los anteriores
//   por competencia = el más alto con ≥ 67 % (y ≥ 50 % en los anteriores); «Datos insuficientes» con < 4 ítems
// Solo «Usar X como mi nivel» (con confirmación) cambia algo: profiles.current_level. El progreso no se toca.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, ScoreBar } from '@/components/kit';
import { Button } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useGame } from '@/context/GameContext';
import { loadErrorMessage, userMessage } from '@/lib/errors';
import { applyDiagnosticLevel, getDiagnosticResult, type DiagnosticResult } from '@/lib/progress';
import { useI18n } from '@/i18n';

export default function DiagnosticResultScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { session } = useLocalSearchParams<{ session?: string }>();
  const { refresh } = useGame();
  const [res, setRes] = useState<DiagnosticResult | null>(null);
  // El error real (no un booleano): así se sabe si es falta de conexión, el servidor o un tiempo de espera
  const [failed, setFailed] = useState<unknown>(null);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<string | null>(null);

  const load = useCallback(() => getDiagnosticResult(session).then((r) => { setRes(r); setFailed(null); }, (e) => setFailed(e ?? true)), [session]);
  useEffect(() => { void load(); }, [load]);

  if (failed) {
    return (
      <View style={styles.content}>
        <Banner tone="error" message={loadErrorMessage(failed)} />
        <Button title={t('common.retry')} onPress={load} icon="refresh" />
      </View>
    );
  }
  if (!res) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  const rec = res.recommendation;
  const levelText = res.level
    ? res.level.code === 'pre-A2'
      ? t('loop.diagnostic.qualifier.pre')
      : [res.level.code, t(`loop.diagnostic.qualifier.${res.level.qualifier}`)].filter(Boolean).join(' · ')
    : null;
  const current = applied ?? res.current_level;

  function confirmApply() {
    if (!rec) return;
    Alert.alert(t('loop.diagnostic.confirmTitle', { level: rec.start_level }), t('loop.diagnostic.confirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('loop.diagnostic.apply', { level: rec.start_level }),
        onPress: async () => {
          setApplying(true);
          try {
            const r = await applyDiagnosticLevel(res!.session_id);
            setApplied(r.current_level);
            refresh().catch(() => {});
          } catch (e) {
            Alert.alert(t('loop.diagnostic.title'), userMessage(e, 'saveResult'));
          } finally {
            setApplying(false);
          }
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      <Stack.Screen options={{ title: t('loop.diagnostic.resultTitle') }} />

      {!res.sufficient || !res.level ? (
        <Banner tone="info" message={t('loop.diagnostic.insufficient')} />
      ) : (
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>{t('loop.diagnostic.estimated')}</Text>
          <Text style={styles.heroLevel}>{levelText}</Text>
          <Text style={styles.muted}>{t('loop.diagnostic.answered', { n: String(res.answered), total: String(res.total) })}</Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.section}>{t('loop.diagnostic.byLevel')}</Text>
        {res.by_level.map((l) => (
          l.accuracy === null ? (
            <Text key={l.level} style={styles.muted}>{l.level}: {t('loop.diagnostic.skillInsufficient')}</Text>
          ) : (
            <ScoreBar key={l.level} label={l.level} value={Math.round(l.accuracy * 100)} />
          )
        ))}
      </View>

      <View style={styles.card}>
        {res.skills.map((s) => (
          s.sufficient ? (
            <ScoreBar key={s.skill}
              label={`${t(`loop.diagnostic.skills.${s.skill}`)} · ${s.level ?? '—'}`}
              value={Math.round(s.accuracy * 100)} />
          ) : (
            <Text key={s.skill} style={styles.muted}>{t(`loop.diagnostic.skills.${s.skill}`)}: {t('loop.diagnostic.skillInsufficient')}</Text>
          )
        ))}
        <Text style={styles.small}>{t('loop.diagnostic.notMeasured')}</Text>
      </View>

      {rec && (
        <View style={styles.card}>
          <Text style={styles.recommend}>{t('loop.diagnostic.recommendStart', { level: rec.start_level })}</Text>
          {rec.review.length > 0 && (
            <>
              <Text style={styles.muted}>{t('loop.diagnostic.recommendReview')}</Text>
              {rec.review.map((c) => (
                <Pressable key={c.concept} disabled={c.topic_id === null} accessibilityRole="link"
                  onPress={() => c.topic_id !== null && router.push(`/grammar/${c.topic_id}`)} style={styles.reviewRow}>
                  <Text style={styles.reviewText} numberOfLines={2}>📌 {c.topic_title ?? c.label}</Text>
                  {c.topic_id !== null && <Text style={styles.link}>{t('loop.feedback.seeRule')}</Text>}
                </Pressable>
              ))}
            </>
          )}
          {current === rec.start_level ? (
            <Text style={styles.ok}>{applied ? t('loop.diagnostic.applied', { level: rec.start_level }) : t('loop.diagnostic.alreadyLevel', { level: rec.start_level })}</Text>
          ) : (
            <>
              <Button title={t('loop.diagnostic.apply', { level: rec.start_level })} onPress={confirmApply} loading={applying} icon="check" />
              <Button title={t('loop.diagnostic.keep')} variant="secondary" onPress={() => router.back()} />
            </>
          )}
        </View>
      )}

      <Text style={styles.small}>{t('loop.diagnostic.howCalculated')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  hero: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  heroLabel: { color: colors.muted, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  heroLevel: { fontSize: 36, fontWeight: '900', color: colors.primary, textAlign: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 10 },
  section: { color: colors.muted, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  muted: { color: colors.muted, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  recommend: { color: colors.text, fontWeight: '900', fontSize: 18 },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewText: { flex: 1, color: colors.text, fontWeight: '700' },
  link: { color: colors.primary, fontWeight: '800' },
  ok: { color: colors.success, fontWeight: '800' },
});
