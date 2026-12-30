// =====================================================================
// OuiOui · Edge Function: conversation
//
// Conversación guiada por escenarios curados (Practicar → Conversation).
//   JSON  { action: 'start', scenario_id, level, mode }  → abre la escena (frase inicial curada, sin IA)
//   JSON  { action: 'reply', conversation_id, text }     → respuesta del personaje (+ «Petit conseil» en el turno 3–5)
//   multipart action=reply_audio, conversation_id, audio → transcribe y responde (modo voz)
//   JSON  { action: 'finish', conversation_id }          → resumen final y errores a user_errors
//
// Seguridad y consumo (AI Gateway, _shared/ai):
// - Cada turno es una petición idempotente (request_id = conversación + número de turno): un doble envío no
//   paga ni guarda dos turnos. Dentro de un escenario el cupo es el de scenario_conversation.
// - Contexto acotado: rol + situación + resumen compacto del alumno (≤ 3 puntos débiles) + nota del escenario
//   (≤ 700 car.) + los turnos MÁS RECIENTES que quepan en max_context_chars (lo antiguo se descarta).
// - El texto del alumno va delimitado (<alumno>…</alumno>) y saneado; la salida es JSON con esquema estricto y se
//   valida otra vez. La IA nunca escribe XP, vidas, gemas, progreso, SRS ni permisos.
// - Límites: 12 turnos por conversación, 400 caracteres por mensaje, cupos por minuto y por día en el servidor.
// =====================================================================
import { checkAudio } from '../_shared/audio.ts';
import {
  type AiFeature, creditsUnavailable, featureUnavailable, fitHistory, GatewayError, gatewayDeps, gatewayFail, requestId, runJson, runTranscription,
} from '../_shared/ai/index.ts';
import { fail, preflight, reply } from '../_shared/http.ts';
import {
  conversationInstructions, conversationSummaryInstructions, learnerContextNote, type LearnerContext, type SupportLang,
} from '../_shared/pedagogy.ts';
import { conversationSummarySchema, conversationTurnSchema } from '../_shared/schemas.ts';
import { type Admin, adminClient, anonymousId, conceptKeys, requestUser, supportLanguage } from '../_shared/supabase.ts';
import { logSecurityEvent } from '../_shared/usage.ts';
import {
  CONVERSATION_MAX_CHARS, CONVERSATION_MAX_TURNS, LEVELS, type Level, looksLikeInjection, pickOpener, sanitizeLearnerText,
  validateConversationSummary, validateConversationTurn,
} from '../_shared/validation.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NEW_PER_DAY = 15;

interface Conversation {
  id: string;
  user_id: string;
  scenario_id: number;
  level: Level;
  mode: 'text' | 'voice';
  status: 'active' | 'finished' | 'abandoned';
  user_turns: number;
  tip_given: boolean;
  summary: unknown;
  support_language: SupportLang;
  variant: string | null;
  /** Escenario (misión larga) al que pertenece la conversación: su contexto compacto se añade al personaje */
  mission_id: number | null;
}
/** Situación curada de un escenario (conversation_scenarios.variants) */
interface Situation {
  key: string;
  twist_fr: string;
  goal: Record<SupportLang, string>;
  opener: Record<Level, string>;
  help: Record<SupportLang, string>;
}
interface Scenario {
  id: number;
  ai_role_fr: string;
  goal_es: string;
  opener: Record<Level, string>;
  title_fr: string;
  variants: Situation[];
  i18n: Record<string, { goal_es?: string }> | null;
}

const situationOf = (scenario: Scenario, key: string | null) => scenario.variants.find((v) => v.key === key) ?? null;
const goalOf = (scenario: Scenario, situation: Situation | null, lang: SupportLang) =>
  situation?.goal[lang] ?? (lang === 'es' ? null : scenario.i18n?.[lang]?.goal_es) ?? scenario.goal_es;
const turnFeature = (conv: Conversation): AiFeature => (conv.mission_id ? 'scenario_conversation' : 'conversation_turn');
/** Una conversación entera = UN uso de IA (el del primer turno); los turnos siguientes y el resumen no vuelven a cobrar. */
const conversationOp = (conv: Conversation) => requestId('conv', conv.id);

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  const isForm = (req.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data');
  if (isForm) return replyAudio(req, admin, userId);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params', 'JSON no válido');
  }
  switch (body.action) {
    case 'start': return start(admin, userId, body);
    case 'reply': {
      const conv = await loadConversation(admin, userId, body.conversation_id);
      if (conv instanceof Response) return conv;
      const text = sanitizeLearnerText(body.text);
      if (!text) {
        const tooLong = typeof body.text === 'string' && body.text.trim().length > CONVERSATION_MAX_CHARS;
        return fail(tooLong ? 'ai_input_too_large' : 'invalid_params', `Escribe entre 1 y ${CONVERSATION_MAX_CHARS} caracteres`);
      }
      return replyTurn(admin, userId, conv, text);
    }
    case 'finish': return finish(admin, userId, body);
    default: return fail('invalid_params', 'Acción no válida');
  }
});

