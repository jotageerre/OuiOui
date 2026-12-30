// Cableado real (Supabase + AI Gateway) del flujo «transcripción editable» de Parler. La lógica está en _shared/speaking-review.ts.
//   multipart  mode=transcribe  { prompt_id, node_id?, request_id, audio }  → borrador con la transcripción (0 usos de IA)
//   JSON       mode=evaluate    { draft_id, text }                           → evaluación del texto confirmado (1 uso)
// El flujo anterior (una sola llamada con el audio, sin `mode`) sigue funcionando para repetir/shadowing, el examen DELF
// cronometrado y las versiones antiguas de la app.
import { checkAudio } from '../_shared/audio.ts';
import { GatewayError, gatewayDeps, gatewayFail, requestId, runJson, runTranscription } from '../_shared/ai/index.ts';
import { fail, reply } from '../_shared/http.ts';
import { speakingInstructions } from '../_shared/pedagogy.ts';
import { speakingSchema } from '../_shared/schemas.ts';
import {
  type AttemptRow, type DraftRow, evaluateDraft, type PromptRow, ReviewError, type ReviewAi, type ReviewStore, transcribeDraft,
} from '../_shared/speaking-review.ts';
import { type Admin, anonymousId, conceptKeys, supportLanguage } from '../_shared/supabase.ts';
import { type Level, neutralizeTags, validateSpeakingEvaluation } from '../_shared/validation.ts';

const REQUEST_ID = /^[A-Za-z0-9_.-]{8,64}$/;
const DRAFT_TTL_DAYS = 14;

function store(admin: Admin): ReviewStore {
  const draftCols = 'id, user_id, prompt_id, node_id, request_id, transcript, edited_text, duration_s';
  return {
    async getPrompt(id) {
      const { data } = await admin.from('speaking_prompts')
        .select('id, slug, level, kind, prompt_fr, instruction_es, concept, node_id, i18n').eq('id', id).maybeSingle();
      return (data as PromptRow | null) ?? null;
    },
    async findDraftByRequest(userId, rid) {
      const { data } = await admin.from('speaking_drafts').select(draftCols).eq('user_id', userId).eq('request_id', rid).maybeSingle();
      return (data as DraftRow | null) ?? null;
    },
    async findDraft(userId, id) {
      const { data } = await admin.from('speaking_drafts').select(draftCols).eq('user_id', userId).eq('id', id).maybeSingle();
      return (data as DraftRow | null) ?? null;
    },
    async insertDraft(row) {
      const { data, error } = await admin.from('speaking_drafts').insert(row).select(draftCols).single();
      return error ? null : (data as DraftRow);
    },
    async saveEditedText(userId, id, text) {
      await admin.from('speaking_drafts').update({ edited_text: text }).eq('user_id', userId).eq('id', id);
    },
    async deleteDraft(userId, id) {
      await admin.from('speaking_drafts').delete().eq('user_id', userId).eq('id', id);
    },
    async purgeOldDrafts(userId) {
      const before = new Date(Date.now() - DRAFT_TTL_DAYS * 86400_000).toISOString();
      await admin.from('speaking_drafts').delete().eq('user_id', userId).lt('created_at', before);
    },
    async findAttemptByRequest(userId, rid) {
      const { data } = await admin.from('speaking_attempts').select('id, transcript, duration_s, evaluation')
        .eq('user_id', userId).eq('request_id', rid).maybeSingle();
      return (data as AttemptRow | null) ?? null;
    },
    async insertAttempt(row) {
      const { data, error } = await admin.from('speaking_attempts').insert(row).select('id').single();
      return error ? null : (data as { id: string });
    },
  };
}

