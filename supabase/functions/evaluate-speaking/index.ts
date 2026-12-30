// =====================================================================
// OuiOui · Edge Function: evaluate-speaking
//
// Recibe una grabación (multipart: prompt_id, node_id?, request_id?, audio) y:
//   1. la transcribe (Whisper vía AI Gateway: speech_transcription; uso = segundos reales de audio);
//   2. 'repeat' / 'shadowing': compara palabra a palabra con la frase objetivo (sin IA);
//      'answer' / 'situation': la IA evalúa la TRANSCRIPCIÓN (evaluate_speaking, o delf_speaking en un examen).
// IMPORTANTE: la transcripción solo devuelve texto, sin análisis fonético: OuiOui NO puntúa la pronunciación.
// La grabación no se guarda: solo la transcripción y el feedback.
// Idempotencia: la app manda un request_id por grabación; si ya se procesó, se devuelve el mismo intento (no se
// vuelve a transcribir ni a cobrar). Si la IA no está disponible, la app conserva la grabación para reenviarla.
// =====================================================================
import { checkAudio } from '../_shared/audio.ts';
import {
  type AiFeature, creditsUnavailable, GatewayError, gatewayDeps, gatewayFail, requestId, runJson, runTranscription,
} from '../_shared/ai/index.ts';
import { wordMatch } from '../_shared/french.ts';
import { fail, preflight, reply } from '../_shared/http.ts';
import { speakingInstructions } from '../_shared/pedagogy.ts';
import { speakingSchema } from '../_shared/schemas.ts';
import { adminClient, anonymousId, conceptKeys, requestUser, supportLanguage } from '../_shared/supabase.ts';
import { validateSpeakingEvaluation, type Level, neutralizeTags } from '../_shared/validation.ts';
import { reviewEvaluate, reviewTranscribe } from './review.ts';

