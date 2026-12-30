import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMessage, buildContent, defaultPrefs, inQuietHours, isAllowedLink, isoWeekday, planReminders, pickMessage, removeMessage,
  sanitizeMessage, sanitizePrefs, tzChanged, type ProgressSnapshot, type ReminderPrefs,
} from '../plan.ts';

const base = (): ReminderPrefs => ({ ...defaultPrefs(), enabled: true });
// Lunes 2026-03-02 10:00 local
const MON = new Date(2026, 2, 2, 10, 0, 0);
const snap = (o: Partial<ProgressSnapshot> = {}): ProgressSnapshot => ({ goalReached: false, streak: null, pendingVocab: null, pendingErrors: null, unfinishedActivity: null, ...o });

test('desactivado o sin días no programa nada', () => {
  assert.deepEqual(planReminders({ ...base(), enabled: false }, null, MON), []);
  assert.deepEqual(planReminders({ ...base(), days: [] }, null, MON), []);
});

test('programa como máximo 7 días y una notificación por día, con id estable por fecha (sin duplicados)', () => {
  const a = planReminders(base(), null, MON);
  assert.equal(a.length, 7);
  assert.equal(new Set(a.map((x) => x.id)).size, 7);
  const b = planReminders(base(), null, new Date(2026, 2, 2, 12, 30));
  assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id), 'reprogramar el mismo día genera los mismos ids (se sustituyen, no se acumulan)');
  assert.ok(a.every((x) => x.at.getHours() === 19 && x.at.getMinutes() === 0));
});

test('selección de días: solo lunes y miércoles', () => {
  const p = planReminders({ ...base(), days: [1, 3] }, null, MON);
  assert.deepEqual(p.map((x) => isoWeekday(x.at)), [1, 3]);
});

test('si la hora de hoy ya pasó, hoy no se programa; si no, sí', () => {
  const late = planReminders(base(), null, new Date(2026, 2, 2, 20, 0));
  assert.equal(late.length, 6);
  assert.notEqual(late[0].at.getDate(), 2);
  const early = planReminders(base(), null, new Date(2026, 2, 2, 8, 0));
  assert.equal(early[0].at.getDate(), 2);
});

test('objetivo diario ya cumplido: hoy NO se envía recordatorio', () => {
  const p = planReminders(base(), snap({ goalReached: true }), MON);
  assert.equal(p.length, 6);
  assert.ok(p.every((x) => x.at.getDate() !== 2));
  // estado desconocido (null) → no se asume cumplido
  assert.equal(planReminders(base(), snap({ goalReached: null }), MON).length, 7);
});

test('horario de descanso: la hora se retrasa hasta que termina; intervalos que cruzan la medianoche', () => {
  const night = { ...base(), time: { hour: 23, minute: 30 } };
  const p = planReminders(night, null, MON);
  assert.ok(p.every((x) => x.at.getHours() === 8 && x.at.getMinutes() === 0));
  assert.equal(inQuietHours({ hour: 23, minute: 0 }, night.quiet), true);
  assert.equal(inQuietHours({ hour: 3, minute: 0 }, night.quiet), true);
  assert.equal(inQuietHours({ hour: 12, minute: 0 }, night.quiet), false);
  assert.equal(inQuietHours({ hour: 23, minute: 0 }, { ...night.quiet, enabled: false }), false);
});

test('cambio de hora configurada: los recordatorios nuevos usan la hora nueva', () => {
  const p = planReminders({ ...base(), time: { hour: 7, minute: 15 }, quiet: { ...base().quiet, enabled: false } }, null, MON);
  assert.ok(p.every((x) => x.at.getHours() === 7 && x.at.getMinutes() === 15));
});

test('horario de verano: la hora local se mantiene aunque el día tenga 23 o 25 horas', () => {
  // El plan trabaja con fechas locales (año/mes/día/hora), así que siempre cae a las 19:00 locales, en cualquier zona
  const p = planReminders(base(), null, new Date(2026, 2, 25, 9, 0)); // semana del cambio de hora en Europa (29 de marzo)
  assert.equal(p.length, 7);
  assert.ok(p.every((x) => x.at.getHours() === 19));
  const o = planReminders(base(), null, new Date(2026, 9, 24, 9, 0)); // cambio de octubre (25)
  assert.ok(o.every((x) => x.at.getHours() === 19));
});

test('zona horaria: se detecta el cambio de offset', () => {
  assert.equal(tzChanged(60, 120), true);
  assert.equal(tzChanged(60, 60), false);
  assert.equal(tzChanged(null, 60), false);
});

test('mensaje personal: solo si el alumno lo permite; si no, texto genérico (el texto personal no sale)', () => {
  let p = addMessage(base(), 'Quiero conseguir el B1 antes de terminar la universidad.', 'm1');
  const off = planReminders(p, null, MON);
  assert.ok(off.every((x) => !x.body.includes('B1')), 'por defecto no se muestra el mensaje personal');
  p = { ...p, showPersonal: true };
  const on = planReminders(p, null, MON);
  assert.ok(on[0].body.startsWith('Quiero conseguir el B1'));
  assert.ok(on[0].title.includes('🇫🇷'));
});

