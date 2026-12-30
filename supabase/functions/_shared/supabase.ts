// Cliente de servicio (service_role, solo en el servidor) y usuario de la petición
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { SupportLang } from './pedagogy.ts';

export type Admin = SupabaseClient;

export function adminClient(): Admin {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Devuelve el id del usuario del token Bearer, o null si no hay sesión válida. */
export async function requestUser(req: Request, admin: Admin): Promise<string | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

/** Identificador anónimo y estable para xAI (safety_identifier): nunca el email ni el id real. */
export async function anonymousId(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ouioui:${userId}`));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/** Conceptos válidos (lista cerrada) para clasificar errores. */
export async function conceptKeys(admin: Admin): Promise<Set<string>> {
  const { data } = await admin.from('learning_concepts').select('key');
  return new Set((data ?? []).map((r: { key: string }) => r.key));
}

/** Lengua de apoyo del alumno para el feedback de la IA: 'es' (por defecto) o 'en'. */
export async function supportLanguage(admin: Admin, userId: string): Promise<SupportLang> {
  const { data } = await admin.from('profiles').select('interface_language').eq('id', userId).maybeSingle();
  return (data as { interface_language?: string } | null)?.interface_language === 'en' ? 'en' : 'es';
}
