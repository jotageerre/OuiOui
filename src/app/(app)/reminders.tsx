// AJUSTES · RECORDATORIOS: hora, días, objetivo, idioma, tipos, horario de descanso y mensajes motivacionales propios.
// Los recordatorios son LOCALES: no hay servidor ni notificaciones remotas. El permiso solo se pide tras explicar para qué sirve.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Chip } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { useI18n } from '@/i18n';
import {
  addMessage, buildContent, GOAL_MINUTES, MAX_MESSAGES, MAX_MESSAGE_LENGTH, removeMessage, type HourMinute, type NotifLanguage, type ReminderPrefs,
} from '@/lib/notifications/plan';
import {
  loadPrefs, permissionState, requestPermission, savePrefs, sendTestNotification, syncReminders, type PermissionState, type SyncResult,
} from '@/lib/notifications/scheduler';
import { snapshotFrom } from '@/lib/notifications/use-reminders';
import { ACTIVITY_TARGETS, GOAL_KINDS, goalProgress, loadDaily, type DailyRecord } from '@/lib/daily-goal';

const MINUTES = [0, 15, 30, 45];
const pad = (n: number) => String(n).padStart(2, '0');
const DAY_KEYS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'] as const;
const IDEAS_ES = ['Quiero conseguir el B1 de francés antes de terminar la universidad.', 'Quiero poder hablar con mis amigos franceses sin utilizar el traductor.', 'Quiero vivir y trabajar en Francia.', 'Cinco minutos de francés hoy son mejor que ninguno.', 'Recuerda por qué empezaste.'];

