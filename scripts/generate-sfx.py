"""
OuiOui · Efectos de sonido originales, generados por código (sin samples de terceros).

    python scripts/generate-sfx.py        → assets/sounds/*.wav

Solo EFECTOS breves asociados a eventos (100–800 ms). No hay música, loops ni
ambiente. Timbre suave tipo campana/marimba (senos con armónicos y envolvente
exponencial), sin zumbadores ni clichés. WAV mono 22 050 Hz 16 bits.
"""
import math
import os
import struct
import wave

import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sounds')


def note(freq, dur, start=0.0, total=None, amp=0.5, decay=6.0, partials=((1, 1.0), (2, 0.25), (3, 0.08)), attack=0.006):
    """Nota de campana suave: suma de parciales con ataque corto y caída exponencial."""
    total = total or (start + dur)
    t = np.arange(int(total * SR)) / SR
    out = np.zeros_like(t)
    local = t - start
    mask = (local >= 0) & (local <= dur)
    lt = local[mask]
    env = np.minimum(lt / attack, 1.0) * np.exp(-decay * lt)
    # fundido final para que nunca haya clic
    tail = np.clip((dur - lt) / 0.02, 0, 1)
    sig = sum(a * np.sin(2 * math.pi * freq * k * lt) for k, a in partials)
    out[mask] = amp * env * tail * sig
    return out


def glide(f0, f1, dur, total=None, start=0.0, amp=0.4, decay=4.0):
    """Barrido de tono suave (para subir/bajar sin estridencia)."""
    total = total or (start + dur)
    t = np.arange(int(total * SR)) / SR
    out = np.zeros_like(t)
    local = t - start
    mask = (local >= 0) & (local <= dur)
    lt = local[mask]
    freq = f0 * (f1 / f0) ** (lt / dur)
    phase = 2 * math.pi * np.cumsum(freq) / SR
    env = np.minimum(lt / 0.01, 1.0) * np.exp(-decay * lt) * np.clip((dur - lt) / 0.03, 0, 1)
    out[mask] = amp * env * (np.sin(phase) + 0.15 * np.sin(2 * phase))
    return out


def soft_noise(dur, total=None, start=0.0, amp=0.08):
    """Soplo filtrado muy suave (paso bajo de un polo) para el «desbloqueo»."""
    total = total or (start + dur)
    n = int(total * SR)
    rng = np.random.default_rng(7)
    white = rng.standard_normal(n)
    out = np.zeros(n)
    acc = 0.0
    for i in range(n):
        acc += 0.08 * (white[i] - acc)
        out[i] = acc
    t = np.arange(n) / SR
    local = t - start
    env = np.where((local >= 0) & (local <= dur), np.sin(np.pi * np.clip(local / dur, 0, 1)), 0)
    return amp * env * out / (np.max(np.abs(out)) + 1e-9)


def mix(*tracks):
    n = max(len(x) for x in tracks)
    out = np.zeros(n)
    for x in tracks:
        out[: len(x)] += x
    return out


def save(name, sig, peak=0.55):
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * peak  # volumen moderado y uniforme
    data = (np.clip(sig, -1, 1) * 32767).astype('<i2')
    path = os.path.join(OUT, f'{name}.wav')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    return path, len(data) / SR, os.path.getsize(path)


# Frecuencias (Hz)
C5, D5, E5, F5, G5, A5, B5 = 523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77
C6, E6, G6 = 1046.5, 1318.5, 1568.0
A3, C4, E4, G4 = 220.0, 261.63, 329.63, 392.0

SOUNDS = {
    # Acierto: dos notas ascendentes cortas (quinta), timbre redondo
    'correct': lambda: mix(note(E5, 0.14, total=0.26, amp=0.45, decay=14), note(B5, 0.18, start=0.08, total=0.26, amp=0.5, decay=12)),
    # Error: dos notas graves descendentes, suaves (sin zumbido)
    'incorrect': lambda: mix(note(G4, 0.16, total=0.3, amp=0.42, decay=11, partials=((1, 1.0), (2, 0.1))),
                             note(E4, 0.2, start=0.1, total=0.3, amp=0.42, decay=10, partials=((1, 1.0), (2, 0.1)))),
    # Sesión perfecta: arpegio mayor ascendente con brillo final
    'perfect': lambda: mix(*[note(f, 0.32, start=i * 0.08, total=0.62, amp=0.4, decay=7) for i, f in enumerate((C5, E5, G5, C6))],
                           note(E6, 0.3, start=0.32, total=0.62, amp=0.18, decay=8)),
    # Lección completada: acorde cálido que se abre
    'lesson_complete': lambda: mix(*[note(f, 0.75, start=i * 0.05, total=0.8, amp=0.32, decay=3.6) for i, f in enumerate((C4, E4, G4, C5))],
                                   note(G5, 0.5, start=0.25, total=0.8, amp=0.16, decay=5)),
    # Nodo desbloqueado: soplo suave + campanita
    'node_unlock': lambda: mix(soft_noise(0.25, total=0.42), note(A5, 0.25, start=0.14, total=0.42, amp=0.35, decay=9),
                               note(E6, 0.2, start=0.2, total=0.42, amp=0.15, decay=11)),
    # Vida perdida: golpe apagado y tono que cae
    'life_lost': lambda: mix(note(A3, 0.12, total=0.36, amp=0.5, decay=22, partials=((1, 1.0),)), glide(440, 300, 0.3, start=0.04, total=0.36, amp=0.25, decay=5)),
    # Vida recuperada: tono que sube suavemente + nota final
    'life_recovered': lambda: mix(glide(400, 700, 0.28, total=0.42, amp=0.28, decay=3), note(A5, 0.2, start=0.22, total=0.42, amp=0.3, decay=10)),
    # Gemas: dos destellos agudos cristalinos
    'gem_reward': lambda: mix(note(E6, 0.16, total=0.34, amp=0.3, decay=16, partials=((1, 1.0), (2.76, 0.2))),
                              note(G6, 0.2, start=0.1, total=0.34, amp=0.3, decay=14, partials=((1, 1.0), (2.76, 0.2)))),
    # Racha: tres notas rápidas ascendentes, cálidas
    'streak': lambda: mix(*[note(f, 0.22, start=i * 0.07, total=0.42, amp=0.4, decay=10) for i, f in enumerate((D5, F5, A5))]),
    # Ascenso de liga: cuatro notas ascendentes y acorde final (sin trompetas)
    'league_promoted': lambda: mix(*[note(f, 0.22, start=i * 0.09, total=0.8, amp=0.36, decay=9) for i, f in enumerate((C5, E5, G5))],
                                   *[note(f, 0.45, start=0.3, total=0.8, amp=0.28, decay=4.5) for f in (C6, E5, G5)]),
}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for name, make in SOUNDS.items():
        path, dur, size = save(name, make())
        total += size
        assert 0.1 <= dur <= 1.0, (name, dur)
        print(f'{name:16s} {dur * 1000:5.0f} ms  {size / 1024:5.1f} KB')
    print(f'TOTAL {total / 1024:.1f} KB')
