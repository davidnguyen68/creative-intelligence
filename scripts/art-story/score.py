"""Music and effects for both cuts, synthesized here: no recordings, samples or borrowed tunes."""

import wave

import numpy as np

from story import CUTS

RATE = 48000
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


def pluck(note, length=0.5):
    t = span(length)
    f = hz(note)
    return shaped(sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (7 + 5 * k)) / k ** 1.4 for k in range(1, 7)))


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


def chop():
    t = span(0.35)
    ring = sum(np.sin(2 * np.pi * f * t) for f in (1870, 2630, 3910)) * np.exp(-t * 16) * 0.16
    return shaped(ring + NOISE.standard_normal(len(t)) * np.exp(-t * 60) * 0.25, 0.001)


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


def thunder():
    t = span(2.0)
    rumble = lowpass(NOISE.standard_normal(len(t)), 160) * 9
    crack = lowpass(NOISE.standard_normal(len(t)), 3500) * np.exp(-t * 16) * 0.7
    return shaped(rumble * np.exp(-t * 1.8) * (1 + 0.5 * np.sin(2 * np.pi * 5 * t)) * 0.6 + crack, 0.005, 0.4)


def growl():
    t = span(1.1)
    f = 92 - 30 * t
    phase = 2 * np.pi * np.cumsum(f) / RATE
    tone = sum(np.sin(k * phase) / k for k in range(1, 12))
    rough = 1 + 0.6 * np.sin(2 * np.pi * 27 * t)
    voice = lowpass(tone * rough + NOISE.standard_normal(len(t)) * 0.5, 750)
    return shaped(voice * np.sin(np.pi * np.clip(t / 1.1, 0, 1)) ** 0.6 * 0.55, 0.03, 0.2)


def scratch():
    t = span(0.55)
    rate = 900 * np.abs(np.sin(2 * np.pi * 3.2 * t)) + 120
    phase = 2 * np.pi * np.cumsum(rate) / RATE
    body = np.sign(np.sin(phase)) * 0.25 + lowpass(NOISE.standard_normal(len(t)), 4000) * 0.9
    return shaped(body * np.abs(np.sin(2 * np.pi * 3.2 * t)) ** 0.5, 0.002, 0.05)


def buzzer():
    t = span(0.75)
    tone = sum(np.sign(np.sin(2 * np.pi * f * t)) for f in (98, 104)) / 2
    return shaped(lowpass(tone, 1500) * np.where((t > 0.24) & (t < 0.31), 0, 1), 0.005, 0.08)


class Mix:
    def __init__(self, seconds):
        self.left_right = np.zeros((int(seconds * RATE), 2))

    def add(self, at, signal, gain=1.0, pan=0.0):
        start = int(at * RATE)
        part = signal[:max(0, len(self.left_right) - start)] * gain
        self.left_right[start:start + len(part), 0] += part * (1 - max(0, pan))
        self.left_right[start:start + len(part), 1] += part * (1 + min(0, pan))


def sneaking(mix, first, last, root=45):
    """A tiptoeing minor line with a clock under it."""
    beat = 0.5
    line = [0, 7, 3, 7, 5, 8, 7, 2]
    i = 0
    while first + i * beat < last - 0.05:
        at = first + i * beat
        mix.add(at, pluck(root + line[i % 8]), 0.34)
        mix.add(at + beat / 2, pluck(root + 24 + line[(i + 2) % 8], 0.25), 0.13, 0.3)
        mix.add(at, tick(), 0.12, -0.4)
        mix.add(at + beat / 2, tick(), 0.06, 0.4)
        i += 1


