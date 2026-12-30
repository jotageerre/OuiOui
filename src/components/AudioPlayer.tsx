// Reproductor robusto de OuiOui.
//
// 1. Si hay archivo (uri), comprueba que existe antes de cargarlo.
// 2. Si no existe, pide al backend que lo genere (voz de xAI) y lo reintenta.
// 3. Si tampoco es posible, usa la voz francesa del dispositivo (expo-speech)
//    y lo indica claramente. Si no hay texto, muestra "audio no disponible".
// Nunca se queda en "Cargando…": hay timeout y se escucha status.error.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { IconName } from '@/constants/learning';
import { colors, radius } from '@/constants/theme';
import { isUrlReachable, requestGeneratedAudio, splitSentences, type AudioRef } from '@/lib/audio';
import { formatTime } from '@/lib/exercise-utils';
import { t } from '@/i18n/core';
import { blockSfxFor } from '@/lib/sound';
import { speechDurationMs } from '@/lib/sound-core';

const LOAD_TIMEOUT_MS = 10000;
/** Velocidades de escucha (v9): 0.8 · 1.0 · 1.2. La voz del dispositivo ya habla algo lenta a 1, de ahí su tabla. */
export const SPEEDS = [0.8, 1, 1.2] as const;
type Speed = (typeof SPEEDS)[number];
const SPEECH_RATE: Record<Speed, number> = { 0.8: 0.75, 1: 0.95, 1.2: 1.15 };
const nextSpeed = (s: Speed): Speed => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length];

interface Props {
  uri?: string | null;     // MP3 guardado (Storage)
  text?: string;           // texto francés del audio (para la voz del dispositivo)
  source?: AudioRef;       // fila a la que pertenece, para generarlo en el backend
  showSentences?: boolean; // botones para repetir cada frase (no en dictados)
  onPlay?: () => void;      // cada vez que se escucha desde el principio (para contar repeticiones, sin penalizar)
}

type Phase =
  | { name: 'checking' }
  | { name: 'file'; uri: string }
  | { name: 'speech'; reason: 'missing' | 'no-file' }
  | { name: 'unavailable' };

export function AudioPlayer({ uri, text, source, showSentences = false, onPlay }: Props) {
  const [phase, setPhase] = useState<Phase>({ name: 'checking' });

  // El audio en silencio de iOS no debe impedir oír los ejercicios
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  const fallback = useCallback(
    (reason: 'missing' | 'no-file') => setPhase(text ? { name: 'speech', reason } : { name: 'unavailable' }),
    [text],
  );

  const onFileFail = useCallback(() => fallback('missing'), [fallback]);
  const sourceKind = source?.kind;
  const sourceId = source?.id;

  // Audio nuevo → vuelve a «comprobando» (ajuste durante el render, sin efecto en cascada)
  const audioKey = `${uri ?? ''}|${sourceKind ?? ''}|${sourceId ?? ''}`;
  const [checkedKey, setCheckedKey] = useState(audioKey);
  if (audioKey !== checkedKey) {
    setCheckedKey(audioKey);
    setPhase({ name: 'checking' });
  }

  // Decide qué reproducir cada vez que cambia el audio
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (uri && (await isUrlReachable(uri))) {
        if (!cancelled) setPhase({ name: 'file', uri });
        return;
      }
      const generated =
        sourceKind && sourceId ? await requestGeneratedAudio({ kind: sourceKind, id: sourceId }) : null;
      if (cancelled) return;
      if (generated && (await isUrlReachable(generated))) {
        if (!cancelled) setPhase({ name: 'file', uri: generated });
        return;
      }
      if (!cancelled) fallback(uri ? 'missing' : 'no-file');
    })();
    return () => {
      cancelled = true;
    };
  }, [uri, sourceKind, sourceId, fallback]);

  switch (phase.name) {
    case 'checking':
      return (
        <View style={styles.box} accessibilityLabel={t('audio.preparing')}>
          <View style={[styles.play, styles.playDisabled]}>
            <ActivityIndicator color={colors.cream} />
          </View>
          <Text style={styles.info}>{t('audio.preparingDots')}</Text>
        </View>
      );
    case 'file':
      return <FilePlayer key={phase.uri} uri={phase.uri} onFail={onFileFail} onPlay={onPlay} />;
    case 'speech':
      return <SpeechPlayer text={text ?? ''} reason={phase.reason} showSentences={showSentences} onPlay={onPlay} />;
    case 'unavailable':
      return (
        <View style={[styles.box, styles.unavailable]} accessibilityRole="alert">
          <MaterialCommunityIcons name="alert-circle-outline" size={28} color={colors.cream} />
          <Text style={styles.info}>{t('audio.unavailable')}</Text>
        </View>
      );
  }
}

