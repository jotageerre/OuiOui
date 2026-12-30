// Reportar un problema o una sugerencia durante el test cerrado. Adjunta solo metadatos técnicos no sensibles.
import Constants from 'expo-constants';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Chip } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { appVersionInfo } from '@/lib/app-info';
import { buildReportText, canSendFeedback, FEEDBACK_CATEGORIES, MAX_FEEDBACK_COMMENT, sanitizeMeta, type FeedbackCategory } from '@/lib/feedback-core';
import { submitFeedback } from '@/lib/feedback';

export default function FeedbackScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ screen?: string; item?: string; level?: string; category?: string }>();
  const info = appVersionInfo({ version: Constants.expoConfig?.version ?? null, nativeBuild: Constants.nativeBuildVersion ?? null, expoGo: false, supportEmail: Constants.expoConfig?.extra?.supportEmail });
  const meta = sanitizeMeta({
    screen: params.screen, itemId: params.item, level: params.level, appVersion: info.version === '—' ? null : info.version,
    platform: Platform.OS, osVersion: String(Platform.Version ?? '').slice(0, 24),
  });
  const initial = (FEEDBACK_CATEGORIES as readonly string[]).includes(params.category ?? '') ? (params.category as FeedbackCategory) : null;
  const [category, setCategory] = useState<FeedbackCategory | null>(initial);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'idle' | 'sent' | 'rate_limited' | 'unavailable'>('idle');

  async function send() {
    if (!category) return;
    setBusy(true);
    const r = await submitFeedback(category, comment, meta);
    setBusy(false);
    setState(r.ok ? 'sent' : r.reason);
  }
  const label = (c: FeedbackCategory) => t(`preBeta.feedback.cat.${c}` as 'preBeta.feedback.cat.technical');
  const mail = () => {
    if (!category || !info.supportEmail) return;
    const body = buildReportText(category, label(category), comment, meta);
    Linking.openURL(`mailto:${info.supportEmail}?subject=${encodeURIComponent(`OuiOui beta · ${label(category)}`)}&body=${encodeURIComponent(body)}`).catch(() => {});
  };

  if (state === 'sent') {
    return (
      <View style={styles.screen}>
        <Card style={{ gap: 8 }}>
          <Text style={styles.h} testID="feedback-sent">{t('preBeta.feedback.sent')}</Text>
          <Text style={styles.muted}>{t('preBeta.feedback.sentHint')}</Text>
        </Card>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>{t('preBeta.feedback.intro')}</Text>
      <Text style={styles.label}>{t('preBeta.feedback.category')}</Text>
      <View style={styles.wrap}>
        {FEEDBACK_CATEGORIES.map((c) => <Chip key={c} label={label(c)} selected={category === c} onPress={() => setCategory(c)} />)}
      </View>
      <Text style={styles.label}>{t('preBeta.feedback.comment')}</Text>
      <TextInput style={styles.input} multiline value={comment} onChangeText={(v) => setComment(v.slice(0, MAX_FEEDBACK_COMMENT))} maxLength={MAX_FEEDBACK_COMMENT}
        placeholder={t('preBeta.feedback.placeholder')} accessibilityLabel={t('preBeta.feedback.comment')} testID="feedback-input" />
      <Card style={{ gap: 4 }}>
        <Text style={styles.label}>{t('preBeta.feedback.attached')}</Text>
        <Text style={styles.muted} testID="feedback-meta">
          {[meta.screen && `${t('preBeta.feedback.screen')}: ${meta.screen}`, meta.itemId && `${t('preBeta.feedback.activity')}: ${meta.itemId}`, meta.level && `${t('preBeta.feedback.level')}: ${meta.level}`,
            `${t('preBeta.feedback.version')}: ${meta.appVersion ?? '—'} · ${meta.platform ?? '—'} ${meta.osVersion ?? ''}`].filter(Boolean).join('\n')}
        </Text>
        <Text style={styles.muted}>{t('preBeta.feedback.privacy')}</Text>
      </Card>
      {state === 'rate_limited' && <Text style={styles.warn} accessibilityRole="alert">{t('preBeta.feedback.rateLimited')}</Text>}
      {state === 'unavailable' && <Text style={styles.warn} accessibilityRole="alert">{t('preBeta.feedback.unavailable')}</Text>}
      <Button title={t('preBeta.feedback.send')} icon="send" onPress={send} loading={busy} disabled={busy || !canSendFeedback(category, comment)} testID="feedback-send" />
      {state === 'unavailable' && info.supportEmail && <Button title={t('preBeta.feedback.byEmail')} variant="secondary" icon="email-outline" onPress={mail} testID="feedback-mail" />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 16 },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  h: { fontWeight: '900', fontSize: 18, color: colors.text },
  label: { fontWeight: '800', color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, lineHeight: 20 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 100, borderWidth: 1, borderColor: colors.border, borderRadius: radius, padding: 12, backgroundColor: colors.card, color: colors.text, textAlignVertical: 'top' },
  warn: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: radius, fontWeight: '700' },
});
