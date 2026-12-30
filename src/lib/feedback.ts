// Envío de reportes de testers. Va a la RPC `submit_tester_feedback` (RLS, límite diario). Si el servidor aún no la tiene
// (migración no aplicada), no hay red o se agota el límite, devuelve el motivo para que la pantalla ofrezca el correo de reserva.
import { cleanComment, type FeedbackCategory, type FeedbackMeta } from './feedback-core';
import { supabase } from './supabase';

export type FeedbackResult = { ok: true } | { ok: false; reason: 'rate_limited' | 'unavailable' };

export async function submitFeedback(category: FeedbackCategory, comment: string, m: FeedbackMeta): Promise<FeedbackResult> {
  try {
    const { data, error } = await supabase.rpc('submit_tester_feedback', {
      p_category: category, p_screen: m.screen, p_item_id: m.itemId, p_level: m.level,
      p_comment: cleanComment(comment) || null, p_app_version: m.appVersion, p_platform: m.platform, p_os_version: m.osVersion,
    });
    const d = data as { ok?: boolean; error?: string } | null;
    if (error) return { ok: false, reason: 'unavailable' };
    if (d?.error === 'RATE_LIMITED') return { ok: false, reason: 'rate_limited' };
    return d?.ok ? { ok: true } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
