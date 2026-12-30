// Medición de latencia del reconocimiento de voz continuo (Cartes express). LÓGICA PURA: sin React ni módulos nativos.
// Solo guarda MARCAS de tiempo y el número de turno: nunca transcripciones, audio, identificadores de tarjeta ni datos personales.
//
// Separa dos tipos de latencia:
//   · PROVEEDOR (reconocedor del sistema): speech_start→primer parcial, speech_end→final.
//   · OUIOUI (nuestro procesamiento): resultado→validación, validación→tarjeta eliminada, eliminada→siguiente tarjeta visible.
//   · REACTIVACIÓN: siguiente tarjeta visible→nueva escucha activa (mezcla sistema y app).
export type VoiceMark =
  | 'listen_start'        // el reconocedor informa «start»: ya escucha
  | 'speech_start' | 'speech_end'   // el proveedor detecta el inicio/fin de la intervención (si lo emite)
  | 'partial' | 'final'   // transcripción parcial / final recibida
  | 'validated'           // OuiOui validó la respuesta y la aceptó
  | 'card_removed'        // la tarjeta se elimina (acción despachada)
  | 'next_card_shown'     // la tarjeta siguiente ya está en pantalla
  | 'recognition_restart'; // OuiOui pide (re)iniciar el reconocedor

export interface Mark { type: VoiceMark; turn: number; t: number }

export interface Stats { n: number; min: number | null; max: number | null; mean: number | null; median: number | null; p95: number | null }

export function stats(values: readonly number[]): Stats {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return { n: 0, min: null, max: null, mean: null, median: null, p95: null };
  const pick = (p: number) => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)]; // percentil por rango más próximo
  const median = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  const r = (x: number) => Math.round(x * 10) / 10;
  return { n: v.length, min: r(v[0]), max: r(v[v.length - 1]), mean: r(v.reduce((a, b) => a + b, 0) / v.length), median: r(median), p95: r(pick(0.95)) };
}

export interface TurnLatencies {
  turn: number;
  /** PROVEEDOR: inicio de la intervención → primera transcripción parcial. */
  providerFirstPartialMs: number | null;
  /** PROVEEDOR: fin de la intervención → transcripción final. */
  providerFinalMs: number | null;
  /** OUIOUI: resultado que dispara la validación → respuesta validada. */
  ouiouiValidateMs: number | null;
  /** OUIOUI: validada → tarjeta eliminada. */
  ouiouiRemoveMs: number | null;
  /** OUIOUI: tarjeta eliminada → siguiente tarjeta visible. */
  ouiouiRenderMs: number | null;
  /** OUIOUI total: resultado que dispara la validación → siguiente tarjeta visible. */
  ouiouiTotalMs: number | null;
  /** REACTIVACIÓN: siguiente tarjeta visible → nueva escucha activa. */
  reactivationMs: number | null;
  /** Percibida por la persona: fin de la intervención → siguiente tarjeta visible (null si el proveedor no emite speechend). */
  endToEndMs: number | null;
}

const diff = (a: Mark | undefined, b: Mark | undefined): number | null => (a && b && b.t >= a.t ? b.t - a.t : null);

/** Calcula las latencias de cada tarjeta resuelta por voz a partir de la lista cronológica de marcas. */
export function turnLatencies(marks: readonly Mark[]): TurnLatencies[] {
  const out: TurnLatencies[] = [];
  const validated = marks.filter((m) => m.type === 'validated');
  for (const v of validated) {
    const turn = v.turn;
    const mine = marks.filter((m) => m.turn === turn && m.t <= v.t);
    const last = <T extends VoiceMark>(type: T) => [...mine].reverse().find((m) => m.type === type);
    const first = <T extends VoiceMark>(type: T) => mine.find((m) => m.type === type);
    const final = last('final');
    // Resultado que disparó la validación: el final o, si se aceptó por una hipótesis estable, el último parcial.
    const trigger = final ?? last('partial');
    const speechEnd = last('speech_end');
    const speechStart = last('speech_start');
    const firstPartial = mine.find((m) => m.type === 'partial' && (!speechStart || m.t >= speechStart.t));
    const removed = marks.find((m) => m.type === 'card_removed' && m.turn === turn && m.t >= v.t);
    const shown = marks.find((m) => m.type === 'next_card_shown' && m.turn > turn && removed && m.t >= removed.t);
    const nextListen = marks.find((m) => m.type === 'listen_start' && m.turn > turn && shown && m.t >= shown.t);
    void first;
    out.push({
      turn,
      providerFirstPartialMs: diff(speechStart, firstPartial),
      providerFinalMs: diff(speechEnd, final),
      ouiouiValidateMs: diff(trigger, v),
      ouiouiRemoveMs: diff(v, removed),
      ouiouiRenderMs: diff(removed, shown),
      ouiouiTotalMs: diff(trigger, shown),
      reactivationMs: diff(shown, nextListen),
      endToEndMs: diff(speechEnd, shown),
    });
  }
  return out;
}

export type MetricKey = Exclude<keyof TurnLatencies, 'turn'>;
export const METRIC_KEYS: readonly MetricKey[] = ['providerFirstPartialMs', 'providerFinalMs', 'ouiouiValidateMs', 'ouiouiRemoveMs', 'ouiouiRenderMs', 'ouiouiTotalMs', 'reactivationMs', 'endToEndMs'];

export function summarize(turns: readonly TurnLatencies[]): Record<MetricKey, Stats> {
  const o = {} as Record<MetricKey, Stats>;
  for (const k of METRIC_KEYS) o[k] = stats(turns.map((t) => t[k]).filter((x): x is number => x !== null));
  return o;
}

/** Grabador de marcas. `enabled=false` ⇒ todas las operaciones son no-ops (producción). */
export function createRecorder(enabled: boolean, clock: () => number) {
  const marks: Mark[] = [];
  return {
    enabled,
    mark(type: VoiceMark, turn: number) { if (enabled) marks.push({ type, turn, t: clock() }); },
    reset() { marks.length = 0; },
    marks: () => marks as readonly Mark[],
    report() { const turns = turnLatencies(marks); return { samples: turns.length, turns, summary: summarize(turns) }; },
  };
}
