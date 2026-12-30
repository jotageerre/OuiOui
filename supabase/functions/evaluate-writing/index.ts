// =====================================================================
// OuiOui · Edge Function: evaluate-writing
//
// Evalúa con IA un texto ya guardado con submit_writing(): { submission_id }.
// · Solo el dueño puede evaluarlo; si ya tiene evaluación, se devuelve (caché).
// · El texto se guardó ANTES de llamar a la IA: si la IA no está disponible no se pierde y se puede reintentar.
// · Pasa por el AI Gateway (_shared/ai): cupo, presupuesto, modelo del servidor e idempotencia
//   (request_id = submission_id: dos «Corregir» seguidos = una sola llamada, un resultado, unas evidencias).
// · DELF (Production écrite): misma corrección con cupo propio (delf_writing) para no quedarse sin ella en un examen.
// · Modo carnet { notebook_correction_id }: corrige una nota de Mon carnet con el MISMO motor (carnet_correction).
//   El resultado va a notebook_corrections y NO genera evidencias, errores ni logros.
// Feedback pedagógico de OuiOui: no es una certificación oficial.
// =====================================================================
import { type AiFeature, GatewayError, gatewayDeps, gatewayFail, requestId, runJson } from '../_shared/ai/index.ts';
import { fail, preflight, reply } from '../_shared/http.ts';
import { writingInstructions } from '../_shared/pedagogy.ts';
import { writingSchema } from '../_shared/schemas.ts';
import { adminClient, anonymousId, conceptKeys, requestUser, supportLanguage } from '../_shared/supabase.ts';
import { logSecurityEvent } from '../_shared/usage.ts';
import { validateWritingEvaluation, type Level, looksLikeInjection, neutralizeTags, LEVELS } from '../_shared/validation.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let body: { submission_id?: unknown; notebook_correction_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params');
  }
  if (typeof body.notebook_correction_id === 'string') {
    return UUID.test(body.notebook_correction_id) ? evaluateCarnet(admin, userId, body.notebook_correction_id) : fail('invalid_params');
  }
  const submissionId = typeof body.submission_id === 'string' && UUID.test(body.submission_id) ? body.submission_id : null;
  if (!submissionId) return fail('invalid_params');

  const { data: sub } = await admin
    .from('writing_submissions')
    .select('id, user_id, text, level, word_count, status, prompt_id, writing_prompts(title, task_fr, task_es, objectives, min_words, max_words, text_type, concept, i18n)')
    .eq('id', submissionId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!sub) return fail('not_found');

  const cached = await existingEvaluation(admin, submissionId);
  if (cached) return cached;

  // ¿Es la Production écrite de un examen DELF? → su propio cupo
  const { data: delf } = await admin.from('delf_attempts').select('id').eq('user_id', userId)
    .filter('parts->writing->>submission_id', 'eq', submissionId).limit(1).maybeSingle();
  const feature: AiFeature = delf ? 'delf_writing' : 'evaluate_writing';

  const prompt = (Array.isArray(sub.writing_prompts) ? sub.writing_prompts[0] : sub.writing_prompts) as {
    title: string; task_fr: string; task_es: string; objectives: string[]; min_words: number; max_words: number; text_type: string;
    concept: string | null; i18n: Record<string, { task_es?: string; objectives?: string[] }> | null;
  };
  // Feedback en la lengua de apoyo del alumno; la consigna, en esa misma lengua
  const lang = await supportLanguage(admin, userId);
  const tr = lang === 'es' ? null : prompt.i18n?.[lang];
  const level = sub.level as Level;
  const concepts = await conceptKeys(admin);
  const input = [
    `Nivel: ${level}`,
    `Tipo de texto: ${prompt.text_type}`,
    `Consigna (FR): ${prompt.task_fr}`,
    `Consigna (${lang.toUpperCase()}): ${tr?.task_es ?? prompt.task_es}`,
    `Objetivos: ${(tr?.objectives ?? prompt.objectives).join(' | ')}`,
    `Extensión pedida: ${prompt.min_words}–${prompt.max_words} palabras (escribió ${sub.word_count}).`,
    '<alumno>',
    neutralizeTags(sub.text),
    '</alumno>',
  ].join('\n');
  if (looksLikeInjection(sub.text)) await logSecurityEvent(admin, userId, 'prompt_injection_suspected', { source: 'writing' });

  let ev;
  let model: string;
  try {
    ({ value: ev, model } = await runJson(gatewayDeps(admin),
      { userId, feature, requestId: requestId('writing', submissionId), inputSize: sub.text.length },
      { instructions: writingInstructions(level, lang), input, schemaName: 'writing_evaluation', schema: writingSchema([...concepts]),
        safetyId: await anonymousId(userId) },
      (d) => validateWritingEvaluation(d, concepts)));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      // Doble toque: la primera petición ya está (o estaba) corrigiendo; si terminó, se devuelve su resultado
      const again = await existingEvaluation(admin, submissionId);
      if (again) return again;
      return gatewayFail(e, 'Ya estamos corrigiendo este texto');
    }
    // El texto sigue guardado: la app ofrece reintentar más tarde
    const status = e instanceof GatewayError && e.code === 'not_configured' ? 'ai_unavailable' : 'failed';
    await admin.from('writing_submissions').update({ status }).eq('id', submissionId).neq('status', 'evaluated');
    return gatewayFail(e, 'No se pudo evaluar el texto');
  }

  // Estructuras del texto (sin IA): se guardan con la corrección para mostrarlas siempre igual
  const { data: structures } = await admin.rpc('_analyze_structures', { p_text: sub.text, p_lang: lang });
  const row = {
    submission_id: submissionId, user_id: userId, overall_score: ev.overall_score, task_completion: ev.task_completion,
    grammar: ev.grammar, vocabulary: ev.vocabulary, coherence: ev.coherence, orthography: ev.orthography, model,
    result: {
      level_feedback: ev.level_feedback, strengths: ev.strengths, errors: ev.errors, corrected_text: ev.corrected_text,
      natural_version: ev.natural_version, priority_tips: ev.priority_tips, next_exercise: ev.next_exercise,
      support_language: lang,
      structures: structures ?? { used: [], issues: [] },
    },
  };
  const { error: insertError } = await admin.from('writing_evaluations').insert(row);
  if (insertError) {
    // Otra petición guardó la evaluación a la vez: se devuelve esa (sin duplicar evidencias)
    const again = await existingEvaluation(admin, submissionId);
    if (again) return again;
    await admin.from('writing_submissions').update({ status: 'failed' }).eq('id', submissionId);
    return fail('ai_failed', 'No se pudo guardar la corrección');
  }
  await admin.from('writing_submissions').update({ status: 'evaluated' }).eq('id', submissionId);

  // Aprendizaje adaptativo: cada error alimenta la capa común de errores y dominio
  for (const err of ev.errors.filter((x) => x.concept).slice(0, 10)) {
    await admin.rpc('_record_learning', {
      p_user: userId, p_concept: err.concept, p_correct: false, p_source: 'writing', p_error_type: err.error_type,
      p_sample: { wrong: err.original, right: err.correction, note: err.explanation_es },
    });
  }
  // El concepto de la consigna sin errores cuenta como acierto
  if (prompt.concept && !ev.errors.some((e) => e.concept === prompt.concept)) {
    await admin.rpc('_record_learning', { p_user: userId, p_concept: prompt.concept, p_correct: true, p_source: 'writing' });
  }
  const { data: badges } = await admin.rpc('_grant_new_achievements', { p_user: userId });
  return reply(200, { evaluation: { ...row, created_at: new Date().toISOString() }, cached: false, new_achievements: badges ?? [] });
});

