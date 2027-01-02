"""The growing jig for "Start the party", synthesized here: no recordings, samples or borrowed tunes.

One fiddle starts alone in an echoing room. Each guest who lands brings one more
player in on that beat, so the tune is the count of guests you can hear.
"""

import wave
from functools import lru_cache

import numpy as np

from plan import BAR, CHORD, END, FIN, LAND, LENGTH, LIVE, QUAVER, RUN, TOUCH, UPBEAT, bars, held, players, third_below

RATE = 48000
BED = 1.8  # the chord held under the end card
NOISE = np.random.default_rng(7)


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


def hiss(count):
    return np.random.default_rng(count).standard_normal(count)


@lru_cache(None)
def fiddle(note, length):
    t = span(length + 0.05)
    wobble = 1 + 0.006 * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - 0.1) / 0.12, 0, 1)
    phase = 2 * np.pi * np.cumsum(hz(note) * wobble) / RATE
    f = hz(note)
    # a bowed string: every harmonic, lifted where a violin's body rings
    tone = sum(
        np.sin(k * phase) / k * (1 + 1.1 * np.exp(-(((k * f - 2700) / 900) ** 2)) + 0.6 * np.exp(-(((k * f - 500) / 200) ** 2)))
        for k in range(1, 16) if k * f < 9000
    )
    bow = lowpass(hiss(len(t)), 5000) * 0.05
    return shaped(lowpass(tone, 4200) * (1 - 0.3 * np.exp(-t * 35)) + bow, 0.018, 0.05)


@lru_cache(None)
def cello(note, length=0.46):
    t = span(length)
    f = hz(note)
    tone = sum(np.sin(2 * np.pi * f * k * t) / k ** 1.5 for k in range(1, 10)) * np.exp(-t * 4.2)
    return shaped(lowpass(tone, 1000), 0.008, 0.07)


@lru_cache(None)
def drum(low=True):
    t = span(0.34 if low else 0.13)
    first = 84 if low else 170
    body = np.sin(2 * np.pi * (first * t + 38 * (1 - np.exp(-t * 30)) / 30)) * np.exp(-t * (12 if low else 36))
    skin = lowpass(hiss(len(t)), 2200) * np.exp(-t * 45) * 0.9
    return shaped(body + skin, 0.002, 0.02)


@lru_cache(None)
def clap(seed=0):
    t = span(0.24)
    noise = hiss(len(t) + seed)[:len(t)]
    band = lowpass(noise, 3600) - lowpass(noise, 850)
    hands = sum(np.exp(-np.clip(t - d, 0, None) * 65) * (t >= d) for d in (0, 0.012, 0.025))
    return shaped(band * hands * 0.5, 0.001, 0.03)


@lru_cache(None)
def flute(note, length):
    t = span(length + 0.04)
    wobble = 1 + 0.004 * np.sin(2 * np.pi * 5 * t) * np.clip((t - 0.12) / 0.15, 0, 1)
    phase = 2 * np.pi * np.cumsum(hz(note) * wobble) / RATE
    tone = np.sin(phase) + 0.22 * np.sin(2 * phase) + 0.07 * np.sin(3 * phase)
    noise = hiss(len(t))
    breath = (lowpass(noise, 6000) - lowpass(noise, 2200)) * (0.05 + 0.25 * np.exp(-t * 40))
    return shaped(tone + breath, 0.028, 0.05)


@lru_cache(None)
def squeeze(notes, length=0.3):
    """An accordion chord: two reeds a little apart on every note."""
    t = span(length)
    reeds = sum(
        np.sin(2 * np.pi * hz(n) * (1 + d) * k * t) / k
        for n in notes for d in (-0.004, 0.004) for k in (1, 2, 3, 5, 7)
    )
    return shaped(lowpass(reeds / len(notes), 3000), 0.02, 0.06)


@lru_cache(None)
def jingle(hard=False):
    t = span(0.17)
    ring = sum(np.sin(2 * np.pi * f * t + p) for p, f in enumerate((2450, 3320, 4180, 5230, 6150)))
    noise = hiss(len(t))
    return shaped((ring * 0.3 + (noise - lowpass(noise, 5000)) * 0.5) * np.exp(-t * (30 if hard else 42)), 0.001, 0.02)


def bell(note, length=1.4):
    t = span(length)
    f = hz(note)
    parts = ((1, 1.0, 3.0), (2.0, 0.35, 4.5), (2.99, 0.18, 6), (5.4, 0.06, 9))
    return shaped(sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * d) for m, a, d in parts))


def pad(notes, length):
    t = span(length)
    out = sum(np.sin(2 * np.pi * hz(n) * (1 + d) * t) for n in notes for d in (-0.002, 0.002))
    return shaped(out / len(notes) / 2, min(0.6, length / 3), min(0.8, length / 3))


def thud():
    t = span(0.7)
    body = np.sin(2 * np.pi * (48 * t + 60 * (1 - np.exp(-t * 18)) / 18)) * np.exp(-t * 7)
    return shaped(body + lowpass(NOISE.standard_normal(len(t)), 900) * np.exp(-t * 22) * 1.4, 0.002)


def whoosh(length=0.45):
    t = span(length)
    noise = NOISE.standard_normal(len(t))
    swept = lowpass(noise, 2600) - lowpass(noise, 500)
    return shaped(swept * np.sin(np.pi * t / length) ** 2 * 0.8)


