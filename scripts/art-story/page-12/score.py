"""Music and effects, synthesized here: no recordings, samples or borrowed tunes.

The only recorded sound is the quiet room tone of the three generated clips, laid under their own pictures.
"""

import subprocess
import wave

import numpy as np

from plan import ALIVE_FROM, BOOK_FROM, END, FINISH, GAME, LAND, LENGTH, LIVE, LEAVE, PATS, PHONE, PHONE_AGAIN, PULL, PUSH, ROOM, STEPS, TOUCH

RATE = 48000
BEAT = 0.5
BARS = [(48, 60, 64, 67), (45, 60, 64, 69), (41, 60, 65, 69), (43, 59, 62, 67)]
TUNE = [76, None, 79, 72, None, 76, 77, 76, 74, 74, None, 79, 76, 79, 84, 81, None, 76, 77, 81, 79, 74, None, 71]


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def span(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def shaped(signal, attack=0.004, release=0.03):
    a, r = int(attack * RATE), int(release * RATE)
    signal[:a] *= np.linspace(0, 1, a)
    signal[-r:] *= np.linspace(1, 0, r)
    return signal


def lowpass(signal, cutoff):
    spectrum = np.fft.rfft(signal)
    f = np.fft.rfftfreq(len(signal), 1 / RATE)
    return np.fft.irfft(spectrum / (1 + (f / cutoff) ** 4), len(signal))


def pluck(note, length):
    t = span(length)
    f = hz(note)
    return shaped(sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (7 + 5 * k)) / k ** 1.4 for k in range(1, 7)))


def bell(note, length):
    t = span(length)
    f = hz(note)
    parts = ((1, 1.0, 3.0), (2.0, 0.35, 4.5), (2.99, 0.18, 6), (5.4, 0.06, 9))
    return shaped(sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * d) for m, a, d in parts))


def pad(notes, length):
    t = span(length)
    out = sum(np.sin(2 * np.pi * hz(n) * (1 + d) * t) for n in notes for d in (-0.002, 0.002))
    return shaped(out / len(notes) / 2, min(0.6, length / 3), min(0.8, length / 3))


def thud(noise):
    t = span(0.7)
    body = np.sin(2 * np.pi * (48 * t + 60 * (1 - np.exp(-t * 18)) / 18)) * np.exp(-t * 7)
    return shaped(body + lowpass(noise.standard_normal(len(t)), 900) * np.exp(-t * 22) * 1.4, 0.002)


def whoosh(noise, length):
    t = span(length)
    hiss = noise.standard_normal(len(t))
    swept = lowpass(hiss, 2600) - lowpass(hiss, 500)
    return shaped(swept * np.sin(np.pi * t / length) ** 2 * 0.8)


def tick():
    t = span(0.05)
    return shaped(np.sin(2 * np.pi * 2300 * t) * np.exp(-t * 140), 0.001, 0.005)


def pop():
    t = span(0.12)
    return shaped(np.sin(2 * np.pi * (420 * t + 2600 * t * t)) * np.exp(-t * 30), 0.002)


class Mix:
    def __init__(self, seconds):
        self.track = np.zeros((int(seconds * RATE), 2))

    def add(self, at, signal, gain, pan=0.0):
        start = int(at * RATE)
        part = signal[:max(0, len(self.track) - start)] * gain
        self.track[start:start + len(part), 0] += part * (1 - max(0, pan))
        self.track[start:start + len(part), 1] += part * (1 + min(0, pan))

    def chime(self, at, step, notes, length, gain, spread=0):
        """Bells one after another; spread sets them from left to right."""
        for j, note in enumerate(notes):
            self.add(at + j * step, bell(note, length), gain, (j - (len(notes) - 1) / 2) / spread if spread else 0.0)


