// Usos gratuitos de IA del alumno (lógica pura, se prueba con node --test).
// Los datos vienen de get_my_ai_credits(): solo SU saldo; nunca modelos, tokens, costes ni proveedores.
// La app muestra lo que dice el servidor y nunca decide: la reserva real es _ai_claim (servidor).
export interface AiCredits {
  /** false = el servidor aún no aplica el cupo compartido (no se muestra nada) */
  enabled: boolean;
  dailyLimit: number;
  freeUsed: number;
  freeRemaining: number;
  /** créditos extra (p. ej. anuncios recompensados, fase 3); se gastan después de los gratuitos */
  extraRemaining: number;
  totalRemaining: number;
  /** instante ISO de la próxima renovación (medianoche de la zona configurada en el servidor) */
  resetsAt: string;
  /** interruptor global de los anuncios recompensados (servidor); false = ni se ofrecen */
  adsEnabled: boolean;
  // --- Anuncios recompensados (fase 3). Todo lo decide el servidor; la app solo lo muestra ---
  adsDailyCap: number;
  /** cuántos anuncios recompensados puede ver aún hoy */
  adsLeft: number;
  /** sesiones de anuncio emitidas y aún sin canjear */
  adsPending: number;
  adsWatchedToday: number;
  /** saldo máximo de créditos extra y días que tardan en caducar */
  extraMax: number;
  extraTtlDays: number;
  /** cuándo caduca el primer crédito extra (ISO) o null */
  extraExpiresAt: string | null;
  /** el servidor permite ofrecer un anuncio ahora */
  canWatchAd: boolean;
  /** edad comprobada por el servidor: solo las personas adultas ven anuncios. 'unknown' = aún no ha respondido (sin anuncios hasta entonces) */
  adsAge: 'adult' | 'not_adult' | 'unknown';
  /** por qué no se puede ahora */
  adBlockReason: 'ads_disabled' | 'age_unknown' | 'age_not_adult' | 'ai_unavailable' | 'daily_cap' | 'extra_cap' | null;
}

const BLOCK_REASONS = ['ads_disabled', 'age_unknown', 'age_not_adult', 'ai_unavailable', 'daily_cap', 'extra_cap'] as const;

const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

/** Valida la respuesta del RPC; null si no es fiable (la app no muestra el contador en vez de inventarlo). */
export function parseAiCredits(raw: unknown): AiCredits | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const dailyLimit = int(r.daily_limit);
  const freeUsed = int(r.free_used);
  const freeRemaining = int(r.free_remaining);
  const extraRemaining = int(r.extra_remaining);
  const totalRemaining = int(r.total_remaining);
  if (dailyLimit === null || freeUsed === null || freeRemaining === null || extraRemaining === null || totalRemaining === null) return null;
  if (typeof r.resets_at !== 'string' || Number.isNaN(Date.parse(r.resets_at))) return null;
  const reason = (BLOCK_REASONS as readonly unknown[]).includes(r.ad_block_reason) ? (r.ad_block_reason as AiCredits['adBlockReason']) : null;
  const age = r.ads_age === 'adult' || r.ads_age === 'not_adult' ? r.ads_age : 'unknown';
  return {
    enabled: r.enabled === true, dailyLimit, freeUsed, freeRemaining, extraRemaining, totalRemaining,
    resetsAt: r.resets_at, adsEnabled: r.ads_enabled === true,
    // Un servidor antiguo (sin anuncios) no envía estos campos: valores neutros
    adsDailyCap: int(r.ads_daily_cap) ?? 0, adsLeft: int(r.ads_left) ?? 0, adsPending: int(r.ads_pending) ?? 0, adsWatchedToday: int(r.ads_watched_today) ?? 0,
    extraMax: int(r.extra_max) ?? 0, extraTtlDays: int(r.extra_ttl_days) ?? 0,
    extraExpiresAt: typeof r.extra_expires_at === 'string' && !Number.isNaN(Date.parse(r.extra_expires_at)) ? r.extra_expires_at : null,
    adsAge: age, canWatchAd: r.can_watch_ad === true, adBlockReason: reason,
  };
}

export type CreditsView =
  | { kind: 'hidden' }
  | { kind: 'available'; left: number; limit: number; extra: number }
  | { kind: 'empty'; limit: number };

/** Qué enseñar: nada (sin dato o cupo no activo), usos disponibles, o «has utilizado tus N usos». */
export function creditsView(c: AiCredits | null): CreditsView {
  if (!c || !c.enabled) return { kind: 'hidden' };
  if (c.totalRemaining <= 0) return { kind: 'empty', limit: c.dailyLimit };
  return { kind: 'available', left: c.freeRemaining, limit: c.dailyLimit, extra: c.extraRemaining };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Fecha corta local «DD/MM» (sin depender de Intl) para «caducan el …». */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** Hora de renovación en la hora LOCAL del dispositivo (24 h, sin depender de Intl) y si cae hoy o mañana. */
export function renewalInfo(resetsAt: string, now: Date = new Date()): { day: 'today' | 'tomorrow'; time: string } {
  const at = new Date(resetsAt);
  const sameDay = at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate();
  return { day: sameDay ? 'today' : 'tomorrow', time: `${pad(at.getHours())}:${pad(at.getMinutes())}` };
}

/** ¿Hay que volver a pedir el saldo? (más de `maxAgeMs` desde la última lectura, o ya pasó la hora de renovación) */
export function creditsStale(c: AiCredits | null, fetchedAt: number, now: number, maxAgeMs = 60_000): boolean {
  if (!c) return true;
  return now - fetchedAt > maxAgeMs || now >= Date.parse(c.resetsAt);
}