// ------------------------------------------------------------------ MP3
function FilePlayer({ uri, onFail, onPlay }: { uri: string; onFail: () => void; onPlay?: () => void }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState<Speed>(1);

  // Error del reproductor o carga demasiado lenta → alternativa
  useEffect(() => {
    if (status.error) onFail();
  }, [status.error, onFail]);
  useEffect(() => {
    if (status.isLoaded) return;
    const timer = setTimeout(onFail, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [status.isLoaded, onFail]);

  const ended = status.duration > 0 && status.currentTime >= status.duration - 0.15;

  async function toggle() {
    if (status.playing) return player.pause();
    // Escucha desde el principio (primera vez o tras terminar): cuenta como una escucha
    if (ended || status.currentTime < 0.05) onPlay?.();
    if (ended) await player.seekTo(0);
    player.play();
  }

  async function replay() {
    onPlay?.();
    await player.seekTo(0);
    player.play();
  }

  function cycleSpeed() {
    const next = nextSpeed(speed);
    player.setPlaybackRate(next);
    setSpeed(next);
  }

  const progress = status.duration > 0 ? Math.min(status.currentTime / status.duration, 1) : 0;

  return (
    <View style={styles.box}>
      <PlayButton loading={!status.isLoaded} playing={status.playing} onPress={toggle} />
      <View style={styles.middle}>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={styles.time}>
          {status.isLoaded ? `${formatTime(status.currentTime)} / ${formatTime(status.duration)}` : t('audio.loading')}
        </Text>
      </View>
      <SpeedButton speed={speed} onPress={cycleSpeed} disabled={!status.isLoaded} />
      <IconButton icon="replay" label={t('audio.replayStart')} onPress={replay} disabled={!status.isLoaded} />
    </View>
  );
}

// ------------------------------------------------- voz del dispositivo
function SpeechPlayer({ text, reason, showSentences, onPlay }: {
  text: string; reason: 'missing' | 'no-file'; showSentences: boolean; onPlay?: () => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [failed, setFailed] = useState(false);
  const sentences = splitSentences(text);

  useEffect(() => () => void Speech.stop(), []);

  function say(fragment: string) {
    Speech.stop();
    setFailed(false);
    blockSfxFor(speechDurationMs(fragment, speed < 1));
    Speech.speak(fragment, {
      language: 'fr-FR',
      rate: SPEECH_RATE[speed],
      onStart: () => setSpeaking(true),
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => {
        setSpeaking(false);
        setFailed(true);
      },
    });
  }

  function toggle() {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
    } else {
      onPlay?.();
      say(text);
    }
  }

  return (
    <View style={styles.speechWrap}>
      <View style={styles.box}>
        <PlayButton playing={speaking} onPress={toggle} />
        <View style={styles.middle}>
          <Text style={styles.info}>{speaking ? t('audio.playing') : t('audio.tapToListen')}</Text>
          <Text style={styles.note}>
            {reason === 'missing' ? t('audio.originalMissing') : ''}{t('audio.deviceVoice')}
          </Text>
        </View>
        <SpeedButton speed={speed} onPress={() => setSpeed(nextSpeed)} />
        <IconButton icon="replay" label={t('audio.repeat')} onPress={() => { onPlay?.(); say(text); }} />
      </View>
      {showSentences && sentences.length > 1 && (
        <View style={styles.sentences}>
          <Text style={styles.sentencesLabel}>{t('audio.repeatSentence')}</Text>
          {sentences.map((s, i) => (
            <Pressable
              key={i}
              onPress={() => say(s)}
              style={styles.sentenceChip}
              accessibilityRole="button"
              accessibilityLabel={t('audio.repeatSentenceN', { n: String(i + 1) })}
            >
              <Text style={styles.sentenceText}>{i + 1}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {failed && (
        <Text style={styles.error} accessibilityRole="alert">
          {t('audio.ttsFailed')}
        </Text>
      )}
    </View>
  );
}

// ------------------------------------------------------------- botones
function PlayButton({ playing, loading, onPress }: { playing: boolean; loading?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={[styles.play, loading && styles.playDisabled]}
      accessibilityRole="button"
      accessibilityLabel={playing ? t('audio.pause') : t('audio.play')}
    >
      {loading ? (
        <ActivityIndicator color={colors.cream} />
      ) : (
        <MaterialCommunityIcons name={playing ? 'pause' : 'play'} size={28} color={colors.cream} />
      )}
    </Pressable>
  );
}

// Cambia la velocidad en ciclo 0.8× → 1× → 1.2×
function SpeedButton({ speed, onPress, disabled }: { speed: Speed; onPress: () => void; disabled?: boolean }) {
  const label = `${speed === 1 ? '1.0' : String(speed)}×`;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={[styles.speed, speed !== 1 && styles.iconActive, disabled && { opacity: 0.4 }]}
      accessibilityRole="button"
      accessibilityLabel={t('loop.listening.speed', { x: label })}
    >
      <Text style={[styles.speedText, speed !== 1 && { color: colors.primaryDark }]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({ icon, label, onPress, active, disabled }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={[styles.iconButton, active && styles.iconActive, disabled && { opacity: 0.4 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
    >
      <MaterialCommunityIcons name={icon} size={22} color={active ? colors.primaryDark : colors.cream} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primaryDark,
    borderRadius: radius,
    padding: 12,
    minHeight: 76,
  },
  unavailable: { backgroundColor: colors.muted },
  play: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playDisabled: { opacity: 0.6 },
  middle: { flex: 1 },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.gold },
  time: { color: colors.cream, marginTop: 6, fontSize: 12 },
  info: { color: colors.cream, fontWeight: '700', flexShrink: 1 },
  note: { color: colors.cream, opacity: 0.75, fontSize: 12, marginTop: 2 },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  iconActive: { backgroundColor: colors.gold },
  speed: { minWidth: 44, height: 36, borderRadius: 18, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.cream },
  speedText: { color: colors.cream, fontWeight: '900', fontSize: 13 },
  speechWrap: { gap: 8 },
  sentences: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  sentencesLabel: { color: colors.muted, fontWeight: '600' },
  sentenceChip: {
    minWidth: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sentenceText: { fontWeight: '800', color: colors.primaryDark },
  error: { color: colors.error, fontSize: 13 },
});