export default function RemindersScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const { game, reviewCounts } = useGame();
  const userId = session?.user.id ?? null;
  const [prefs, setPrefs] = useState<ReminderPrefs | null>(null);
  const [perm, setPerm] = useState<PermissionState>('undetermined');
  const [status, setStatus] = useState<SyncResult | null>(null);
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const idCounter = useRef(0);
  const [daily, setDaily] = useState<DailyRecord | null>(null);

  useEffect(() => {
    if (!userId) return;
    loadPrefs(userId).then(setPrefs);
    permissionState().then(setPerm);
    loadDaily(userId).then(setDaily);
  }, [userId]);

  const apply = useCallback(async (next: ReminderPrefs) => {
    if (!userId) return;
    setPrefs(next);
    await savePrefs(userId, next);
    setStatus(await syncReminders(userId, snapshotFrom(game, reviewCounts, daily ?? undefined, next)));
  }, [userId, game, reviewCounts, daily]);

  if (!prefs || !userId) return <View style={styles.screen} />;
  const update = (patch: Partial<ReminderPrefs>) => apply({ ...prefs, ...patch });
  const setTime = (key: 'time', v: HourMinute) => update({ [key]: v });

  async function toggleEnabled(on: boolean) {
    if (!on) return update({ enabled: false });
    if (perm === 'unavailable') return;
    let p: PermissionState = perm;
    if (p !== 'granted') p = await requestPermission();
    setPerm(p);
    // Si se deniega no se enciende: no hay recordatorios sin permiso
    await apply({ ...prefs!, enabled: p === 'granted' });
  }

  const preview = buildContent({ ...prefs, showPersonal: prefs.showPersonal }, null, 0, false);
  const addDraft = () => {
    const next = addMessage(prefs, draft, `m${Date.now().toString(36)}${idCounter.current++}`);
    if (next !== prefs) { setDraft(''); apply(next); }
  };
  const showExplanation = perm === 'undetermined' && !prefs.enabled;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {perm === 'unavailable' && <Text style={styles.warn}>{t('preBeta.notif.unavailable')}</Text>}

      {showExplanation && (
        <Card style={{ gap: 8 }}>
          <Text style={styles.h}>{t('preBeta.notif.permTitle')}</Text>
          <Text style={styles.body}>{t('preBeta.notif.permBody')}</Text>
        </Card>
      )}

      <View style={styles.rowBetween}>
        <Text style={styles.h}>{t('preBeta.notif.enable')}</Text>
        <Switch value={prefs.enabled} onValueChange={toggleEnabled} disabled={perm === 'unavailable'} accessibilityLabel={t('preBeta.notif.enable')} testID="notif-enable" />
      </View>
      {perm === 'denied' && (
        <View style={{ gap: 8 }}>
          <Text style={styles.warn}>{t('preBeta.notif.permDenied')}</Text>
          <Button title={t('preBeta.notif.permOpen')} variant="secondary" onPress={() => Linking.openSettings().catch(() => {})} />
        </View>
      )}
      {status && <Text style={styles.muted} accessibilityLiveRegion="polite">{t(`preBeta.notif.status.${status.state}` as 'preBeta.notif.status.off', { n: status.count })}</Text>}

      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>{t('preBeta.notif.time')}</Text>
        <Text style={styles.label}>{t('preBeta.notif.hour')}</Text>
        <View style={styles.wrap}>
          {[6, 7, 8, 9, 10, 12, 14, 16, 18, 19, 20, 21].map((h) => <Chip key={h} label={`${pad(h)}`} selected={prefs.time.hour === h} onPress={() => setTime('time', { ...prefs.time, hour: h })} />)}
        </View>
        <Text style={styles.label}>{t('preBeta.notif.minute')}</Text>
        <View style={styles.wrap}>
          {MINUTES.map((m) => <Chip key={m} label={`:${pad(m)}`} selected={prefs.time.minute === m} onPress={() => setTime('time', { ...prefs.time, minute: m })} />)}
        </View>
        <Text style={styles.big}>{pad(prefs.time.hour)}:{pad(prefs.time.minute)}</Text>

        <Text style={styles.h}>{t('preBeta.notif.days')}</Text>
        <View style={styles.wrap}>
          {DAY_KEYS.map((k, i) => {
            const day = i + 1;
            const on = prefs.days.includes(day);
            return (
              <View key={k} accessibilityLabel={t(`preBeta.notif.daysLong.${k}` as 'preBeta.notif.daysLong.d1')}>
                <Chip label={t(`preBeta.notif.daysShort.${k}` as 'preBeta.notif.daysShort.d1')} selected={on}
                  onPress={() => update({ days: on ? prefs.days.filter((d) => d !== day) : [...prefs.days, day].sort() })} />
              </View>
            );
          })}
        </View>
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={styles.h}>{t('preBeta.notif.goalKind')}</Text>
        <View style={styles.wrap}>
          {GOAL_KINDS.map((k) => <Chip key={k} label={t(`preBeta.notif.goalKinds.${k}` as 'preBeta.notif.goalKinds.xp')} selected={prefs.goalKind === k} onPress={() => update({ goalKind: k })} />)}
        </View>
        <Text style={styles.muted}>{t(`preBeta.notif.goalKindHint.${prefs.goalKind}` as 'preBeta.notif.goalKindHint.xp')}</Text>
        {daily && (() => { const g = goalProgress({ kind: prefs.goalKind, goalMinutes: prefs.goalMinutes, goalActivities: prefs.goalActivities, daily, xpToday: game?.today_xp ?? null, xpGoal: game?.daily_goal_xp ?? null });
          return <Text style={styles.body}>{g.reached === null ? t('preBeta.notif.goalTodayUnknown') : t('preBeta.notif.goalToday', { done: g.done, target: g.target })}{g.reached ? ' ✓' : ''}</Text>; })()}
        {prefs.goalKind === 'minutes' && (<>
        <Text style={styles.h}>{t('preBeta.notif.goal')}</Text>
        <View style={styles.wrap}>
          {GOAL_MINUTES.map((m) => <Chip key={m} label={t('preBeta.notif.goalMinutes', { n: m })} selected={prefs.goalMinutes === m} onPress={() => update({ goalMinutes: m })} />)}
        </View>
        </>)}
        {prefs.goalKind === 'activities' && (
          <View style={styles.wrap}>
            {ACTIVITY_TARGETS.map((n) => <Chip key={n} label={t('preBeta.notif.goalActivities', { n })} selected={prefs.goalActivities === n} onPress={() => update({ goalActivities: n })} />)}
          </View>
        )}
        <Text style={styles.muted}>{t('preBeta.notif.goalHint')}</Text>
        <Text style={styles.h}>{t('preBeta.notif.language')}</Text>
        <View style={styles.wrap}>
          {(['es', 'fr', 'en'] as NotifLanguage[]).map((l) => <Chip key={l} label={t(`preBeta.notif.languages.${l}` as 'preBeta.notif.languages.es')} selected={prefs.language === l} onPress={() => update({ language: l })} />)}
        </View>
      </Card>

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>{t('preBeta.notif.types')}</Text>
        {([['streakReminder', 'streak'], ['vocabReminder', 'vocab'], ['unfinishedReminder', 'unfinished'], ['errorsReminder', 'errors']] as const).map(([key, label]) => (
          <View key={key} style={styles.rowBetween}>
            <Text style={styles.body}>{t(`preBeta.notif.${label}` as 'preBeta.notif.streak')}</Text>
            <Switch value={prefs[key]} onValueChange={(v) => update({ [key]: v })} accessibilityLabel={t(`preBeta.notif.${label}` as 'preBeta.notif.streak')} />
          </View>
        ))}
      </Card>

      <Card style={{ gap: 8 }}>
        <View style={styles.rowBetween}>
          <Text style={styles.h}>{t('preBeta.notif.quiet')}</Text>
          <Switch value={prefs.quiet.enabled} onValueChange={(v) => update({ quiet: { ...prefs.quiet, enabled: v } })} accessibilityLabel={t('preBeta.notif.quiet')} />
        </View>
        <Text style={styles.muted}>{t('preBeta.notif.quietHint')}</Text>
        {prefs.quiet.enabled && (
          <>
            <Text style={styles.label}>{t('preBeta.notif.quietFrom')}: {pad(prefs.quiet.from.hour)}:{pad(prefs.quiet.from.minute)}</Text>
            <View style={styles.wrap}>{[20, 21, 22, 23].map((h) => <Chip key={h} label={pad(h)} selected={prefs.quiet.from.hour === h} onPress={() => update({ quiet: { ...prefs.quiet, from: { hour: h, minute: 0 } } })} />)}</View>
            <Text style={styles.label}>{t('preBeta.notif.quietTo')}: {pad(prefs.quiet.to.hour)}:{pad(prefs.quiet.to.minute)}</Text>
            <View style={styles.wrap}>{[6, 7, 8, 9].map((h) => <Chip key={h} label={pad(h)} selected={prefs.quiet.to.hour === h} onPress={() => update({ quiet: { ...prefs.quiet, to: { hour: h, minute: 0 } } })} />)}</View>
          </>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={styles.h} accessibilityRole="header">{t('preBeta.notif.whyTitle')}</Text>
        <Text style={styles.muted}>{t('preBeta.notif.whyHint')}</Text>
        {prefs.messages.map((m) => (
          <View key={m.id} style={styles.message}>
            <Text style={[styles.body, { flex: 1 }]}>{m.text}</Text>
            {prefs.messageMode === 'fixed' && (
              <Chip label={prefs.fixedMessageId === m.id ? '✓' : '○'} selected={prefs.fixedMessageId === m.id} onPress={() => update({ fixedMessageId: m.id })} />
            )}
            <Chip label="✕" onPress={() => apply(removeMessage(prefs, m.id))} />
          </View>
        ))}
        {prefs.messages.length < MAX_MESSAGES ? (
          <>
            <TextInput value={draft} onChangeText={setDraft} placeholder={t('preBeta.notif.whyPlaceholder')} placeholderTextColor={colors.muted}
              style={styles.input} maxLength={MAX_MESSAGE_LENGTH} multiline accessibilityLabel={t('preBeta.notif.whyTitle')} testID="notif-draft" />
            <Button title={t('preBeta.notif.whyAdd')} variant="secondary" icon="plus" onPress={addDraft} disabled={!draft.trim()} testID="notif-add" />
            {prefs.messages.length === 0 && (
              <>
                <Text style={styles.label}>{t('preBeta.notif.whySuggestions')}</Text>
                <View style={{ gap: 6 }}>{IDEAS_ES.map((s) => <Chip key={s} label={s} onPress={() => setDraft(s)} />)}</View>
              </>
            )}
          </>
        ) : <Text style={styles.muted}>{t('preBeta.notif.whyLimit', { n: MAX_MESSAGES })}</Text>}

        {prefs.messages.length > 1 && (
          <>
            <Text style={styles.label}>{t('preBeta.notif.whyMode')}</Text>
            <View style={styles.wrap}>
              <Chip label={t('preBeta.notif.whyRotate')} selected={prefs.messageMode === 'rotate'} onPress={() => update({ messageMode: 'rotate' })} />
              <Chip label={t('preBeta.notif.whyFixed')} selected={prefs.messageMode === 'fixed'} onPress={() => update({ messageMode: 'fixed', fixedMessageId: prefs.fixedMessageId ?? prefs.messages[0].id })} />
            </View>
            {prefs.messageMode === 'fixed' && <Text style={styles.muted}>{t('preBeta.notif.whyPick')}</Text>}
          </>
        )}
        <View style={styles.rowBetween}>
          <Text style={[styles.body, { flex: 1 }]}>{t('preBeta.notif.whyShow')}</Text>
          <Switch value={prefs.showPersonal} onValueChange={(v) => update({ showPersonal: v })} accessibilityLabel={t('preBeta.notif.whyShow')} testID="notif-show-personal" />
        </View>
        <Text style={styles.muted}>{t('preBeta.notif.whyShowHint')}</Text>
      </Card>

      <Card style={{ gap: 6 }}>
        <Text style={styles.h}>{t('preBeta.notif.preview')}</Text>
        <View style={styles.preview} accessibilityLabel={`${preview.title}. ${preview.body}`}>
          <Text style={styles.pTitle}>{preview.title}</Text>
          <Text style={styles.pBody}>{preview.body}</Text>
        </View>
        <Button title={t('preBeta.notif.previewTest')} variant="secondary" icon="bell-outline" disabled={perm !== 'granted'}
          onPress={async () => setNote((await sendTestNotification(preview.title, preview.body)) ? t('preBeta.notif.previewSent') : t('preBeta.notif.previewFailed'))} />
        {note && <Text style={styles.muted} accessibilityLiveRegion="polite">{note}</Text>}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  h: { fontWeight: '900', fontSize: 16, color: colors.text },
  label: { fontWeight: '800', color: colors.muted, fontSize: 13 },
  body: { color: colors.text, lineHeight: 21 },
  muted: { color: colors.muted, lineHeight: 20, fontSize: 13 },
  warn: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: radius, fontWeight: '700', lineHeight: 20 },
  big: { fontSize: 28, fontWeight: '900', color: colors.primaryDark },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  input: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 2, borderColor: colors.border, padding: 12, fontSize: 16, color: colors.text, minHeight: 56 },
  message: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bg, borderRadius: 12, padding: 10 },
  preview: { backgroundColor: '#1E293B', borderRadius: 16, padding: 14, gap: 4 },
  pTitle: { color: '#fff', fontWeight: '800' },
  pBody: { color: '#E2E8F0', lineHeight: 20 },
});
