// =====================================================================
// OuiOui · Edge Function: generate-practice ("Pratiquer plus")
//
// Genera un LOTE de 6–10 ejercicios nuevos para un tema de gramática cuando
// al alumno le quedan pocos sin ver: { topic_id }.
// · Si quedan ≥ 4 ejercicios no vistos, no llama a la IA (se usan los existentes).
// · Vía AI Gateway (practice_generation): cupo, presupuesto y modelo del servidor; un lote por tema y hora.
// · Los ejercicios se validan y se guardan como 'generated' (fuente 'ai') para
//   reutilizarse con todos los alumnos; nunca se usan en los nodos de la ruta.
// =====================================================================
import { GatewayError, gatewayDeps, gatewayFail, requestId, runJson } from '../_shared/ai/index.ts';
import { fail, preflight, reply } from '../_shared/http.ts';
import { practiceInstructions } from '../_shared/pedagogy.ts';
import { practiceSchema } from '../_shared/schemas.ts';
import { adminClient, anonymousId, requestUser, supportLanguage } from '../_shared/supabase.ts';
import { validatePracticeBatch, type Level } from '../_shared/validation.ts';

const ENOUGH_UNSEEN = 4;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let body: { topic_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params');
  }
  const topicId = Number(body.topic_id);
  if (!Number.isInteger(topicId) || topicId <= 0) return fail('invalid_params');

  const { data: topic } = await admin
    .from('grammar_topics')
    .select('id, slug, level, title, summary, rule, examples')
    .eq('id', topicId)
    .maybeSingle();
  if (!topic) return fail('not_found');

  // ¿Hace falta generar? Ejercicios del tema que el alumno no ha visto en 14 días
  const { data: all } = await admin
    .from('exercises')
    .select('id, prompt, content, i18n')
    .eq('grammar_topic_id', topicId)
    .in('status', ['approved', 'generated']);
  // Solo cuentan los ejercicios que existen en la lengua de apoyo del alumno (no se mezclan ES y EN)
  const lang = await supportLanguage(admin, userId);
  const usable = (all ?? []).filter((e: { i18n: Record<string, unknown> | null }) => lang === 'es' || !!e.i18n?.[lang]);
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
  const { data: seen } = await admin
    .from('exercise_attempts')
    .select('exercise_id')
    .eq('user_id', userId)
    .gte('created_at', since)
    .in('exercise_id', usable.map((e: { id: number }) => e.id));
  const seenIds = new Set((seen ?? []).map((s: { exercise_id: number }) => s.exercise_id));
  const unseen = usable.filter((e: { id: number }) => !seenIds.has(e.id)).length;
  if (unseen >= ENOUGH_UNSEEN) return reply(200, { generated: 0, unseen, reason: 'enough' });

  const { data: conceptRow } = await admin.from('learning_concepts').select('key').eq('topic_slug', topic.slug).limit(1).maybeSingle();
  const level = topic.level as Level;
  const sampleSentences = (all ?? [])
    .map((e: { content: { sentence?: string; source?: string } }) => e.content?.sentence ?? e.content?.source)
    .filter((s): s is string => !!s)
    .slice(0, 12);
  const input = [
    `Nivel: ${level}`,
    `Tema: ${topic.title}`,
    `Resumen: ${topic.summary}`,
    `Regla: ${topic.rule}`,
    `Ejemplos ya usados (no los repitas): ${sampleSentences.join(' | ')}`,
  ].join('\n');

  // Idempotencia: como mucho un lote por tema y hora (dos toques seguidos no generan dos lotes)
  const hour = new Date().toISOString().slice(0, 13);
  let batchRows;
  let model: string;
  try {
    ({ value: batchRows, model } = await runJson(gatewayDeps(admin),
      { userId, feature: 'practice_generation', requestId: requestId('practice', topicId, hour) },
      { instructions: practiceInstructions(level), input, schemaName: 'practice_batch', schema: practiceSchema, safetyId: await anonymousId(userId) },
      (d) => validatePracticeBatch(d, 4)));
  } catch (e) {
    if (e instanceof GatewayError && (e.code === 'ai_duplicate' || e.code === 'ai_in_progress')) {
      return reply(200, { generated: 0, unseen, reason: 'recent' });
    }
    return gatewayFail(e, 'No se pudieron generar ejercicios válidos');
  }
  const batch = crypto.randomUUID().slice(0, 8);
  const rows = batchRows.map((ex, i) => ({
    slug: `ai-${topic.slug}-${batch}-${i + 1}`,
    node_id: null,
    grammar_topic_id: topicId,
    type: ex.type,
    level,
    skill: ex.type === 'TRANSLATION_ES_FR' ? 'translation' : 'grammar',
    prompt: ex.prompt,
    instructions: ex.instructions,
    content: ex.content,
    options: ex.options,
    answer: ex.answer,
    accepted_answers: ex.accepted,
    explanation: ex.explanation,
    i18n: ex.i18n,
    difficulty: ex.difficulty,
    status: 'generated',
    source: 'ai',
    concept: conceptRow?.key ?? null,
    metadata: { model, batch },
  }));
  const { error } = await admin.from('exercises').insert(rows);
  if (error) return fail('ai_failed', 'No se pudieron guardar los ejercicios');
  return reply(200, { generated: rows.length, unseen: unseen + rows.length });
});
