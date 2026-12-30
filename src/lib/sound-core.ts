// SoundManager de OuiOui: SOLO efectos de sonido breves asociados a eventos.
// No hay música, loops ni sonido ambiente; tampoco clics en cada botón ni en los botones de FSRS.
// Lógica pura (sin Expo) para poder probarla con node --test; la app la conecta en sound.ts.

export const SFX = [
  'correct', 'incorrect', 'perfect', 'lesson_complete', 'node_unlock',
  'life_lost', 'life_recovered', 'gem_reward', 'streak', 'league_promoted',
] as const;
export type SfxName = (typeof SFX)[number];

export type Haptic = 'light' | 'success' | 'warning' | 'error' | null;

interface SfxSpec {
  /** Duración del archivo (ms), para saber si sigue sonando */
  duration: number;
  /** Prioridad: uno más importante corta a uno menor; uno menor no interrumpe a uno mayor */
  priority: number;
  /** Tiempo mínimo entre dos reproducciones del mismo efecto (ms) */
  cooldown: number;
  haptic: Haptic;
}

export const SFX_SPEC: Record<SfxName, SfxSpec> = {
  correct: { duration: 260, priority: 2, cooldown: 150, haptic: 'light' },
  incorrect: { duration: 300, priority: 2, cooldown: 150, haptic: 'warning' },
  life_lost: { duration: 360, priority: 3, cooldown: 400, haptic: 'error' },
  life_recovered: { duration: 420, priority: 4, cooldown: 600, haptic: 'success' },
  gem_reward: { duration: 340, priority: 4, cooldown: 500, haptic: 'light' },
  node_unlock: { duration: 420, priority: 5, cooldown: 600, haptic: 'light' },
  streak: { duration: 420, priority: 5, cooldown: 800, haptic: 'success' },
  lesson_complete: { duration: 800, priority: 6, cooldown: 1000, haptic: 'success' },
  perfect: { duration: 620, priority: 7, cooldown: 1000, haptic: 'success' },
  league_promoted: { duration: 800, priority: 8, cooldown: 1500, haptic: 'success' },
};

export interface SfxPlayer {
  play(): void;
  stop(): void;
}

export interface SoundDeps {
  /** Crea (o reutiliza) el reproductor de un efecto; null si no se puede cargar */
  load(name: SfxName): SfxPlayer | null;
  haptic(kind: Exclude<Haptic, null>): void;
  now(): number;
}

export interface SoundSettings {
  sfx: boolean;
  haptics: boolean;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = { sfx: true, haptics: true };

export class SoundManager {
  private players = new Map<SfxName, SfxPlayer>();
  private lastPlayed = new Map<SfxName, number>();
  private current: { name: SfxName; until: number; player: SfxPlayer } | null = null;
  private suppressors = new Set<string>();
  private blockedUntil = 0;
  settings: SoundSettings = { ...DEFAULT_SOUND_SETTINGS };

  private deps: SoundDeps;

  constructor(deps: SoundDeps) {
    this.deps = deps;
  }

  /** Precarga diferida (se llama tras el arranque, sin bloquear la primera pantalla). */
  preload(): void {
    for (const name of SFX) this.player(name);
  }

  private player(name: SfxName): SfxPlayer | null {
    let p = this.players.get(name);
    if (!p) {
      const loaded = this.deps.load(name);
      if (!loaded) return null;
      p = loaded;
      this.players.set(name, p);
    }
    return p;
  }

  /** Mientras haya un motivo activo (grabando, audio de aprendizaje…) no suena ningún efecto. */
  suppress(reason: string, on: boolean): void {
    if (on) this.suppressors.add(reason);
    else this.suppressors.delete(reason);
    if (on) this.cancel();
  }

  /** Bloquea los efectos durante un tiempo (p. ej. mientras suena una frase en francés). */
  blockFor(ms: number): void {
    this.blockedUntil = Math.max(this.blockedUntil, this.deps.now() + Math.max(0, ms));
    this.cancel();
  }

  unblock(): void {
    this.blockedUntil = 0;
  }

  /** Corta el efecto que esté sonando. */
  cancel(): void {
    if (this.current) {
      try {
        this.current.player.stop();
      } catch {
        // reproductor liberado
      }
      this.current = null;
    }
  }

  /**
   * Reproduce un efecto si procede. Devuelve true si ha sonado.
   * La vibración (si está activada) acompaña al evento aunque el sonido esté desactivado:
   * la información nunca depende solo del sonido (también se muestra en pantalla).
   */
  playSound(name: SfxName): boolean {
    const spec = SFX_SPEC[name];
    const now = this.deps.now();
    if (this.settings.haptics && spec.haptic) {
      try {
        this.deps.haptic(spec.haptic);
      } catch {
        // sin motor de vibración
      }
    }
    if (!this.settings.sfx) return false;
    if (this.suppressors.size > 0 || now < this.blockedUntil) return false;
    const last = this.lastPlayed.get(name);
    if (last !== undefined && now - last < spec.cooldown) return false;
    if (this.current && now < this.current.until) {
      if (SFX_SPEC[this.current.name].priority > spec.priority) return false; // no interrumpe a uno más importante
      this.cancel();
    }
    const p = this.player(name);
    if (!p) return false;
    try {
      p.stop(); // vuelve al principio si se repite
      p.play();
    } catch {
      return false;
    }
    this.lastPlayed.set(name, now);
    this.current = { name, until: now + spec.duration, player: p };
    return true;
  }
}

/** Duración aproximada de una frase francesa leída en voz alta (para no tapar el audio de aprendizaje). */
export function speechDurationMs(text: string, slow = false): number {
  const ms = text.length * (slow ? 95 : 70) + 600;
  return Math.min(Math.max(ms, 1200), 15000);
}
