// Planificación de recordatorios (lógica pura, sin módulos nativos): qué notificación se programa cada día.
//
// Principios:
//  · Recordatorios LOCALES (sin servidor ni coste). Se programan como máximo los próximos 7 días con fecha exacta y se
//    recalculan cada vez que se abre la app, se cambia un ajuste, se cambia de cuenta o cambia la zona horaria.
//  · Como se recalcula, hoy se omite si el objetivo diario ya está cumplido y el contenido puede usar el progreso real.
//  · Una sola notificación al día, nunca culpabilizadora; horario de descanso respetado.
//  · El texto personal solo aparece si el alumno lo permite; si no, se usa un texto genérico (el mensaje personal no sale de la app).

export type NotifLanguage = 'es' | 'fr' | 'en';
import type { GoalKind } from '../daily-goal-core.ts';
export const GOAL_MINUTES = [5, 10, 15, 20, 30] as const;
export type GoalMinutes = (typeof GOAL_MINUTES)[number];

export interface HourMinute { hour: number; minute: number }

export interface MotivationMessage { id: string; text: string }

export interface ReminderPrefs {
  version: 1;
  enabled: boolean;
  time: HourMinute;
  /** Días activos en formato ISO: 1 = lunes … 7 = domingo. */
  days: number[];
  goalMinutes: GoalMinutes;
  /** Qué cuenta como «objetivo cumplido»: tiempo, XP o actividades (no se mezclan). */
  goalKind: GoalKind;
  goalActivities: number;
  language: NotifLanguage;
  streakReminder: boolean;
  vocabReminder: boolean;
  unfinishedReminder: boolean;
  errorsReminder: boolean;
  messages: MotivationMessage[];
  messageMode: 'fixed' | 'rotate';
  fixedMessageId: string | null;
  /** Mostrar mi mensaje personal en la notificación (pantalla bloqueada incluida). Apagado = texto genérico. */
  showPersonal: boolean;
  quiet: { enabled: boolean; from: HourMinute; to: HourMinute };
}

export const MAX_MESSAGES = 10;
export const MAX_MESSAGE_LENGTH = 140;

export const defaultPrefs = (): ReminderPrefs => ({
  version: 1, enabled: false, time: { hour: 19, minute: 0 }, days: [1, 2, 3, 4, 5, 6, 7], goalMinutes: 10, goalKind: 'minutes', goalActivities: 1, language: 'es',
  streakReminder: true, vocabReminder: true, unfinishedReminder: true, errorsReminder: true,
  messages: [], messageMode: 'rotate', fixedMessageId: null, showPersonal: false,
  quiet: { enabled: true, from: { hour: 22, minute: 0 }, to: { hour: 8, minute: 0 } },
});

/** Lo que se sabe del progreso del alumno en este momento (todo opcional: null = desconocido). */
export interface ProgressSnapshot {
  goalReached: boolean | null;
  streak: number | null;
  pendingVocab: number | null;
  pendingErrors: number | null;
  unfinishedActivity: boolean | null;
}

export type ReminderKind = 'errors' | 'vocab' | 'unfinished' | 'streak' | 'goal' | 'motivation' | 'generic';

export interface PlannedNotification {
  /** Identificador estable por día: reprogramar no duplica. */
  id: string;
  at: Date;
  kind: ReminderKind;
  title: string;
  body: string;
  /** Ruta interna a la que lleva la notificación (lista cerrada, ver ALLOWED_LINKS). */
  url: string;
}

export const ID_PREFIX = 'ouioui-rem-';
export const ALLOWED_LINKS = ['/', '/practice', '/review', '/errors', '/cartes', '/tenses', '/conjugator'] as const;
export const isAllowedLink = (url: unknown): url is (typeof ALLOWED_LINKS)[number] =>
  typeof url === 'string' && (ALLOWED_LINKS as readonly string[]).includes(url);

// ------------------------------------------------------------------------------------------ textos
interface Texts {
  title: string; genericBody: string; personalSuffix: string;
  errors: (n: number) => string; vocab: (n: number) => string; unfinished: string;
  streak: (n: number) => string; goal: (min: number) => string; push: string; progress: string;
}