async function loadConversation(admin: Admin, userId: string, id: unknown): Promise<Conversation | Response> {
  if (typeof id !== 'string' || !UUID.test(id)) return fail('invalid_params');
  const { data } = await admin.from('conversations').select('*').eq('id', id).eq('user_id', userId).maybeSingle();
  if (!data) return fail('not_found');
  return data as Conversation;
}

async function loadScenario(admin: Admin, id: number): Promise<Scenario | null> {
  const { data } = await admin.from('conversation_scenarios')
    .select('id, ai_role_fr, goal_es, opener, title_fr, variants, i18n').eq('id', id).maybeSingle();
  return (data as Scenario | null) ?? null;
}

// ------------------------------------------------------------- start (sin IA)
async function start(admin: Admin, userId: string, body: Record<string, unknown>) {
  const scenarioId = Number(body.scenario_id);
  const level = LEVELS.includes(body.level as Level) ? (body.level as Level) : null;
  const mode = body.mode === 'voice' ? 'voice' : body.mode === 'text' ? 'text' : null;
  if (!Number.isInteger(scenarioId) || scenarioId <= 0 || !level || !mode) return fail('invalid_params');
  const scenario = await loadScenario(admin, scenarioId);
  if (!scenario) return fail('not_found');

  // Conversación dentro de un escenario: solo si el alumno lo tiene empezado (el contexto es suyo)
  let missionId: number | null = null;
  if (Number.isInteger(Number(body.mission_id)) && Number(body.mission_id) > 0) {
    const { data: mp } = await admin.from('mission_progress').select('mission_id')
      .eq('user_id', userId).eq('mission_id', Number(body.mission_id)).maybeSingle();
    missionId = mp ? Number(body.mission_id) : null;
  }
  // No se abre una escena que no podrá continuar (IA apagada, circuito abierto o cupo agotado)
  const unavailable = await featureUnavailable(admin, userId, missionId ? 'scenario_conversation' : 'conversation_turn');
  if (unavailable) return gatewayFail(unavailable, 'La conversación con IA no está disponible ahora');
  // Abrir una conversación gastará un uso de IA en su primer turno: sin saldo no se abre (nada se cobra aquí)
  const noCredit = await creditsUnavailable(admin, userId, missionId ? 'scenario_conversation' : 'conversation_turn');
  if (noCredit) return gatewayFail(noCredit, 'Has utilizado tus usos de IA de hoy');

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin.from('conversations').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', since);
  if ((count ?? 0) >= MAX_NEW_PER_DAY) return fail('ai_daily_limit', 'Has alcanzado el límite diario de conversaciones');

  // Situación distinta de la última que practicó en este escenario (reserva, alergia, cuenta…)
  const { data: last } = await admin.from('conversations').select('variant')
    .eq('user_id', userId).eq('scenario_id', scenarioId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const options = scenario.variants.filter((v) => v.key !== (last as { variant?: string } | null)?.variant);
  const pool = options.length ? options : scenario.variants;
  // Una misión puede pedir una situación concreta (solo si existe en el escenario)
  const requested = typeof body.variant === 'string' ? scenario.variants.find((v) => v.key === body.variant) : undefined;
  const situation = requested ?? (pool.length ? pool[Math.floor(Math.random() * pool.length)] : null);
  const lang = await supportLanguage(admin, userId);

  const { data: conv, error } = await admin.from('conversations')
    .insert({ user_id: userId, scenario_id: scenarioId, level, mode, support_language: lang, variant: situation?.key ?? null, mission_id: missionId })
    .select('id').single();
  if (error || !conv) return fail('ai_failed');
  const opener = (situation ? pickOpener(situation.opener, level) : undefined) ?? pickOpener(scenario.opener, level);
  const help = situation?.help[lang] ?? null;
  await admin.from('conversation_messages').insert([
    { conversation_id: conv.id, role: 'assistant', content: opener },
    ...(help ? [{ conversation_id: conv.id, role: 'help', content: help }] : []),
  ]);
  return reply(200, {
    conversation_id: conv.id, opener, help, max_turns: CONVERSATION_MAX_TURNS,
    situation: situation ? { key: situation.key, goal: goalOf(scenario, situation, lang) } : null,
  });
}

// ------------------------------------------------------------- turno
async function replyTurn(admin: Admin, userId: string, conv: Conversation, text: string, transcript?: string) {
  if (conv.status !== 'active') return fail('invalid_params', 'Esta conversación ya terminó');
  if (conv.user_turns >= CONVERSATION_MAX_TURNS) return fail('invalid_params', 'Has llegado al final de la conversación: pide el resumen');

  const scenario = await loadScenario(admin, conv.scenario_id);
  if (!scenario) return fail('not_found');
  // Personalización acotada: nivel, objetivo y ≤ 3 puntos débiles (nunca el historial completo)
  const { data: ctx } = await admin.rpc('_learner_context', { p_user: userId });
  let contextNote = learnerContextNote(ctx as LearnerContext | null);
  // Escenario: decisiones, lo que el alumno ya dijo y el resumen previo (≤ 700 caracteres, nunca el historial entero)
  if (conv.mission_id) {
    const { data: note } = await admin.rpc('_scenario_context_note', { p_user: userId, p_mission: conv.mission_id });
    if (typeof note === 'string' && note) contextNote = `${contextNote}\n${note}`.trim();
  }
  const { data: history } = await admin.from('conversation_messages')
    .select('role, content').eq('conversation_id', conv.id).in('role', ['user', 'assistant'])
    .order('id', { ascending: false }).limit(16);
  const lines = (history ?? []).reverse().map((m: { role: string; content: string }) =>
    m.role === 'user' ? `Alumno: <alumno>${m.content}</alumno>` : `Personaje: ${m.content}`);

  const turn = conv.user_turns + 1;
  if (looksLikeInjection(text)) await logSecurityEvent(admin, userId, 'prompt_injection_suspected', { source: 'conversation' });
  const wantTip = !conv.tip_given && turn >= 3 && turn <= 5;
  const situation = situationOf(scenario, conv.variant);
  const instructions = conversationInstructions(
    conv.level, scenario.ai_role_fr, situation?.twist_fr ?? '—', goalOf(scenario, situation, conv.support_language), wantTip,
    conv.support_language, contextNote);
  const head = [`Nivel del alumno: ${conv.level}`, 'Conversación hasta ahora:'];
  const tail = ['Nuevo mensaje del alumno:', `<alumno>${text}</alumno>`];
  const build = (h: string[]) => [...head, ...h, ...tail].join('\n');
  const request = {
    instructions, input: build(lines), schemaName: 'conversation_turn', schema: conversationTurnSchema,
    safetyId: await anonymousId(userId),
  };

  let value;
  try {
    ({ value } = await runJson(gatewayDeps(admin),
      { userId, feature: turnFeature(conv), requestId: requestId('turn', conv.id, turn), inputSize: text.length, opKey: conversationOp(conv) },
      request,
      (d) => validateConversationTurn(d, wantTip),
      // Presupuesto de contexto de la configuración: solo los turnos recientes que quepan
      (c) => {
        const fixed = instructions.length + build([]).length;
        request.input = build(fitHistory(lines, fixed, c.max_context_chars).lines);
      }));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      return gatewayFail(new GatewayError('ai_in_progress', 3), 'Ya estamos respondiendo a este mensaje');
    }
    return gatewayFail(e, 'El personaje no ha podido responder');
  }

  const rows = [
    { conversation_id: conv.id, role: 'user', content: text },
    { conversation_id: conv.id, role: 'assistant', content: value.reply_fr },
  ];
  if (value.help) rows.push({ conversation_id: conv.id, role: 'help', content: value.help });
  if (value.tip) rows.push({ conversation_id: conv.id, role: 'tip', content: `${value.tip.text_es}\n${value.tip.example_fr}`.slice(0, 800) });
  await admin.from('conversation_messages').insert(rows);
  await admin.from('conversations').update({ user_turns: turn, tip_given: conv.tip_given || !!value.tip }).eq('id', conv.id);
  // XP fija del servidor (1 por turno, máx. 15 al día): la IA no decide nada de esto
  const { data: xp } = await admin.rpc('_add_daily_xp', { p_user: userId, p_source: 'conversation', p_points: 1, p_daily_cap: 15 });
  return reply(200, {
    reply_fr: value.reply_fr,
    help: value.help,
    tip: value.tip,
    transcript: transcript ?? null,
    user_turns: turn,
    max_turns: CONVERSATION_MAX_TURNS,
    xp: xp ?? 0,
  });
}