function ai(admin: Admin): ReviewAi {
  const deps = gatewayDeps(admin);
  return {
    async transcribe(userId, rid, audio, filename) {
      const { text, duration } = await runTranscription(deps,
        { userId, feature: 'speech_transcription', requestId: requestId('stt', rid), inputSize: audio.size }, audio, filename);
      return { text, duration };
    },
    async evaluate(userId, prompt, text, rid) {
      const lang = await supportLanguage(admin, userId);
      const concepts = await conceptKeys(admin);
      // DELF (práctica): su propio cupo de funciones; el crédito diario es el mismo
      const { data: delfExam } = await admin.from('delf_exams').select('id').filter('parts->>speaking', 'eq', prompt.slug).limit(1).maybeSingle();
      const { value } = await runJson(deps,
        { userId, feature: delfExam ? 'delf_speaking' : 'evaluate_speaking', requestId: requestId('speak', rid), inputSize: text.length },
        {
          instructions: speakingInstructions(prompt.level as Level, lang),
          input: [
            `Nivel: ${prompt.level}`,
            `Consigna de OuiOui: ${prompt.prompt_fr}`,
            `Instrucción para el alumno: ${(lang === 'es' ? null : prompt.i18n?.[lang]?.instruction_es) ?? prompt.instruction_es}`,
            'La respuesta llega como TEXTO ya revisado por el alumno: evalúa solo la lengua escrita (gramática, léxico, tarea); no',
            'puedes juzgar pronunciación, acento ni fluidez.',
            '<alumno>',
            neutralizeTags(text),
            '</alumno>',
          ].join('\n'),
          schemaName: 'speaking_evaluation',
          schema: speakingSchema([...concepts]),
          safetyId: await anonymousId(userId),
        },
        (d) => validateSpeakingEvaluation(d, concepts));
      return value;
    },
    async finish(userId, prompt, attemptId, text, evaluation, nodeId) {
      const lang = await supportLanguage(admin, userId);
      const ev = evaluation as { errors: { concept?: string; error_type: string; original: string; correction: string; explanation_es: string }[] };
      for (const err of ev.errors.filter((x) => x.concept).slice(0, 6)) {
        await admin.rpc('_record_learning', {
          p_user: userId, p_concept: err.concept, p_correct: false, p_source: 'speaking', p_error_type: err.error_type,
          p_sample: { wrong: err.original, right: err.correction, note: err.explanation_es },
        });
      }
      if (prompt.concept && !ev.errors.some((e) => e.concept === prompt.concept)) {
        await admin.rpc('_record_learning', { p_user: userId, p_concept: prompt.concept, p_correct: true, p_source: 'speaking' });
      }
      const { data: xp } = await admin.rpc('_add_daily_xp', { p_user: userId, p_source: 'speaking', p_points: 2, p_daily_cap: 20 });
      let node: unknown = null;
      if (nodeId && nodeId === prompt.node_id) {
        const { data } = await admin.rpc('_complete_activity_node', { p_user: userId, p_node_id: nodeId, p_mastery: 70 });
        node = data;
      }
      const { data: structures } = await admin.rpc('_analyze_structures', { p_text: text, p_lang: lang });
      const { data: challengeXp } = await admin.rpc('_complete_daily_challenge', { p_user: userId, p_attempt_id: attemptId });
      const { data: badges } = await admin.rpc('_grant_new_achievements', { p_user: userId });
      return { xp, node, structures: structures ?? null, challenge_xp: challengeXp ?? 0, new_achievements: badges ?? [] };
    },
  };
}

function failure(e: unknown): Response {
  if (e instanceof ReviewError) return fail(e.code, e.message);
  return gatewayFail(e, e instanceof GatewayError ? undefined : 'No se pudo completar la operación');
}

export async function reviewTranscribe(admin: Admin, userId: string, form: FormData): Promise<Response> {
  const promptId = Number(form.get('prompt_id'));
  const nodeRaw = form.get('node_id');
  const audio = form.get('audio');
  const rawRid = form.get('request_id');
  if (!Number.isInteger(promptId) || promptId <= 0 || !(audio instanceof File) || typeof rawRid !== 'string' || !REQUEST_ID.test(rawRid)) {
    return fail('invalid_params');
  }
  const check = checkAudio(audio);
  if (!check.ok) return fail(check.code, check.message);
  try {
    const out = await transcribeDraft(store(admin), ai(admin), {
      userId, promptId, nodeId: nodeRaw ? Number(nodeRaw) : null, rid: rawRid, audio, filename: audio.name || 'audio.m4a',
    });
    return reply(200, out);
  } catch (e) {
    return failure(e);
  }
}

export async function reviewEvaluate(admin: Admin, userId: string, body: { draft_id?: unknown; text?: unknown }): Promise<Response> {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (typeof body.draft_id !== 'string' || !UUID.test(body.draft_id)) return fail('invalid_params');
  try {
    return reply(200, await evaluateDraft(store(admin), ai(admin), { userId, draftId: body.draft_id, text: body.text }));
  } catch (e) {
    return failure(e);
  }
}