def tick():
    t = span(0.05)
    return shaped(np.sin(2 * np.pi * 2300 * t) * np.exp(-t * 140), 0.001, 0.005)


def pop():
    t = span(0.12)
    return shaped(np.sin(2 * np.pi * (420 * t + 2600 * t * t)) * np.exp(-t * 30), 0.002)


class Mix:
    def __init__(self, seconds):
        self.left_right = np.zeros((int(seconds * RATE), 2))

    def add(self, at, signal, gain=1.0, pan=0.0):
        start = int(at * RATE)
        if start < 0:
            return
        part = signal[:max(0, len(self.left_right) - start)] * gain
        self.left_right[start:start + len(part), 0] += part * (1 - max(0, pan))
        self.left_right[start:start + len(part), 1] += part * (1 + min(0, pan))


def build():
    """The whole soundtrack. Player n+1 comes in as guest n lands, on a beat."""
    mix = Mix(LENGTH)
    room = Mix(LENGTH)  # the lone fiddle, kept apart so its echo can fade as the room fills
    for i, note in enumerate((69, 71, 73)):
        room.add(i * QUAVER, fiddle(note, QUAVER * 0.92), 0.27)
    for k, (notes, name) in enumerate(bars()):
        at = UPBEAT + k * BAR
        wait = notes is RUN  # the band stops for the last guest: the fiddle is alone in the room again
        for i, note, quavers in held(notes):
            t = at + i * QUAVER
            n = 1 if wait else players(at + i // 3 * 3 * QUAVER)
            lead = fiddle(note, quavers * QUAVER * 0.92)
            (room if n == 1 else mix).add(t, lead, 0.27 if n == 1 else 0.3 + 0.02 * n, -0.12)
            if n >= 5:
                mix.add(t, flute(note + 12, quavers * QUAVER * 0.9), 0.2, 0.3)
            if n >= 8:
                mix.add(t, fiddle(third_below(note), quavers * QUAVER * 0.92), 0.3, 0.25)
        for half in (0, 1) if not wait else ():
            root, fifth, chord = CHORD[name if name != 'GA' else 'GA'[half]]
            t = at + half * 3 * QUAVER
            n = players(t)
            if n >= 2:
                mix.add(t, cello(fifth if half else root), 0.7)
            if n >= 3:
                mix.add(t, drum(True), 0.9)
                mix.add(t + 2 * QUAVER, drum(False), 0.6)
            if n >= 4:
                mix.add(t, clap(half), 0.9, 0.2 - 0.4 * half)
            if n >= 6:
                mix.add(t, squeeze(chord), 0.32, -0.3)
                mix.add(t + 2 * QUAVER, squeeze(chord, 0.16), 0.18, -0.3)
            if n >= 7:
                for q in range(3):
                    mix.add(t + q * QUAVER, jingle(q == 0), 0.6 if q == 0 else 0.36, 0.35)
    # an empty room answers the fiddle; the answer fades as guests come in
    dry = room.left_right
    echo = np.zeros_like(dry)
    for delay, gain in ((0.19, 0.42), (0.31, 0.3), (0.47, 0.2), (0.66, 0.12)):
        shift = int(delay * RATE)
        echo[shift:] += dry[:-shift] * gain
    mix.left_right += dry + echo
    # the same clicks as a piece gives in the other films
    rise = ((74, 78), (76, 81), (78, 83), (81, 86), (83, 88), (86, 90), (86, 90, 93, 98))
    for k, (a, z) in enumerate(zip(TOUCH, LAND)):
        mix.add(a, pop(), 0.22)
        mix.add(a + 0.3, whoosh(0.8), 0.05)
        mix.add(z, thud(), 0.5)
        mix.add(z, tick(), 0.4)
        for j, note in enumerate(rise[k]):
            mix.add(z + 0.04 + j * 0.08, bell(note, 1.3), 0.15)
    mix.add(FIN, whoosh(0.7), 0.2)
    # the last chord, then the end card's bells
    for note, pan in ((74, -0.2), (81, 0.2), (86, 0)):
        mix.add(END, fiddle(note, 1.1), 0.4, pan)
    mix.add(END, cello(38, 1.4), 1.0)
    mix.add(END, squeeze((62, 66, 69), 1.0), 0.22)
    mix.add(END, drum(True), 0.7)
    mix.add(END, clap(), 0.4)
    for q in range(4):
        mix.add(END + q * 0.07, jingle(True), 0.25, 0.3)
    for j, note in enumerate((62, 69, 74, 78, 81, 86)):
        mix.add(END + 0.5 + j * 0.1, bell(note, 2.6), 0.16, (j - 2.5) / 5)
    for j, note in enumerate((74, 78, 81, 86)):
        mix.add(END + 1.4 + j * 0.12, bell(note, 1.6), 0.12, (1.5 - j) / 4)
    mix.add(END + 0.2, pad([38, 50, 57, 62, 66, 69], LENGTH - END + 0.8), BED)  # the film's own fade ends it
    return mix.left_right


def write(path):
    sound = build()
    # One fixed gain for the whole film, so the tune is heard to grow.
    loud = np.sqrt(np.mean(sound[int(LIVE * RATE):int(END * RATE)] ** 2))
    sound = np.tanh(sound / loud * 0.24) * 0.85
    fade = int(0.4 * RATE)
    sound[-fade:] *= np.linspace(1, 0, fade)[:, None]
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes((sound * 32767).astype('<i2').tobytes())
