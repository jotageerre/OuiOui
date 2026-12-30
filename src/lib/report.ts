// Reportes de contenido (ejercicios, tarjetas, feedback de IA…)
import { t } from '@/i18n/core';
import { supabase } from './supabase';

export type ReportTarget = 'exercise' | 'card' | 'conversation' | 'writing_eval' | 'speaking_eval' | 'grammar_topic';
export type ReportReason = 'wrong_answer' | 'translation' | 'audio' | 'offensive' | 'unclear' | 'ai_error' | 'other';

export async function reportContent(type: ReportTarget, id: string, reason: ReportReason, comment?: string): Promise<void> {
  const { data, error } = await supabase.rpc('report_content', {
    p_target_type: type,
    p_target_id: id,
    p_reason: reason,
    p_comment: comment?.trim() ? comment.trim().slice(0, 300) : null,
  });
  if (!error && (data as { ok?: boolean } | null)?.ok !== false) return;
  if ((data as { error?: string } | null)?.error === 'RATE_LIMITED') throw new Error(t('errors.report.rateLimited'));
  if (!error) throw new Error(t('errors.report.failed'));
  if (error.message.includes('RATE_LIMITED')) throw new Error(t('errors.report.rateLimited'));
  if (error.message.includes('INVALID_REPORT')) throw new Error(t('errors.report.failed'));
  throw new Error(t('errors.report.failed'));
}
