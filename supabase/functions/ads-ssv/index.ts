// =====================================================================
// OuiOui · Edge Function: ads-ssv   (PÚBLICA: se despliega con --no-verify-jwt; la llama Google AdMob, no la app)
//
// Callback de verificación del lado del servidor (SSV) de AdMob. SEGURIDAD:
//   · Solo GET. Lo ÚNICO que hace antes de cualquier acción es validar la firma ECDSA de Google con sus claves públicas oficiales
//     (_shared/admob-ssv.ts). Sin firma válida: 403 y nada más (no toca la base de datos).
//   · Con firma válida llama a UNA sola operación, _ai_ad_redeem, que comprueba sesión (nonce), seudónimo, ad unit, recompensa,
//     ventana de tiempo, tope diario y saldo máximo, y concede exactamente 1 crédito de forma idempotente por transaction_id.
//   · No hay ninguna otra operación privilegiada, no lee ni devuelve datos de usuarios, y la respuesta es solo {granted, reason}.
//   · Responde 200 a TODO callback con firma válida (concedido, duplicado o rechazado) para que Google no reintente sin fin.
// Configuración en AdMob → Aplicación → Verificación de recompensas: URL = https://<proyecto>.supabase.co/functions/v1/ads-ssv
// =====================================================================
import { googleKeyProvider, isFreshTimestamp, verifySsv } from '../_shared/admob-ssv.ts';
import { cors, reply } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keys = googleKeyProvider((url) => fetch(url));   // caché en memoria del isolate

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'GET') return reply(405, { error: 'method_not_allowed' });

  const verdict = await verifySsv(new URL(req.url).search, keys);
  if (!verdict.ok) {
    // Sin firma / sin parámetros (p. ej. la comprobación de la URL desde la consola de AdMob): 200 sin hacer nada.
    // Firma de una clave desconocida o falsa: 403. En ningún caso se toca la base de datos.
    const harmless = verdict.reason === 'malformed' || verdict.reason === 'missing_params';
    return reply(harmless ? 200 : 403, { granted: false, reason: verdict.reason });
  }
  const p = verdict.params;
  // Callback antiguo (repetición de uno capturado): Google reintenta solo 5 veces a 1 s. Además la transacción ya solo concede una vez
  if (!isFreshTimestamp(p.timestamp)) return reply(200, { granted: false, reason: 'stale' });
  // El nonce es un uuid emitido por ads-prepare; cualquier otra cosa no es de OuiOui
  if (!UUID.test(p.customData)) return reply(200, { granted: false, reason: 'unknown_session' });

  const admin = adminClient();
  const { data, error } = await admin.rpc('_ai_ad_redeem', {
    p_session: p.customData, p_user_ref: p.userId, p_ad_unit: p.adUnit, p_transaction_id: p.transactionId, p_reward_amount: Math.trunc(p.rewardAmount),
  });
  // Error transitorio de la base de datos: 503 para que Google reintente más tarde (el canje es idempotente)
  if (error || !data) return reply(503, { granted: false, reason: 'temporarily_unavailable' });
  const r = data as { granted?: boolean; duplicate?: boolean; reason?: string };
  return reply(200, { granted: r.granted === true, duplicate: r.duplicate === true, reason: r.reason ?? null });
});