const REQUEST_ID = /^[A-Za-z0-9_.-]{8,64}$/;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  // Flujo con transcripción editable: JSON {draft_id, text} = evaluar el texto confirmado (1 uso);
  // multipart con mode=transcribe = solo transcribir (0 usos). Sin `mode`: flujo de una sola llamada (más abajo).
  if ((req.headers.get('content-type') ?? '').includes('application/json')) {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return fail('invalid_params');
    }
    return body.mode === 'evaluate' ? reviewEvaluate(admin, userId, body) : fail('invalid_params');
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('invalid_params', 'Se esperaba multipart/form-data');
  }
  if (form.get('mode') === 'transcribe') return reviewTranscribe(admin, userId, form);
  const promptId = Number(form.get('prompt_id'));
  const nodeIdRaw = form.get('node_id');
  const nodeId = nodeIdRaw ? Number(nodeIdRaw) : null;
  const audio = form.get('audio');
  const rawRid = form.get('request_id');
  const rid = typeof rawRid === 'string' && REQUEST_ID.test(rawRid) ? rawRid : crypto.randomUUID();
  if (!Number.isInteger(promptId) || promptId <= 0 || !(audio instanceof File)) return fail('invalid_params');
  const check = checkAudio(audio);
  if (!check.ok) return fail(check.code, check.message);

  // Reenvío de una grabación ya procesada: el mismo resultado, sin volver a llamar a la IA
  const { data: done } = await admin.from('speaking_attempts').select('id, transcript, duration_s, word_match, evaluation, status')
    .eq('user_id', userId).eq('request_id', rid).maybeSingle();
  if (done) {
    return reply(200, { attempt_id: done.id, transcript: done.transcript, duration: done.duration_s, match: null,
      evaluation: done.evaluation, pronunciation: null, xp: 0, node: null, structures: null, challenge_xp: 0, new_achievements: [],
      duplicate: true });
  }

  const { data: prompt } = await admin
    .from('speaking_prompts')
    .select('id, slug, level, kind, prompt_fr, instruction_es, target_text, hint_words, concept, node_id, i18n')
    .eq('id', promptId)
    .maybeSingle();
  if (!prompt) return fail('not_found');

  const level = prompt.level as Level;
  // Repetir y shadowing: comparación determinista con la frase (sin IA y sin puntuación fonética)
  const isRepeat = prompt.kind === 'repeat' || prompt.kind === 'shadowing';
  const lang = await supportLanguage(admin, userId);
  const deps = gatewayDeps(admin);

  // Una respuesta libre se evalúa con IA (gasta un uso diario compartido): sin saldo no se transcribe en balde.
  // La grabación sigue en el móvil para reenviarla mañana. Repetir/shadowing no usa IA para evaluar (coste 0).
  if (!isRepeat) {
    const noCredit = await creditsUnavailable(admin, userId, 'evaluate_speaking', requestId('speak', rid));
    if (noCredit) return gatewayFail(noCredit, 'Has utilizado tus usos de IA de hoy');
  }

  // 1. Transcripción
  let transcript = '';
  let duration: number | null = null;
  try {
    const keyterms = isRepeat ? [] : (prompt.hint_words as string[]);
    ({ text: transcript, duration } = await runTranscription(deps,
      { userId, feature: 'speech_transcription', requestId: requestId('stt', rid), inputSize: audio.size },
      audio, audio.name || 'audio.m4a', keyterms));
  } catch (e) {
    return gatewayFail(e, 'No se pudo transcribir la grabación');
  }

  if (!transcript) {
    return reply(200, { transcript: '', empty: true, message: 'No se ha detectado voz. Acércate al micrófono e inténtalo otra vez.' });
  }

  // 2a. Repetir: comparación determinista con la frase objetivo
  let match: ReturnType<typeof wordMatch> | null = null;
  let evaluation: Record<string, unknown> | null = null;
  let evaluationError: string | null = null;
  let status: 'transcribed' | 'evaluated' = 'transcribed';
  if (isRepeat && prompt.target_text) {
    match = wordMatch(prompt.target_text, transcript);
    if (prompt.concept) {
      await admin.rpc('_record_learning', { p_user: userId, p_concept: prompt.concept, p_correct: match.score >= 80, p_source: 'speaking',
        p_error_type: 'other', p_sample: match.score >= 80 ? null : { wrong: transcript, right: prompt.target_text, note: 'Frase repetida' } });
    }
  } else {
    // 2b. Respuesta libre: la IA evalúa la transcripción (si no hay cupo o falla, se guarda la transcripción igualmente)
    const { data: delfExam } = await admin.from('delf_exams').select('id').filter('parts->>speaking', 'eq', prompt.slug).limit(1).maybeSingle();
    const feature: AiFeature = delfExam ? 'delf_speaking' : 'evaluate_speaking';
    const concepts = await conceptKeys(admin);
    try {
      const { value } = await runJson(deps,
        { userId, feature, requestId: requestId('speak', rid), inputSize: transcript.length },
        {
          instructions: speakingInstructions(level, lang),
          input: [
            `Nivel: ${level}`,
            `Consigna de OuiOui: ${prompt.prompt_fr}`,
            `Instrucción para el alumno: ${(lang === 'es' ? null : prompt.i18n?.[lang]?.instruction_es) ?? prompt.instruction_es}`,
            '<alumno>',
            neutralizeTags(transcript),
            '</alumno>',
          ].join('\n'),
          schemaName: 'speaking_evaluation',
          schema: speakingSchema([...concepts]),
          safetyId: await anonymousId(userId),
        },
        (d) => validateSpeakingEvaluation(d, concepts));
      evaluation = value as unknown as Record<string, unknown>;
      status = 'evaluated';
      for (const err of value.errors.filter((x) => x.concept).slice(0, 6)) {
        await admin.rpc('_record_learning', {
          p_user: userId, p_concept: err.concept, p_correct: false, p_source: 'speaking', p_error_type: err.error_type,
          p_sample: { wrong: err.original, right: err.correction, note: err.explanation_es },
        });
      }
      if (prompt.concept && !value.errors.some((e) => e.concept === prompt.concept)) {
        await admin.rpc('_record_learning', { p_user: userId, p_concept: prompt.concept, p_correct: true, p_source: 'speaking' });
      }
    } catch (e) {
      evaluationError = e instanceof GatewayError ? e.code : 'ai_failed';
    }
  }

  const { data: attempt, error } = await admin
    .from('speaking_attempts')
    .insert({
      user_id: userId, prompt_id: promptId, node_id: nodeId && nodeId === prompt.node_id ? nodeId : null, request_id: rid,
      transcript: transcript.slice(0, 2000), duration_s: duration, word_match: match?.score ?? null, evaluation, status,
    })
    .select('id')
    .single();
  if (error) {
    // Dos envíos simultáneos de la misma grabación: se devuelve el que se guardó
    const { data: other } = await admin.from('speaking_attempts').select('id, transcript, duration_s, evaluation')
      .eq('user_id', userId).eq('request_id', rid).maybeSingle();
    if (other) return reply(200, { attempt_id: other.id, transcript: other.transcript, duration: other.duration_s, evaluation: other.evaluation, duplicate: true });
    return fail('ai_failed', 'No se pudo guardar el intento');
  }

  const { data: xp } = await admin.rpc('_add_daily_xp', { p_user: userId, p_source: 'speaking', p_points: 2, p_daily_cap: 20 });
  let node: unknown = null;
  if (nodeId && nodeId === prompt.node_id) {
    const { data } = await admin.rpc('_complete_activity_node', { p_user: userId, p_node_id: nodeId, p_mastery: 70 });
    node = data;
  }
  // Estructuras de la respuesta (sin IA; repetir una frase no es producción propia). Las evidencias y los
  // errores de estructura ya los ha registrado el trigger de speaking_attempts: aquí solo se muestran.
  let structures: unknown = null;
  if (!isRepeat) {
    const { data } = await admin.rpc('_analyze_structures', { p_text: transcript, p_lang: lang });
    structures = data ?? null;
  }
  // Défi du jour (XP una vez al día) y logros de aprendizaje
  const { data: challengeXp } = await admin.rpc('_complete_daily_challenge', { p_user: userId, p_attempt_id: attempt.id });
  const { data: badges } = await admin.rpc('_grant_new_achievements', { p_user: userId });

  return reply(200, {
    attempt_id: attempt.id,
    transcript,
    duration,
    match,              // solo en 'repeat': coincidencia de palabras (no pronunciación)
    evaluation,         // solo en respuestas libres: calidad lingüística y tarea
    evaluation_error: evaluationError, // por qué no hay evaluación (cupo, IA ocupada…): la transcripción sí se guardó
    pronunciation: null, // la API usada no ofrece análisis fonético
    xp,
    node,
    structures,          // { used, issues } detectados en la transcripción
    challenge_xp: challengeXp ?? 0,
    new_achievements: badges ?? [],
  });
});
