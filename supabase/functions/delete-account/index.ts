// =====================================================================
// OuiOui · Edge Function: delete-account
//
// Borra la cuenta del usuario que llama: { password, confirm: 'ELIMINAR' }.
//  1. Exige sesión válida (JWT) y la palabra de confirmación.
//  2. Vuelve a comprobar la contraseña (con la clave pública, como un login normal):
//     un móvil desbloqueado con la sesión abierta no basta para borrar la cuenta.
//  3. Máximo 5 intentos fallidos por hora.
//  4. Borra el usuario de Supabase Auth con la clave de servicio (solo en el servidor);
//     el resto de datos se borra en cascada (perfil, progreso, SRS, textos, conversaciones…).
// El registro de seguridad no guarda la contraseña ni el email.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import { fail, preflight, reply } from '../_shared/http.ts';
import { adminClient, requestUser } from '../_shared/supabase.ts';

const MAX_FAILED_PER_HOUR = 5;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let body: { password?: unknown; confirm?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params');
  }
  if (body.confirm !== 'ELIMINAR') return fail('invalid_params', 'Falta la confirmación');
  if (typeof body.password !== 'string' || body.password.length < 6 || body.password.length > 200) return fail('invalid_params');

  const since = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await admin.from('security_events').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).eq('event', 'account_delete_bad_password').gte('created_at', since);
  if ((count ?? 0) >= MAX_FAILED_PER_HOUR) return fail('rate_limited', 'Demasiados intentos. Prueba más tarde.');

  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
  const email = userData?.user?.email;
  if (userError || !email) return fail('ai_failed');

  // Comprobación de contraseña con un cliente público y sin guardar sesión
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: pwError } = await anon.auth.signInWithPassword({ email, password: body.password });
  if (pwError) {
    await admin.rpc('_log_security_event', { p_user: userId, p_event: 'account_delete_bad_password', p_detail: null });
    return fail('forbidden', 'Contraseña incorrecta');
  }
  await anon.auth.signOut().catch(() => {});

  const { error: delError } = await admin.auth.admin.deleteUser(userId);
  if (delError) return fail('ai_failed', 'No se pudo eliminar la cuenta');

  // Evento anónimo: sin id ni email
  await admin.rpc('_log_security_event', { p_user: null, p_event: 'account_deleted', p_detail: null });
  return reply(200, { deleted: true });
});