// ------------------------------------------------------------- turno por voz
async function replyAudio(req: Request, admin: Admin, userId: string) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('invalid_params', 'Se esperaba multipart/form-data');
  }
  if (form.get('action') !== 'reply_audio') return fail('invalid_params');
  const conv = await loadConversation(admin, userId, form.get('conversation_id'));
  if (conv instanceof Response) return conv;
  if (conv.status !== 'active') return fail('invalid_params', 'Esta conversación ya terminó');
  const audio = form.get('audio');
  if (!(audio instanceof File)) return fail('invalid_params');
  const check = checkAudio(audio);
  if (!check.ok) return fail(check.code, check.message);

  // Sin usos de IA no se transcribe: la respuesta del personaje no podría reservarse (la operación ya pagada sí continúa)
  const noCredit = await creditsUnavailable(admin, userId, turnFeature(conv), conversationOp(conv));
  if (noCredit) return gatewayFail(noCredit, 'Has utilizado tus usos de IA de hoy');

  let text = '';
  try {
    ({ text } = await runTranscription(gatewayDeps(admin),
      { userId, feature: 'speech_transcription', requestId: requestId('conv-stt', conv.id, conv.user_turns + 1), inputSize: audio.size },
      audio, audio.name || 'audio.m4a'));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      return gatewayFail(new GatewayError('ai_in_progress', 3), 'Ya estamos procesando esta grabación');
    }
    return gatewayFail(e, 'No se pudo transcribir la grabación');
  }
  const clean = sanitizeLearnerText(text.slice(0, CONVERSATION_MAX_CHARS));
  if (!clean) return reply(200, { empty: true, message: 'No se ha detectado voz. Acércate al micrófono e inténtalo otra vez.' });
  return replyTurn(admin, userId, conv, clean, clean);
}