async function existingEvaluation(admin: ReturnType<typeof adminClient>, submissionId: string): Promise<Response | null> {
  const { data } = await admin.from('writing_evaluations').select('*').eq('submission_id', submissionId).maybeSingle();
  return data ? reply(200, { evaluation: data, cached: true, new_achievements: [] }) : null;
}

/** Mon carnet: corrige una nota libre con el motor de Écrire y guarda Original / Suggestion / Explication. */
async function evaluateCarnet(admin: ReturnType<typeof adminClient>, userId: string, id: string): Promise<Response> {
  const select = 'id, user_id, original_text, status, suggestion, errors, feedback';
  const { data: c } = await admin.from('notebook_corrections').select(select).eq('id', id).eq('user_id', userId).maybeSingle();
  if (!c) return fail('not_found');
  if (c.status === 'evaluated') return reply(200, { correction: c, cached: true });

  const { data: profile } = await admin.from('profiles').select('current_level').eq('id', userId).maybeSingle();
  const level = (LEVELS.includes(profile?.current_level) ? profile!.current_level : 'A2') as Level;
  const lang = await supportLanguage(admin, userId);
  const concepts = await conceptKeys(admin);
  const text = c.original_text as string;
  const input = [
    `Nivel: ${level}`,
    'Tipo de texto: nota personal del cuaderno del alumno (una frase o un párrafo breve)',
    'Consigna (FR): Corrige cette phrase ou cette note en respectant ce que l\'élève veut dire.',
    'Consigna: no hay tarea ni extensión pedida; puntúa la corrección lingüística y deja task_completion en 100 si se entiende.',
    '<alumno>',
    neutralizeTags(text),
    '</alumno>',
  ].join('\n');
  if (looksLikeInjection(text)) await logSecurityEvent(admin, userId, 'prompt_injection_suspected', { source: 'carnet' });

  let ev;
  let model: string;
  try {
    ({ value: ev, model } = await runJson(gatewayDeps(admin),
      { userId, feature: 'carnet_correction', requestId: requestId('carnet', id), inputSize: text.length },
      { instructions: writingInstructions(level, lang), input, schemaName: 'writing_evaluation', schema: writingSchema([...concepts]),
        safetyId: await anonymousId(userId) },
      (d) => validateWritingEvaluation(d, concepts)));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      const { data: again } = await admin.from('notebook_corrections').select(select).eq('id', id).eq('user_id', userId).maybeSingle();
      if (again?.status === 'evaluated') return reply(200, { correction: again, cached: true });
      return gatewayFail(e, 'Ya estamos corrigiendo esta nota');
    }
    await admin.from('notebook_corrections').update({ status: 'failed' }).eq('id', id).eq('user_id', userId).neq('status', 'evaluated');
    return gatewayFail(e, 'No se pudo corregir la nota');
  }
  const row = {
    status: 'evaluated', suggestion: ev.corrected_text.slice(0, 2000), errors: ev.errors.slice(0, 10), model,
    feedback: (ev.priority_tips[0] ?? ev.level_feedback ?? '').slice(0, 600) || null,
  };
  const { data: saved, error } = await admin.from('notebook_corrections').update(row).eq('id', id).eq('user_id', userId)
    .select(select).single();
  if (error) return fail('ai_failed', 'No se pudo guardar la corrección');
  return reply(200, { correction: saved, cached: false });
}
