// Efectos de sonido: SoundManager, assets y garantía de «sin música».
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SFX, SFX_SPEC, SoundManager, speechDurationMs, type SfxName } from '../sound-core.ts';

function setup() {
  let clock = 1000;
  const played: string[] = [];
  const stopped: string[] = [];
  const haptics: string[] = [];
  const m = new SoundManager({
    load: (name: SfxName) => ({ play: () => played.push(name), stop: () => stopped.push(name) }),
    haptic: (k) => haptics.push(k),
    now: () => clock,
  });
  return { m, played, stopped, haptics, tick: (ms: number) => (clock += ms) };
}

test('SFX: exactamente los 10 efectos pedidos', () => {
  assert.deepEqual([...SFX].sort(), ['correct', 'gem_reward', 'incorrect', 'league_promoted', 'lesson_complete', 'life_lost',
    'life_recovered', 'node_unlock', 'perfect', 'streak']);
  for (const name of SFX) assert.ok(SFX_SPEC[name].duration >= 100 && SFX_SPEC[name].duration <= 1000, name);
});

test('SoundManager: cooldown, prioridad y cancelación', () => {
  const { m, played, stopped, tick } = setup();
  assert.ok(m.playSound('correct'));
  assert.equal(m.playSound('correct'), false, 'cooldown: no se repite enseguida');
  tick(200);
  assert.ok(m.playSound('correct'), 'tras el cooldown vuelve a sonar');
  assert.ok(m.playSound('perfect'), 'uno más importante corta al actual');
  assert.ok(stopped.includes('correct'));
  tick(50);
  assert.equal(m.playSound('incorrect'), false, 'uno menor no interrumpe a uno mayor');
  tick(700);
  assert.ok(m.playSound('incorrect'), 'cuando termina, sí');
  assert.deepEqual(played, ['correct', 'correct', 'perfect', 'incorrect']);
});

test('SoundManager: silencio durante grabación y audio de aprendizaje', () => {
  const { m, played, tick } = setup();
  m.suppress('recording', true);
  assert.equal(m.playSound('correct'), false, 'grabando: ningún efecto');
  m.suppress('recording', false);
  m.blockFor(2000);
  assert.equal(m.playSound('correct'), false, 'mientras suena el francés: ningún efecto');
  tick(2100);
  assert.ok(m.playSound('correct'));
  m.blockFor(5000);
  m.unblock();
  tick(200);
  assert.ok(m.playSound('correct'), 'al parar el audio se desbloquea');
  assert.equal(played.length, 2);
});

test('SoundManager: ajustes de sonido y vibración independientes', () => {
  const { m, played, haptics } = setup();
  m.settings = { sfx: false, haptics: true };
  assert.equal(m.playSound('life_lost'), false);
  assert.deepEqual(haptics, ['error'], 'la vibración acompaña aunque el sonido esté apagado');
  m.settings = { sfx: true, haptics: false };
  assert.ok(m.playSound('gem_reward'));
  assert.deepEqual(haptics, ['error'], 'sin vibración si está desactivada');
  assert.deepEqual(played, ['gem_reward']);
});

test('speechDurationMs: límites razonables', () => {
  assert.equal(speechDurationMs('Oui'), 1200);
  assert.ok(speechDurationMs('Bonjour, je voudrais une table pour deux.') > 2000);
  assert.equal(speechDurationMs('x'.repeat(1000)), 15000);
});

// ------------------------------------------------------------------ assets
const root = join(import.meta.dirname, '..', '..', '..');

function wavDurationMs(path: string): number {
  const b = readFileSync(path);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  const rate = b.readUInt32LE(24);
  const bytesPerSample = b.readUInt16LE(34) / 8;
  const channels = b.readUInt16LE(22);
  const dataSize = b.readUInt32LE(40);
  return (dataSize / (rate * bytesPerSample * channels)) * 1000;
}

test('assets/sounds: 10 WAV originales de 100–1000 ms y peso total pequeño', () => {
  const dir = join(root, 'assets', 'sounds');
  const files = readdirSync(dir).filter((f) => !f.startsWith('.'));
  assert.deepEqual(files.map((f) => f.replace('.wav', '')).sort(), [...SFX].sort(), 'solo los efectos declarados');
  let total = 0;
  for (const f of files) {
    const ms = wavDurationMs(join(dir, f));
    assert.ok(ms >= 100 && ms <= 1000, `${f}: ${ms} ms`);
    total += statSync(join(dir, f)).size;
  }
  assert.ok(total < 300 * 1024, `total ${total} bytes`);
});

test('sin música: ni gestores de música, ni loops, ni pistas de fondo en el código', () => {
  const forbidden = /MusicManager|BackgroundMusic|ambientTrack|lessonMusic|menuMusic|backgroundMusic|isLooping|loop\s*[:=]\s*true|\.loop\s*=/;
  const scan = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return f === '__tests__' ? [] : scan(p);
      return /\.(tsx?|mjs|js)$/.test(f) && forbidden.test(readFileSync(p, 'utf8')) ? [p] : [];
    });
  assert.deepEqual(scan(join(root, 'src')), []);
});