def music():
    noise = np.random.default_rng(7)  # one seed, so every render sounds the same
    m = Mix(LENGTH)
    m.add(0.0, pad([45, 52, 57], PHONE + 0.3), 0.16)  # the book: one low, waiting chord
    m.add(PHONE - 0.12, whoosh(noise, 0.35), 0.22)
    m.chime(PHONE + 0.1, 0.11, (72, 76, 79, 84), 1.8, 0.2, 4)

    # a slow music-box waltz under the play, until the picture comes alive
    start, i = PHONE + 0.75, 0
    while start + i * BEAT < GAME + LIVE - 0.3:
        at, bar, note = start + i * BEAT, BARS[(i // 3) % 4], TUNE[i % 24]
        if note:
            m.add(at, bell(note, 1.6), 0.15, 0.15 if i % 2 else -0.15)
        if i % 3 == 0:
            m.add(at, pluck(bar[0], 0.9), 0.30)
        else:
            for low in bar[1:]:
                m.add(at, pluck(low, 0.4), 0.055)
        i += 1
    for b in range(int((GAME + LIVE - start) / (3 * BEAT))):
        m.add(start + b * 3 * BEAT, pad(BARS[b % 4], 1.9), 0.09)
    m.add(PUSH, whoosh(noise, 0.9), 0.16)

    landings = ((72, 76), (76, 81), (84, 88, 91))
    for name, notes, line in zip(STEPS, landings, (79, 83, 88)):
        touch, land = GAME + TOUCH[name], GAME + LAND[name]
        m.add(touch, pop(), 0.30)
        m.add(touch + 0.3, whoosh(noise, 0.8), 0.07)
        m.add(land, thud(noise), 0.42)
        m.add(land, tick(), 0.5)
        m.chime(land + 0.05, 0.09, notes, 1.5, 0.24)  # the piece clicks home, higher each time
        m.add(land + 0.55, bell(line, 1.2), 0.1)      # its line of the book appears

    m.add(GAME + FINISH, whoosh(noise, 0.7), 0.3)
    m.chime(GAME + LIVE - 0.1, 0.1, (60, 64, 67, 72, 76, 79, 84, 88), 2.6, 0.2, 6)
    m.add(GAME + LIVE - 0.1, pad([48, 55, 60, 64, 67], LEAVE - LIVE + 0.4), 0.26)
    m.chime(GAME + LIVE + 1.0, 0.45, (79, 84, 83, 79, 76, 79, 84), 1.8, 0.12)

    m.add(ROOM, whoosh(noise, 0.8), 0.16)
    m.add(ROOM, pad([45, 52, 60, 64], END - ROOM + 0.3), 0.2)
    for pat, gain in zip(PATS, (0.3, 0.24)):
        m.add(ROOM + pat, thud(noise), gain)
    m.chime(ROOM + PULL + 0.1, 0.3, (76, 72, 69), 1.8, 0.13)
    m.chime(END + 0.08, 0.1, (60, 67, 72, 76, 79, 84), 2.6, 0.17, 5)
    m.add(END, pad([48, 55, 64, 67], LENGTH - END), 0.22)
    return m.track


def room_tone(clip, begin, seconds, level):
    """The clip's own quiet sound, at a set level, with its ends faded."""
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-ss', str(begin), '-t', str(seconds), '-i', str(clip), '-vn', '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-'],
        capture_output=True, check=True).stdout
    tone = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    tone *= level / max(1e-6, np.sqrt(np.mean(tone ** 2)))
    n = int(0.25 * RATE)
    tone[:n] *= np.linspace(0, 1, n)[:, None]
    tone[-n:] *= np.linspace(1, 0, n)[:, None]
    return tone


def write(path, inputs):
    x = music()
    x = x / np.sqrt(np.mean(x ** 2)) * 0.17
    for name, at, seconds, begin, level in (
            ('book', 0, PHONE, BOOK_FROM, 0.06),
            ('phone', PHONE, GAME - PHONE, 0, 0.04),
            ('alive', GAME + LIVE, LEAVE - LIVE, 0, 0.045),
            ('phone', ROOM, END - ROOM, PHONE_AGAIN, 0.04)):
        tone = room_tone(inputs / f'{name}.mp4', begin, seconds, level)
        i = int(at * RATE)
        j = min(len(x), i + len(tone))
        x[i:j] += tone[:j - i]
    x = np.tanh(x) * 0.8
    n = int(0.4 * RATE)
    x[-n:] *= np.linspace(1, 0, n)[:, None]
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes((x * 32767).astype('<i2').tobytes())
