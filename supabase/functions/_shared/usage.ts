// Eventos de seguridad (solo metadatos: tipo, contadores; nunca textos, audio ni claves).
// El uso de IA, las cuotas y el coste ya no se registran aquí: los gestiona el AI Gateway (_shared/ai) en
// ai_usage_events. La tabla antigua ai_generations queda como histórico hasta su retención.
import type { Admin } from './supabase.ts';

export async function logSecurityEvent(admin: Admin, userId: string | null, event: string, detail: Record<string, unknown> | null = null) {
  await admin.rpc('_log_security_event', { p_user: userId, p_event: event, p_detail: detail });
}