// ------------------------------------------------------------- resumen
async function finish(admin: Admin, userId: string, body: Record<string, unknown>) {
  const conv = await loadConversation(admin, userId, body.conversation_id);
  if (conv instanceof Response) return conv;
  if (conv.summary) return reply(200, { summary: conv.summary, cached: true });
  if (conv.user_turns === 0) {
    await admin.from('conversations').update({ status: 'abandoned', finished_at: new Date().toISOString() }).eq('id', conv.id);
    return reply(200, { summary: null });
  }

  const scenario = await loadScenario(admin, conv.scenario_id);
  if (!scenario) return fail('not_found');
  const { data: msgs } = await admin.from('conversation_messages')
    .select('role, content').eq('conversation_id', conv.id).in('role', ['user', 'assistant']).order('id').limit(40);
  const lines = (msgs ?? []).map((m: { role: string; content: string }) =>
    m.role === 'user' ? `Alumno: <alumno>${m.content}</alumno>` : `Personaje: ${m.content}`);
  const concepts = await conceptKeys(admin);
  const head = `Escena: ${scenario.title_fr}\nNivel: ${conv.level}\n`;
  const instructions = conversationSummaryInstructions(
    conv.level, goalOf(scenario, situationOf(scenario, conv.variant), conv.support_language), conv.support_language);
  const request = {
    instructions, input: head + lines.join('\n'), schemaName: 'conversation_summary',
    schema: conversationSummarySchema([...concepts]), safetyId: await anonymousId(userId),
  };

  let summary;
  try {
    ({ value: summary } = await runJson(gatewayDeps(admin),
      { userId, feature: 'conversation_summary', requestId: requestId('summary', conv.id) },
      request,
      (d) => validateConversationSummary(d, concepts, conv.level),
      (c) => { request.input = head + fitHistory(lines, instructions.length + head.length, c.max_context_chars).lines.join('\n'); }));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      const { data: again } = await admin.from('conversations').select('summary').eq('id', conv.id).maybeSingle();
      if (again?.summary) return reply(200, { summary: again.summary, cached: true });
      return gatewayFail(new GatewayError('ai_in_progress', 3), 'Ya estamos preparando el resumen');
    }
    return gatewayFail(e, 'No se pudo preparar el resumen');
  }

  await admin.from('conversations')
    .update({ summary, status: 'finished', finished_at: new Date().toISOString() }).eq('id', conv.id);
  for (const err of summary.to_improve.filter((x) => x.concept)) {
    await admin.rpc('_record_learning', {
      p_user: userId, p_concept: err.concept, p_correct: false, p_source: 'conversation', p_error_type: err.error_type,
      p_sample: { wrong: err.original, right: err.correction, note: err.explanation_es },
    });
  }
  const { data: xp } = await admin.rpc('_add_daily_xp', { p_user: userId, p_source: 'conversation', p_points: 5, p_daily_cap: 15 });
  return reply(200, { summary, xp: xp ?? 0 });
}
