// Límite de solicitudes de IA EN LA APP (defensa en profundidad: frena bucles, dobles toques y reintentos en cascada antes de
// llegar a la red). NO sustituye a los límites del servidor (cupo diario, créditos, ritmo por usuario), que siguen mandando.
// Ventana deslizante en memoria: se reinicia al cerrar la app. Lógica pura (se prueba con node --test).
export interface RateRule { max: number; windowMs: number }

/** Reglas por función; todas se aplican a la vez. `default` cubre el resto. */
export const RATE_RULES: Record<string, readonly RateRule[]> = {
  'evaluate-expression': [{ max: 3, windowMs: 60_000 }, { max: 30, windowMs: 3_600_000 }],
  'evaluate-writing': [{ max: 4, windowMs: 60_000 }, { max: 60, windowMs: 3_600_000 }],
  'evaluate-speaking': [{ max: 6, windowMs: 60_000 }, { max: 80, windowMs: 3_600_000 }],
  default: [{ max: 20, windowMs: 60_000 }, { max: 200, windowMs: 3_600_000 }],
};

export type RateDecision = { ok: true } | { ok: false; retryAfterS: number };

/** Decide si una llamada nueva cabe. `history` = instantes (ms) de las llamadas ya hechas de esa función. */
export function checkRate(history: readonly number[], now: number, rules: readonly RateRule[]): RateDecision {
  let wait = 0;
  for (const r of rules) {
    const inWindow = history.filter((t) => now - t < r.windowMs).sort((a, b) => a - b);
    if (inWindow.length >= r.max) wait = Math.max(wait, inWindow[inWindow.length - r.max] + r.windowMs - now);
  }
  return wait > 0 ? { ok: false, retryAfterS: Math.max(1, Math.ceil(wait / 1000)) } : { ok: true };
}

export function createLimiter(clock: () => number, rules: Record<string, readonly RateRule[]> = RATE_RULES) {
  const hist = new Map<string, number[]>();
  return {
    /** Registra la llamada si cabe; si no, devuelve cuánto esperar y NO la registra. */
    take(fn: string): RateDecision {
      const now = clock();
      const rs = rules[fn] ?? rules.default;
      const keep = Math.max(...rs.map((r) => r.windowMs));
      const h = (hist.get(fn) ?? []).filter((t) => now - t < keep);
      const d = checkRate(h, now, rs);
      if (d.ok) h.push(now);
      hist.set(fn, h);
      return d;
    },
    reset() { hist.clear(); },
  };
}