test('varios mensajes: rotan por día o se fija siempre el mismo', () => {
  let p: ReminderPrefs = { ...base(), showPersonal: true };
  p = addMessage(p, 'Uno', 'a');
  p = addMessage(p, 'Dos', 'b');
  p = addMessage(p, 'Tres', 'c');
  const days = planReminders(p, null, MON).slice(0, 3).map((x) => x.body.split(' ')[0]);
  assert.equal(new Set(days).size, 3, 'rotan');
  const fixed = planReminders({ ...p, messageMode: 'fixed', fixedMessageId: 'b' }, null, MON);
  assert.ok(fixed.every((x) => x.body.startsWith('Dos')));
  assert.equal(pickMessage({ ...p, messageMode: 'fixed', fixedMessageId: 'zz' }, 3)?.id, 'a', 'id desconocido → el primero');
});

test('mensajes: sin duplicados, límite de longitud y de cantidad, sin caracteres de control', () => {
  let p = base();
  p = addMessage(p, 'Hola', '1');
  p = addMessage(p, 'hola', '2');
  assert.equal(p.messages.length, 1);
  assert.equal(addMessage(p, '   ', '3').messages.length, 1);
  assert.equal(sanitizeMessage('a\u0000b\nc\t d'), 'a b c d');
  assert.equal(sanitizeMessage('x'.repeat(500)).length, 140);
  for (let i = 0; i < 20; i++) p = addMessage(p, `mensaje ${i}`, `id${i}`);
  assert.equal(p.messages.length, 10);
  const r = removeMessage({ ...p, fixedMessageId: 'id0' }, 'id0');
  assert.equal(r.fixedMessageId, null);
});

test('notificaciones inteligentes (solo hoy): errores, vocabulario, actividad sin terminar, racha', () => {
  const p = base();
  assert.match(buildContent(p, snap({ pendingErrors: 3 }), 0, true).body, /3 errores/);
  assert.equal(buildContent(p, snap({ pendingErrors: 1 }), 0, true).kind, 'errors');
  assert.match(buildContent(p, snap({ pendingVocab: 8 }), 0, true).body, /8 palabras/);
  assert.equal(buildContent(p, snap({ pendingVocab: 8 }), 0, true).url, '/review');
  assert.equal(buildContent(p, snap({ unfinishedActivity: true }), 0, true).kind, 'unfinished');
  assert.match(buildContent(p, snap({ streak: 5 }), 0, true).body, /5 días/);
  // días futuros: no se usan datos de hoy
  assert.notEqual(buildContent(p, snap({ pendingErrors: 3 }), 0, false).kind, 'errors');
  // categorías desactivadas
  assert.notEqual(buildContent({ ...p, errorsReminder: false }, snap({ pendingErrors: 3 }), 0, true).kind, 'errors');
});

test('idioma de las notificaciones', () => {
  const fr = buildContent({ ...base(), language: 'fr', showPersonal: false }, snap({ pendingVocab: 2 }), 0, true);
  assert.match(fr.body, /mots à revoir/);
  assert.ok(buildContent({ ...base(), language: 'en' }, null, 0, false).title.includes('goal'));
});

test('ningún texto es culpabilizador ni manipulador', () => {
  const bad = /(fracas|abandon|decepcion|perder[áa]s|nadie|vergüenza|última oportunidad|te echamos|llor)/i;
  for (const lang of ['es', 'fr', 'en'] as const) {
    const p = { ...base(), language: lang };
    for (let i = 0; i < 12; i++) {
      const c = buildContent(p, snap({ streak: 9, pendingVocab: 4, pendingErrors: 2, unfinishedActivity: true }), i, i % 2 === 0);
      assert.ok(!bad.test(c.title + c.body), `${lang}: ${c.body}`);
    }
  }
});

test('enlaces: solo rutas internas conocidas (nada de URL externas)', () => {
  assert.equal(isAllowedLink('/review'), true);
  assert.equal(isAllowedLink('https://evil.example'), false);
  assert.equal(isAllowedLink('/delete-account'), false);
  assert.equal(isAllowedLink(undefined), false);
  for (const x of planReminders({ ...base(), showPersonal: true }, snap({ pendingErrors: 1, pendingVocab: 1, streak: 4 }), MON)) assert.ok(isAllowedLink(x.url), x.url);
});

test('sanitizePrefs: datos corruptos o antiguos no rompen nada', () => {
  assert.deepEqual(sanitizePrefs(null), defaultPrefs());
  const p = sanitizePrefs({ enabled: true, time: { hour: 99, minute: 0 }, days: [0, 1, 1, 9, 'x'], goalMinutes: 7, language: 'de', messages: [{ id: 'a', text: '  hola  ' }, { id: 5 }], fixedMessageId: 'nope' });
  assert.equal(p.enabled, true);
  assert.deepEqual(p.time, { hour: 19, minute: 0 });
  assert.deepEqual(p.days, [1]);
  assert.equal(p.goalMinutes, 10);
  assert.equal(p.language, 'es');
  assert.deepEqual(p.messages, [{ id: 'a', text: 'hola' }]);
  assert.equal(p.fixedMessageId, null);
  assert.equal(sanitizePrefs({ enabled: 'yes' }).enabled, false, 'solo true activa');
});
