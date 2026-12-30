// =====================================================================
// OuiOui · Edge Function: ads-prepare   (REQUIERE sesión: verify_jwt activado)
//
// Paso 1 de un anuncio recompensado. La app pregunta si puede enseñar uno y el SERVIDOR decide: interruptor global, tope diario (3),
// saldo máximo de créditos extra (5) y ad unit configurada. Si procede, emite una sesión (nonce) que la app pasa a AdMob como
// customData, junto con un seudónimo (user_ref) como user_id de AdMob. Ni el email ni el id real del usuario viajan a Google.
// Esta función NO concede nada: el crédito solo lo concede ads-ssv cuando Google confirma el anuncio con su firma.
//   POST { platform: 'android' | 'ios' }  →  { ok: true, nonce, user_ref, ad_unit, ads_left } | { ok: false, reason }
// =====================================================================
import { fail, preflight, reply } from '../_shared/http.ts';
import { adminClient, requestUser } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return fail('method_not_allowed');

  const admin = adminClient();
  const userId = await requestUser(req, admin);
  if (!userId) return fail('unauthorized');

  let body: { platform?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('invalid_params');
  }
  if (body.platform !== 'android' && body.platform !== 'ios') return fail('invalid_params');

  // Seudónimo nuevo por sesión (solo se guarda si se crea una sesión; si se reutiliza una, vale el suyo): no enlaza sesiones entre sí
  const { data, error } = await admin.rpc('_ai_ad_prepare', {
    p_user: userId, p_platform: body.platform, p_user_ref: crypto.randomUUID().replace(/-/g, ''),
  });
  if (error || !data) return fail('ai_failed', 'No se pudo preparar el anuncio');
  return reply(200, data as Record<string, unknown>);
});
