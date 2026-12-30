// =====================================================================
// OuiOui · Edge Function: evaluate-expression   (NO DESPLEGADA: requiere autorización expresa)
//
// Evalúa con IA una descripción de imagen («Décris l'image») o una respuesta de opinión («À la une»):
//   POST { activity_id, attempt_id (uuid), text, modality: 'text'|'dictation'|'mixed', helps_used }
//
// Toda la lógica está en _shared/expression-handler.ts (probada con proveedores simulados); aquí solo se conectan las
// dependencias reales: sesión de Supabase, AI Gateway (función existente `evaluate_writing`: mismo cupo y créditos que
// Écrire, sin migración) y la capa común de errores. No guarda el texto del alumno.
// Feedback pedagógico de OuiOui: no es una certificación oficial.
// =====================================================================
import { gatewayDeps, gatewayFail } from '../_shared/ai/index.ts';
import { ACTIVITY_FACTS } from '../_shared/expression-content.generated.ts';
import { handleExpression } from '../_shared/expression-handler.ts';
import { adminClient, anonymousId, conceptKeys, requestUser, supportLanguage } from '../_shared/supabase.ts';
import { logSecurityEvent } from '../_shared/usage.ts';

Deno.serve((req) => {
  const admin = adminClient();
  return handleExpression(req, {
    facts: ACTIVITY_FACTS,
    gateway: gatewayDeps(admin),
    userId: (r) => requestUser(r, admin),
    concepts: () => conceptKeys(admin),
    lang: (u) => supportLanguage(admin, u),
    safetyId: (u) => anonymousId(u),
    security: (u, event, meta) => logSecurityEvent(admin, u, event, meta),
    recordError: async (u, e) => {
      await admin.rpc('_record_learning', {
        p_user: u, p_concept: e.concept, p_correct: false, p_source: 'writing', p_error_type: e.error_type,
        p_sample: { wrong: e.original, right: e.correction, note: e.explanation },
      });
    },
    award: async (u, attempt, unrelated) => {
      const { data, error } = await admin.rpc('award_expression_xp', { p_user: u, p_attempt: attempt, p_unrelated: unrelated });
      return error ? null : (data as { xp: number; new_achievements: unknown[] });
    },
    gatewayFail,
  });
});
