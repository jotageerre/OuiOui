// Verificación del lado del servidor (SSV) de AdMob: valida la firma ECDSA (P-256 / SHA-256) del callback con las claves públicas OFICIALES
// de Google (https://www.gstatic.com/admob/reward/verifier-keys.json). Lógica pura (WebCrypto): se prueba con node --test y claves propias.
//
// Formato de Google: GET <callback>?ad_network=…&ad_unit=…&custom_data=…&reward_amount=…&reward_item=…&timestamp=…&transaction_id=…
//                                  &user_id=…&signature=<base64url DER>&key_id=<número>
// El contenido firmado es el query string EXACTO (con su percent-encoding) desde el principio hasta antes de «&signature=».
// `signature` y `key_id` van siempre los dos últimos y en ese orden; cualquier otra forma se rechaza.

export const GOOGLE_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

export interface SsvKey { keyId: string; base64: string }
export interface SsvParams {
  adUnit: string; customData: string; userId: string; transactionId: string; rewardAmount: number; rewardItem: string; timestamp: string; adNetwork: string;
}
export type SsvResult =
  | { ok: true; params: SsvParams }
  | { ok: false; reason: 'malformed' | 'unknown_key' | 'bad_signature' | 'missing_params' };

const b64ToBytes = (b64: string): Uint8Array<ArrayBuffer> => {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Firma ECDSA en DER (SEQUENCE{INTEGER r, INTEGER s}) → r‖s de 64 bytes, que es lo que acepta WebCrypto. null si no es DER válido. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  let i = 0;
  const readLen = (): number | null => {
    const b = der[i++];
    if (b === undefined) return null;
    if (b < 0x80) return b;
    const n = b & 0x7f;
    if (n < 1 || n > 2) return null;
    let len = 0;
    for (let k = 0; k < n; k++) { const x = der[i++]; if (x === undefined) return null; len = (len << 8) | x; }
    return len;
  };
  if (der[i++] !== 0x30) return null;
  const total = readLen();
  if (total === null || i + total !== der.length) return null;
  const ints: Uint8Array[] = [];
  for (let k = 0; k < 2; k++) {
    if (der[i++] !== 0x02) return null;
    const len = readLen();
    if (len === null || len < 1 || i + len > der.length) return null;
    let v = der.slice(i, i + len);
    i += len;
    while (v.length > 1 && v[0] === 0) v = v.slice(1);   // ceros iniciales de signo
    if (v.length > 32) return null;
    ints.push(v);
  }
  if (i !== der.length) return null;
  const raw = new Uint8Array(64);
  raw.set(ints[0], 32 - ints[0].length);
  raw.set(ints[1], 64 - ints[1].length);
  return raw;
}

export interface SplitQuery { content: string; signature: string; keyId: string; params: URLSearchParams }

/** Separa el contenido firmado, la firma y la clave. null si el query no tiene la forma exacta de Google. */
export function splitQuery(rawQuery: string): SplitQuery | null {
  const q = rawQuery.startsWith('?') ? rawQuery.slice(1) : rawQuery;
  const i = q.lastIndexOf('&signature=');
  if (i <= 0) return null;
  const m = /^signature=([A-Za-z0-9_\-=]+)&key_id=(\d{1,20})$/.exec(q.slice(i + 1));
  if (!m) return null;
  return { content: q.slice(0, i), signature: m[1], keyId: m[2], params: new URLSearchParams(q.slice(0, i)) };
}

const importKey = (base64: string) => crypto.subtle.importKey('spki', b64ToBytes(base64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);

export interface KeyProvider { get(keyId: string): Promise<SsvKey | null> }

/**
 * Claves públicas de Google con caché (24 h). Si llega un key_id desconocido se vuelve a descargar la lista, como mucho una vez cada 5 minutos
 * (un atacante que envíe key_id inventados no puede forzar descargas en bucle). Si la descarga falla se conserva la última lista buena.
 */
export function googleKeyProvider(fetchImpl: (url: string) => Promise<Response>, now: () => number = Date.now): KeyProvider {
  let keys: Map<string, SsvKey> | null = null;
  let fetchedAt = 0;
  let lastAttempt = 0;
  const load = async () => {
    lastAttempt = now();
    try {
      const res = await fetchImpl(GOOGLE_KEYS_URL);
      if (!res.ok) return;
      const body = (await res.json()) as { keys?: { keyId: number | string; base64?: string }[] };
      const m = new Map<string, SsvKey>();
      for (const k of body.keys ?? []) if (typeof k.base64 === 'string') m.set(String(k.keyId), { keyId: String(k.keyId), base64: k.base64 });
      if (m.size > 0) { keys = m; fetchedAt = now(); }
    } catch { /* se conserva la lista anterior */ }
  };
  return {
    async get(keyId) {
      if (!keys || now() - fetchedAt > 24 * 3600_000) { if (now() - lastAttempt > 5000) await load(); }
      let k = keys?.get(keyId) ?? null;
      if (!k && now() - lastAttempt > 5 * 60_000) { await load(); k = keys?.get(keyId) ?? null; }
      return k;
    },
  };
}

/** Verifica la firma y extrae los parámetros. NO concede nada: el canje lo decide la base de datos. */
export async function verifySsv(rawQuery: string, provider: KeyProvider): Promise<SsvResult> {
  const sp = splitQuery(rawQuery);
  if (!sp) return { ok: false, reason: 'malformed' };
  const key = await provider.get(sp.keyId);
  if (!key) return { ok: false, reason: 'unknown_key' };
  let valid = false;
  try {
    const raw = derToRaw(b64ToBytes(sp.signature));
    if (!raw) return { ok: false, reason: 'bad_signature' };
    valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await importKey(key.base64), raw, new TextEncoder().encode(sp.content));
  } catch {
    return { ok: false, reason: 'bad_signature' };
  }
  if (!valid) return { ok: false, reason: 'bad_signature' };
  const p = sp.params;
  const adUnit = p.get('ad_unit'), customData = p.get('custom_data'), userId = p.get('user_id'), transactionId = p.get('transaction_id');
  const amount = Number(p.get('reward_amount'));
  if (!adUnit || !customData || !userId || !transactionId || !Number.isFinite(amount)) return { ok: false, reason: 'missing_params' };
  return {
    ok: true,
    params: { adUnit, customData, userId, transactionId, rewardAmount: amount, rewardItem: p.get('reward_item') ?? '', timestamp: p.get('timestamp') ?? '', adNetwork: p.get('ad_network') ?? '' },
  };
}

/** Defensa adicional contra repeticiones de callbacks antiguos: Google reintenta solo 5 veces a 1 s, así que un callback legítimo es reciente. */
export function isFreshTimestamp(timestampMs: string, now: number = Date.now(), maxAgeMs = 15 * 60_000): boolean {
  const ts = Number(timestampMs);
  return Number.isFinite(ts) && ts > 0 && Math.abs(now - ts) <= maxAgeMs;
}