def waltz(mix, first, last, gain=1.0):
    """A bright tune for the answer."""
    beat = 0.36
    tune = [76, 79, 84, 83, 79, 81, 77, 81, 86, 84, 83, 79]
    chords = [(48, 64, 67), (43, 62, 67), (41, 65, 69), (43, 62, 71)]
    i = 0
    while first + i * beat < last - 0.2:
        at = first + i * beat
        mix.add(at, bell(tune[i % len(tune)], 1.0), 0.2 * gain, 0.2 if i % 2 else -0.2)
        bass, *upper = chords[(i // 3) % 4]
        if i % 3 == 0:
            mix.add(at, pluck(bass, 0.6), 0.36 * gain)
        else:
            for note in upper:
                mix.add(at, pluck(note, 0.3), 0.1 * gain)
        i += 1
    mix.add(first, pad([48, 55, 64], max(1.0, last - first)), 0.12 * gain)


def effects(mix, cut):
    for at in cut['slams'].values():
        mix.add(at - 0.28, whoosh(0.3), 0.35)
        mix.add(at, thud(), 0.75)
        mix.add(at, chop(), 0.6)
    for name, (grab, drop) in cut['drags'].items():
        mix.add(grab, pop(), 0.45)
        mix.add(drop - 0.35, whoosh(0.4), 0.16)
        mix.add(drop, thud(), 0.3)
        for i, note in enumerate((84, 88, 91, 96)):
            mix.add(drop + 0.04 + i * 0.05, bell(note, 0.9), 0.13, (i - 1.5) / 3)
        if name == 'lion':
            mix.add(drop, growl(), 0.85)
        if name == 'tinman':
            mix.add(drop, chop(), 0.35)
    for at, *_ in cut['chips']:
        mix.add(at, pop(), 0.3)


def build(name):
    cut = CUTS[name]
    mix = Mix(cut['length'])
    effects(mix, cut)
    if name == 'rival':
        broke = cut['burst'][0]
        mix.add(0.0, growl(), 0.8)
        mix.add(broke - 0.3, whoosh(0.5), 0.5)
        mix.add(broke, thunder(), 0.5)
        mix.add(broke, thud(), 0.8)
        mix.add(broke, chop(), 0.5)
        for i, note in enumerate((91, 88, 84, 79, 76)):  # the friends scatter
            mix.add(broke + 0.08 + i * 0.07, bell(note, 0.8), 0.16, (i - 2) / 3)
        lion = cut['drags']['lion'][1]
        sneaking(mix, 1.4, lion - 0.1)
        miss = cut['miss']
        mix.add(miss['grab'], pop(), 0.45)
        mix.add(miss['drop'], buzzer(), 0.45)
        mix.add(miss['home'] - 0.25, whoosh(0.3), 0.2)
        right = cut['covers']['oz'][0][0]
        waltz(mix, lion + 0.35, cut['end'], 0.9)
        mix.add(cut['covers_from'], whoosh(0.4), 0.3)
        mix.add(right, pop(), 0.5)
        for i, note in enumerate((72, 76, 79, 84, 88)):
            mix.add(right + 0.05 + i * 0.07, bell(note), 0.22)
    else:
        wrong = cut['covers']['frankenstein'][-1][0]
        picked = cut['covers']['frankenstein'][0][0]
        right = cut['covers']['oz'][0][0]
        mix.add(0.0, pad([33, 40, 45], picked + 0.6), 0.3)
        for at in cut['flashes']:
            mix.add(at, thunder(), 0.42)
        sneaking(mix, 0.75, picked, 43)
        mix.add(picked, pop(), 0.5)
        for note in (45, 52, 57, 60):  # a grand, certain chord
            mix.add(picked + 0.05, pad([note], 2.0), 0.16)
        for i in range(4):  # a heartbeat while the next piece comes
            for lag in (0, 0.18):
                mix.add(picked + 0.35 + i * 0.6 + lag, thud(), 0.22)
        # The music is cut off as the lion lands.
        lion = cut['drags']['lion'][1]
        mix.left_right[int((lion + 0.02) * RATE):] = 0
        mix.add(lion, growl(), 0.9)
        mix.add(lion + 0.12, scratch(), 0.42)
        mix.add(lion, thud(), 0.5)
        mix.add(lion + 0.9, pluck(57), 0.35)
        mix.add(lion + 1.3, pluck(60), 0.35)
        mix.add(right, pop(), 0.5)
        for i, note in enumerate((72, 76, 79, 84, 88)):
            mix.add(right + 0.05 + i * 0.07, bell(note), 0.2)
        # Pieces placed after the cut-off sound again.
        for grab, drop in (cut['drags'][n] for n in ('tinner', 'smith', 'toto')):
            mix.add(grab, pop(), 0.4)
            mix.add(drop, thud(), 0.28)
            mix.add(drop + 0.04, bell(91, 0.8), 0.14)
        for at in (9.6,):
            mix.add(at, pop(), 0.3)
        waltz(mix, right + 0.45, cut['end'])
    # The end card.
    end = cut['end']
    mix.add(end, whoosh(0.6), 0.3)
    for i, note in enumerate((60, 67, 72, 76, 79, 84)):
        mix.add(end + 0.08 + i * 0.09, bell(note, 2.2), 0.2, (i - 2.5) / 5)
    mix.add(end + 0.1, pad([48, 55, 64, 67], cut['length'] - end - 0.1), 0.2)
    mix.add(end + 1.35, bell(96, 1.5), 0.12)
    return mix.left_right


def write(name, path):
    sound = build(name)
    # Even out the level, then keep a margin under full scale for the lossy encode.
    sound /= np.sqrt(np.mean(sound ** 2))
    sound = np.tanh(sound * 0.19) * 0.82
    fade = int(0.25 * RATE)
    sound[-fade:] *= np.linspace(1, 0, fade)[:, None]
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes((sound * 32767).astype('<i2').tobytes())