const TEXTS: Record<NotifLanguage, Texts> = {
  es: {
    title: 'Tu objetivo te está esperando 🇫🇷',
    genericBody: 'Unos minutos de francés hoy te acercan a tu meta.',
    personalSuffix: '¡Dedica unos minutos a OuiOui!',
    errors: (n) => (n === 1 ? 'Te queda 1 error por repasar.' : `Te quedan ${n} errores por repasar.`),
    vocab: (n) => (n === 1 ? 'Te queda 1 palabra por repasar.' : `Te quedan ${n} palabras por repasar.`),
    unfinished: 'Hoy puedes continuar tu unidad de francés.',
    streak: (n) => `Llevas ${n} días seguidos. ¡Mantén tu racha con un rato corto!`,
    goal: (m) => `Tu objetivo de hoy son ${m} minutos. Todavía estás a tiempo.`,
    push: 'Fais un petit effort aujourd’hui !',
    progress: 'Tu progresses, continue comme ça !',
  },
  fr: {
    title: 'Ton objectif t’attend 🇫🇷',
    genericBody: 'Quelques minutes de français aujourd’hui te rapprochent de ton but.',
    personalSuffix: 'Consacre quelques minutes à OuiOui !',
    errors: (n) => (n === 1 ? 'Il te reste 1 erreur à revoir.' : `Il te reste ${n} erreurs à revoir.`),
    vocab: (n) => (n === 1 ? 'Il te reste 1 mot à revoir.' : `Il te reste ${n} mots à revoir.`),
    unfinished: 'Aujourd’hui, tu peux continuer ton unité de français.',
    streak: (n) => `Tu en es à ${n} jours de suite. Garde ta série avec un petit moment !`,
    goal: (m) => `Ton objectif du jour : ${m} minutes. Il est encore temps.`,
    push: 'Fais un petit effort aujourd’hui !',
    progress: 'Tu progresses, continue comme ça !',
  },
  en: {
    title: 'Your goal is waiting for you 🇫🇷',
    genericBody: 'A few minutes of French today bring you closer to your goal.',
    personalSuffix: 'Spend a few minutes on OuiOui!',
    errors: (n) => (n === 1 ? 'You have 1 mistake left to review.' : `You have ${n} mistakes left to review.`),
    vocab: (n) => (n === 1 ? 'You have 1 word left to review.' : `You have ${n} words left to review.`),
    unfinished: 'Today you can continue your French unit.',
    streak: (n) => `You are on a ${n}-day streak. Keep it going with a short session!`,
    goal: (m) => `Your goal today is ${m} minutes. There is still time.`,
    push: 'Make a small effort today!',
    progress: 'You are making progress, keep it up!',
  },
};

export const previewTexts = (lang: NotifLanguage) => TEXTS[lang];

// ------------------------------------------------------------------------------------------ utilidades de fecha
const minutesOf = (t: HourMinute) => t.hour * 60 + t.minute;

/** ¿Cae esa hora dentro del horario de descanso? (admite intervalos que cruzan la medianoche) */
export function inQuietHours(t: HourMinute, quiet: ReminderPrefs['quiet']): boolean {
  if (!quiet.enabled) return false;
  const m = minutesOf(t);
  const a = minutesOf(quiet.from);
  const b = minutesOf(quiet.to);
  if (a === b) return false;
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** ISO 1 = lunes … 7 = domingo. */
export const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1;

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

/** Fecha local a una hora dada (usa la zona horaria del dispositivo: respeta el horario de verano). */
const atLocal = (base: Date, dayOffset: number, t: HourMinute) =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, t.hour, t.minute, 0, 0);

// ------------------------------------------------------------------------------------------ mensajes
export function sanitizeMessage(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_MESSAGE_LENGTH);
}

export function addMessage(prefs: ReminderPrefs, text: string, id: string): ReminderPrefs {
  const clean = sanitizeMessage(text);
  if (!clean || prefs.messages.length >= MAX_MESSAGES) return prefs;
  if (prefs.messages.some((m) => m.text.toLowerCase() === clean.toLowerCase())) return prefs; // sin duplicados
  return { ...prefs, messages: [...prefs.messages, { id, text: clean }] };
}

export function removeMessage(prefs: ReminderPrefs, id: string): ReminderPrefs {
  return {
    ...prefs,
    messages: prefs.messages.filter((m) => m.id !== id),
    fixedMessageId: prefs.fixedMessageId === id ? null : prefs.fixedMessageId,
  };
}

/** El mensaje personal que toca ese día (null si no hay o no se permite mostrarlo). */
export function pickMessage(prefs: ReminderPrefs, dayOrdinal: number): MotivationMessage | null {
  if (!prefs.messages.length) return null;
  if (prefs.messageMode === 'fixed') return prefs.messages.find((m) => m.id === prefs.fixedMessageId) ?? prefs.messages[0];
  return prefs.messages[((dayOrdinal % prefs.messages.length) + prefs.messages.length) % prefs.messages.length];
}

