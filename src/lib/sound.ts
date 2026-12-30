// Efectos de sonido y vibración de OuiOui (expo-audio + expo-haptics).
//   playSound('correct')  ·  setSoundSettings({ sfx, haptics })  ·  suppressSfx('recording', true)
//
// Decisiones:
//  · SOLO efectos breves de evento (assets/sounds, generados por scripts/generate-sfx.py). Sin música.
//  · Ajustes guardados en el dispositivo (Perfil → Ajustes → Sonido y vibración).
//  · El audio de aprendizaje (pronunciación, dictados, Parler, Conversation) se controla aparte:
//    mientras suena o se graba, los efectos se silencian.
//  · Modo silencio: el audio de aprendizaje está configurado para sonar aunque el iPhone esté en
//    silencio (lo pide el alumno al pulsar 🔊). Los efectos comparten esa sesión de audio, así que
//    para no sonar en silencio basta con desactivarlos en Ajustes; en Android siguen el volumen multimedia.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { DEFAULT_SOUND_SETTINGS, SFX_SPEC, SoundManager, type SfxName, type SoundSettings } from './sound-core';

export type { SfxName, SoundSettings } from './sound-core';

const FILES: Record<SfxName, number> = {
  correct: require('../../assets/sounds/correct.wav'),
  incorrect: require('../../assets/sounds/incorrect.wav'),
  perfect: require('../../assets/sounds/perfect.wav'),
  lesson_complete: require('../../assets/sounds/lesson_complete.wav'),
  node_unlock: require('../../assets/sounds/node_unlock.wav'),
  life_lost: require('../../assets/sounds/life_lost.wav'),
  life_recovered: require('../../assets/sounds/life_recovered.wav'),
  gem_reward: require('../../assets/sounds/gem_reward.wav'),
  streak: require('../../assets/sounds/streak.wav'),
  league_promoted: require('../../assets/sounds/league_promoted.wav'),
};

const KEY = 'ouioui:sound_settings';

const manager = new SoundManager({
  load(name) {
    try {
      const p: AudioPlayer = createAudioPlayer(FILES[name]);
      p.volume = 0.7;
      return {
        play: () => p.play(),
        stop: () => {
          p.pause();
          p.seekTo(0).catch(() => {});
        },
      };
    } catch {
      return null;
    }
  },
  haptic(kind) {
    const run =
      kind === 'light' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : Haptics.notificationAsync(
          kind === 'success' ? Haptics.NotificationFeedbackType.Success
            : kind === 'warning' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error,
        );
    run.catch(() => {});
  },
  now: () => Date.now(),
});

const listeners = new Set<(s: SoundSettings) => void>();

/** Carga los ajustes guardados y precarga los efectos sin bloquear el arranque. */
export async function initSound(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) manager.settings = { ...DEFAULT_SOUND_SETTINGS, ...(JSON.parse(raw) as Partial<SoundSettings>) };
  } catch {
    // ajustes por defecto
  }
  setTimeout(() => manager.preload(), 1500);
}

export const playSound = (name: SfxName) => manager.playSound(name);
export const suppressSfx = (reason: string, on: boolean) => manager.suppress(reason, on);
export const blockSfxFor = (ms: number) => manager.blockFor(ms);
export const unblockSfx = () => manager.unblock();
export const getSoundSettings = (): SoundSettings => ({ ...manager.settings });

export async function setSoundSettings(next: Partial<SoundSettings>): Promise<void> {
  manager.settings = { ...manager.settings, ...next };
  if (!manager.settings.sfx) manager.cancel();
  listeners.forEach((l) => l(getSoundSettings()));
  await AsyncStorage.setItem(KEY, JSON.stringify(manager.settings)).catch(() => {});
}

export function onSoundSettingsChange(fn: (s: SoundSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Varios efectos seguidos (p. ej. fin de lección → racha → gemas), sin solaparse. */
export function playSequence(names: (SfxName | null | false | undefined)[], gapMs = 140): void {
  let delay = 0;
  for (const name of names) {
    if (!name) continue;
    const n = name;
    setTimeout(() => manager.playSound(n), delay);
    delay += SFX_SPEC[n].duration + gapMs;
  }
}
