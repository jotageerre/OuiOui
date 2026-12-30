// Mantiene los recordatorios al día (reprograma al abrir la app, al volver a primer plano, al cambiar de cuenta o de
// progreso) y abre la pantalla correcta cuando se pulsa una notificación.
import { router, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { GameStatus } from '@/lib/types';
import type { ReviewCounts } from '@/lib/study-types';
import { goalProgress, type DailyRecord } from '../daily-goal';
import { loadDaily, onDailyChange } from '../daily-goal';
import { loadPrefs } from './scheduler';
import type { ProgressSnapshot, ReminderPrefs } from './plan';
import { installForegroundHandler, linkFromResponse, native, syncReminders } from './scheduler';

export function snapshotFrom(game: GameStatus | null, counts: ReviewCounts | null, daily?: DailyRecord, prefs?: Pick<ReminderPrefs, 'goalKind' | 'goalMinutes' | 'goalActivities'>): ProgressSnapshot {
  // El objetivo se evalúa según su TIPO: minutos y actividades usan el contador local; XP usa el del servidor
  const goal = daily && prefs
    ? goalProgress({ kind: prefs.goalKind, goalMinutes: prefs.goalMinutes, goalActivities: prefs.goalActivities, daily, xpToday: game?.today_xp ?? null, xpGoal: game?.daily_goal_xp ?? null }).reached
    : game ? game.today_xp >= Math.max(game.daily_goal_xp, 1) : null;
  return {
    goalReached: goal,
    streak: game ? game.streak : null,
    pendingVocab: counts ? counts.review + counts.learning : null,
    pendingErrors: null, // los errores viven en el servidor y no se consultan solo para una notificación
    unfinishedActivity: null,
  };
}

export function useReminders(userId: string | null, game: GameStatus | null, counts: ReviewCounts | null) {
  const latest = useRef({ userId, game, counts });
  useEffect(() => { latest.current = { userId, game, counts }; });

  useEffect(() => { installForegroundHandler(); }, []);

  // Reprograma cuando cambia la cuenta o el progreso, y cada vez que la app vuelve a primer plano
  useEffect(() => {
    const run = async () => {
      const c = latest.current;
      if (!c.userId) return void syncReminders(null, null).catch(() => {});
      const [prefs, daily] = await Promise.all([loadPrefs(c.userId), loadDaily(c.userId)]);
      await syncReminders(c.userId, snapshotFrom(c.game, c.counts, daily, prefs));
    };
    const safe = () => { run().catch(() => {}); };
    safe();
    // Un cambio del progreso diario (tiempo o actividades) recalcula: si ya se cumplió el objetivo, el recordatorio de hoy se cancela
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onDailyChange(() => { if (timer) clearTimeout(timer); timer = setTimeout(safe, 1500); });
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') safe(); });
    return () => { sub.remove(); off(); if (timer) clearTimeout(timer); };
  }, [userId, game?.today_xp, game?.streak, counts?.review, counts?.learning]);

  // Pulsar una notificación (app cerrada o abierta) → pantalla correspondiente
  useEffect(() => {
    const N = native();
    if (!N) return;
    const open = (data: unknown) => {
      const url = linkFromResponse(data);
      if (url) setTimeout(() => router.push(url as Href), 0);
    };
    let sub: { remove: () => void } | null = null;
    try {
      const last = N.getLastNotificationResponse();
      if (last) open(last.notification.request.content.data);
      sub = N.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    } catch { /* sin soporte */ }
    return () => sub?.remove();
  }, []);
}