/** Contenido de la notificación (también lo usa la vista previa de Ajustes). */
export function buildContent(
  prefs: ReminderPrefs, snapshot: ProgressSnapshot | null, dayOrdinal: number, today: boolean,
): { kind: ReminderKind; title: string; body: string; url: string } {
  const tx = TEXTS[prefs.language];
  const personal = pickMessage(prefs, dayOrdinal);

  // Solo HOY puede usar datos de progreso reales; los días siguientes se recalcularán al abrir la app.
  if (today && snapshot) {
    if (prefs.errorsReminder && (snapshot.pendingErrors ?? 0) > 0) return { kind: 'errors', title: tx.title, body: tx.errors(snapshot.pendingErrors!), url: '/errors' };
    if (prefs.vocabReminder && (snapshot.pendingVocab ?? 0) > 0) return { kind: 'vocab', title: tx.title, body: tx.vocab(snapshot.pendingVocab!), url: '/review' };
    if (prefs.unfinishedReminder && snapshot.unfinishedActivity) return { kind: 'unfinished', title: tx.title, body: tx.unfinished, url: '/' };
    if (prefs.streakReminder && (snapshot.streak ?? 0) >= 2) return { kind: 'streak', title: tx.title, body: tx.streak(snapshot.streak!), url: '/practice' };
  }
  if (personal && prefs.showPersonal) {
    return { kind: 'motivation', title: tx.title, body: `${personal.text} ${tx.personalSuffix}`, url: '/' };
  }
  // Rotación de textos amables (nunca culpabilizadores)
  const rotation = [tx.goal(prefs.goalMinutes), tx.progress, tx.push, tx.genericBody];
  const kind: ReminderKind = personal ? 'motivation' : 'goal';
  return { kind: personal ? kind : 'goal', title: tx.title, body: rotation[((dayOrdinal % rotation.length) + rotation.length) % rotation.length], url: '/practice' };
}

// ------------------------------------------------------------------------------------------ plan
export const PLAN_DAYS = 7;

export function planReminders(prefs: ReminderPrefs, snapshot: ProgressSnapshot | null, now: Date): PlannedNotification[] {
  if (!prefs.enabled || prefs.days.length === 0) return [];
  const out: PlannedNotification[] = [];
  for (let offset = 0; offset < PLAN_DAYS; offset++) {
    const day = atLocal(now, offset, { hour: 0, minute: 0 });
    if (!prefs.days.includes(isoWeekday(day))) continue;
    if (offset === 0 && snapshot?.goalReached === true) continue; // objetivo cumplido: hoy no se molesta

    // Hora del recordatorio; si cae en horario de descanso se retrasa hasta que termina
    let time = prefs.time;
    if (inQuietHours(time, prefs.quiet)) time = prefs.quiet.to;
    const at = atLocal(now, offset, time);
    if (at.getTime() <= now.getTime() + 60_000) continue; // ya pasó (o es inmediato)

    const ordinal = Math.floor(day.getTime() / 86_400_000);
    const content = buildContent(prefs, snapshot, ordinal, offset === 0);
    out.push({ id: `${ID_PREFIX}${dayKey(day)}`, at, ...content });
  }
  return out;
}

// ------------------------------------------------------------------------------------------ persistencia pura
export function sanitizePrefs(raw: unknown): ReminderPrefs {
  const d = defaultPrefs();
  const r = (raw ?? {}) as Partial<ReminderPrefs>;
  const hm = (v: unknown, fb: HourMinute): HourMinute => {
    const x = v as Partial<HourMinute> | undefined;
    return x && Number.isInteger(x.hour) && Number.isInteger(x.minute) && x.hour! >= 0 && x.hour! < 24 && x.minute! >= 0 && x.minute! < 60
      ? { hour: x.hour!, minute: x.minute! } : fb;
  };
  const days = Array.isArray(r.days) ? [...new Set(r.days.filter((x) => Number.isInteger(x) && x >= 1 && x <= 7))].sort() : d.days;
  const messages = Array.isArray(r.messages)
    ? r.messages.filter((m) => m && typeof m.id === 'string' && typeof m.text === 'string').map((m) => ({ id: m.id, text: sanitizeMessage(m.text) })).filter((m) => m.text).slice(0, MAX_MESSAGES)
    : [];
  return {
    version: 1,
    enabled: r.enabled === true,
    time: hm(r.time, d.time),
    days,
    goalMinutes: (GOAL_MINUTES as readonly number[]).includes(r.goalMinutes as number) ? (r.goalMinutes as GoalMinutes) : d.goalMinutes,
    goalKind: r.goalKind === 'xp' || r.goalKind === 'activities' ? r.goalKind : 'minutes',
    goalActivities: [1, 2, 3, 5].includes(r.goalActivities as number) ? (r.goalActivities as number) : 1,
    language: r.language === 'fr' || r.language === 'en' || r.language === 'es' ? r.language : d.language,
    streakReminder: r.streakReminder !== false,
    vocabReminder: r.vocabReminder !== false,
    unfinishedReminder: r.unfinishedReminder !== false,
    errorsReminder: r.errorsReminder !== false,
    messages,
    messageMode: r.messageMode === 'fixed' ? 'fixed' : 'rotate',
    fixedMessageId: typeof r.fixedMessageId === 'string' && messages.some((m) => m.id === r.fixedMessageId) ? r.fixedMessageId : null,
    showPersonal: r.showPersonal === true,
    quiet: { enabled: r.quiet?.enabled !== false, from: hm(r.quiet?.from, d.quiet.from), to: hm(r.quiet?.to, d.quiet.to) },
  };
}

/** ¿Cambió la zona horaria (offset) desde la última programación? Entonces hay que reprogramar. */
export const tzChanged = (savedOffsetMin: number | null, nowOffsetMin: number) => savedOffsetMin !== null && savedOffsetMin !== nowOffsetMin;
