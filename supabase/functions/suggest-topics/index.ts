// =====================================================================
// OuiOui · Edge Function: suggest-topics
//
// Genera (con IA, vía AI Gateway) sugerencias de temas de vocabulario para la unidad actual
// del alumno y las CACHEA por nivel + unidad durante 14 días. No contiene
// datos personales: la caché la comparten todos los alumnos de esa unidad.
// La app solo la llama si get_topic_suggestions() indica ai_fresh = false.
// =====================================================================
import { gatewayDeps, gatewayFail, requestId, runJson } from '../_shared/ai/index.ts';
import { fail, preflight, reply } from '../_shared/http.ts';
import { suggestionsInstructions } from '../_shared/pedagogy.ts';
import { suggestionsSchema } from '../_shared/schemas.ts';
import { adminClient, anonymousId, requestUser } from '../_shared/supabase.ts';
import { LEVELS, validateSuggestions, type Level } from '../_shared/validation.ts';

const FRESH_MS = 14 * 24 * 3600 * 1000;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let body: { level?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params');
  }
  const level = LEVELS.includes(body.level as Level) ? (body.level as Level) : null;
  if (!level) return fail('invalid_params', 'Nivel no válido');

  const { data: unit } = await admin.rpc('_current_unit', { p_user: userId, p_level: level });
  const unitInfo = unit as { slug: string; title: string } | null;
  if (!unitInfo) return fail('not_found', 'Sin unidad actual');

  // Caché compartida por nivel + unidad
  const { data: cached } = await admin
    .from('ai_topic_suggestions')
    .select('suggestions, created_at')
    .eq('level', level)
    .eq('context_key', unitInfo.slug)
    .maybeSingle();
  // Las sugerencias son bilingües (label_es + label_en); una caché antigua solo en español se regenera
  const bilingual = Array.isArray(cached?.suggestions) && cached.suggestions.every((s: { label_en?: string }) => !!s.label_en);
  if (cached && bilingual && Date.now() - new Date(cached.created_at).getTime() < FRESH_MS) {
    return reply(200, { suggestions: cached.suggestions, cached: true });
  }

  // AI Gateway (topic_suggestion): una generación por nivel + unidad y día por alumno
  const day = new Date().toISOString().slice(0, 10);
  let suggestions;
  let model: string;
  try {
    ({ value: suggestions, model } = await runJson(gatewayDeps(admin),
      { userId, feature: 'topic_suggestion', requestId: requestId('topics', level, unitInfo.slug, day) },
      { instructions: suggestionsInstructions(level), input: `Nivel: ${level}\nUnidad actual del curso: "${unitInfo.title}"`,
        schemaName: 'topic_suggestions', schema: suggestionsSchema, safetyId: await anonymousId(userId) },
      (d) => validateSuggestions(d)));
  } catch (e) {
    return gatewayFail(e);
  }
  await admin.from('ai_topic_suggestions').upsert(
    { level, context_key: unitInfo.slug, suggestions, model, created_at: new Date().toISOString() },
    { onConflict: 'level,context_key' },
  );
  return reply(200, { suggestions, cached: false });
});
