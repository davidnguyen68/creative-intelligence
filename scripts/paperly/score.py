"""Original music and effects for the film, made from maths at 105 beats a minute."""

import numpy as np
import scipy.io.wavfile
import scipy.signal as signal

RATE = 48000
BEAT, FIRST_BEAT = 60 / 105, 0.07
# Film seconds of what the effects follow on screen.
CUES = dict(phone=1.02, scan=3.32, shutter=4.48, slide=4.84, next=5.6, create=6.52, sweep=6.62, done=7.72,
            share=9.16, sheet=9.44, chime=9.80, wipe=10.30, rise=10.66, stop=10.95, button=11.49)
CHORDS = [(45, (57, 60, 64)), (41, (57, 60, 65)), (48, (55, 60, 64)), (43, (55, 59, 62))]
RIFFS = [[(0, 76), (0.75, 74), (1.5, 72), (2.5, 76), (3, 79), (3.75, 76)],
         [(0, 77), (0.75, 76), (1.5, 72), (2.5, 69), (3, 72), (3.5, 74)]]
BASS = [(0, 0.7), (0.75, 0.5), (1.5, 0.8), (2.5, 0.45), (3, 0.8)]


def clock(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def decay(t, attack, fall):
    return np.minimum(t / attack, 1) * np.exp(-t / fall)


def band(x, low, high):
    return signal.sosfilt(signal.butter(2, [low, high], 'band', fs=RATE, output='sos'), x)


class Track:
    def __init__(self, seconds):
        self.sound = np.zeros((int(seconds * RATE), 2))

    def put(self, sound, at, gain=1.0, pan=0.0):
        i = int(at * RATE)
        if 0 <= i < len(self.sound):
            sound = sound[:len(self.sound) - i]
            for side, share in enumerate((1 - pan, 1 + pan)):
                self.sound[i:i + len(sound), side] += sound * gain * np.sqrt(share)


class Kit:
    def __init__(self, seed=9):
        self.random = np.random.default_rng(seed)

    def noise(self, n):
        return self.random.normal(0, 1, n)

    def burst(self, seconds, low, high, attack, fall):
        t = clock(seconds)
        return band(self.noise(len(t)), low, high) * decay(t, attack, fall)

    def kick(self):
        t = clock(0.32)
        thump = np.sin(2 * np.pi * (48 * t + 110 / 38 * (1 - np.exp(-38 * t)))) * decay(t, 0.002, 0.11)
        return thump + 0.12 * self.burst(0.32, 1500, 6000, 0.0005, 0.006)

    def hat(self, fall=0.035):
        t = clock(0.12)
        high = signal.butter(4, 7500, 'high', fs=RATE, output='sos')
        return signal.sosfilt(high, self.noise(len(t))) * decay(t, 0.0007, fall)

    def clap(self):
        t = clock(0.25)
        hands = sum(np.where(t >= at, np.exp(-np.maximum(t - at, 0) / fall), 0)
                    for at, fall in ((0, 0.006), (0.010, 0.006), (0.021, 0.07)))
        return band(self.noise(len(t)), 900, 4200) * hands * 0.5

    def pad(self, notes, seconds):
        t = clock(seconds)
        tone = sum(np.sin(2 * np.pi * pitch(note) * (1 + off) * t + self.random.uniform(0, 6))
                   for note in notes for off in (-0.0016, 0.0017))
        return tone * np.minimum(t / 0.12, 1) * np.minimum((seconds - t) / 0.15, 1)

    def whoosh(self, seconds, low, high):
        _, t, bins = signal.stft(self.noise(int(seconds * RATE)), RATE, nperseg=1024)
        f = np.maximum(np.fft.rfftfreq(1024, 1 / RATE), 20)[:, None]
        bins *= np.exp(-((np.log2(f / np.geomspace(low, high, len(t))) / 0.55) ** 2))
        air = signal.istft(bins, RATE, nperseg=1024)[1][:int(seconds * RATE)]
        air *= np.sin(np.pi * np.linspace(0, 1, len(air)) ** 1.5) ** 1.4
        return air / abs(air).max()


def pluck(frequency, fall=0.28, bright=1.0):
    t = clock(0.9)
    return (np.sin(2 * np.pi * frequency * t) * np.exp(-t / fall)
            + 0.45 * bright * np.sin(2 * np.pi * 3.93 * frequency * t) * np.exp(-t / 0.05)
            + 0.12 * np.sin(4 * np.pi * frequency * t) * np.exp(-t / 0.14)) * np.minimum(t / 0.002, 1)


def bass(frequency, seconds):
    t = clock(seconds)
    tone = sum(a * np.sin(2 * np.pi * k * frequency * t) for k, a in ((1, 1), (2, 0.35), (3, 0.12)))
    return tone * decay(t, 0.006, 0.5) * np.minimum((seconds - t) / 0.03, 1)


def bell(partials, seconds=1.4):
    t = clock(seconds)
    return sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / fall) for f, a, fall in partials) * np.minimum(
        t / 0.0015, 1)


def music(kit, seconds):
    drums, tones = Track(seconds), Track(seconds)
    duck = np.ones(len(drums.sound))
    for k in range(int(seconds / BEAT) + 1):
        t = FIRST_BEAT + k * BEAT
        drums.put(kit.kick(), t, 0.85)
        dip = duck[int(t * RATE):][:int(0.22 * RATE)]
        np.minimum(dip, np.linspace(0.35, 1, int(0.22 * RATE))[:len(dip)], out=dip)
        drums.put(kit.hat(), t + BEAT / 2, 0.16, 0.2)
        drums.put(kit.hat(0.02), t + BEAT / 4, 0.055, -0.3)
        drums.put(kit.hat(0.02), t + BEAT * 3 / 4, 0.07, -0.2)
        if k % 2:
            drums.put(kit.clap(), t, 0.34)
    for bar in range(int(seconds / (4 * BEAT)) + 1):
        t, (root, chord) = FIRST_BEAT + bar * 4 * BEAT, CHORDS[bar % 4]
        for at, length in BASS:
            tones.put(bass(pitch(root), length * BEAT), t + at * BEAT, 0.42)
        tones.put(kit.pad(chord, 4 * BEAT), t, 0.035)
        for at, note in RIFFS[bar % 2]:
            drums.put(pluck(pitch(note)), t + at * BEAT, 0.17, 0.25)
            drums.put(pluck(pitch(note), bright=0.3), t + (at + 0.75) * BEAT, 0.04, -0.5)
    drums.sound += tones.sound * duck[:, None]
    # The band stops on the end card and only a last chord rings on.
    after = np.arange(len(drums.sound)) / RATE - CUES['stop']
    drums.sound *= (1 - np.clip(after / 0.03, 0, 1))[:, None]
    drums.put(kit.kick(), CUES['stop'], 0.8)
    drums.put(kit.pad((57, 60, 64, 69), 2.1), CUES['stop'], 0.05)
    for k, note in enumerate((69, 72, 76, 81)):
        drums.put(pluck(pitch(note), 0.7, 0.4), CUES['stop'] + k * 0.012, 0.13, (-1) ** k * 0.3)
    return drums.sound


def effects(kit, seconds):
    out = Track(seconds)
    for k in range(15):
        out.put(kit.burst(0.03, 7000, 14000, 0.001, 0.012), CUES['scan'] + k * 0.054,
                0.34 if k % 2 else 0.24, (-1) ** k * 0.2)
    for late, gain, low, high in ((0, 0.9, 1800, 7000), (0.045, 0.35, 900, 3000), (0.12, 0.75, 1200, 5200)):
        out.put(kit.burst(0.09, low, high, 0.0006, 0.014), CUES['shutter'] + late, gain)
    out.put(kit.whoosh(0.42, 900, 300), CUES['slide'] - 0.08, 0.16)
    out.put(kit.whoosh(0.55, 420, 1700), CUES['phone'], 0.20, 0.35)
    for name in ('next', 'create', 'share'):
        out.put(kit.burst(0.06, 600, 4500, 0.0005, 0.009), CUES[name], 0.95)
    out.put(kit.whoosh(0.92, 600, 11000), CUES['sweep'], 0.33)
    out.put(bell([(1046.5, 1, 0.45), (1568, 0.5, 0.32), (2093, 0.32, 0.22), (4190, 0.12, 0.08)]),
            CUES['done'], 0.17)
    out.put(kit.whoosh(0.28, 1400, 500), CUES['sheet'] - 0.04, 0.12)
    out.put(pluck(1318.5, 0.35, 0.2), CUES['chime'], 0.07, 0.1)
    out.put(pluck(1760, 0.35, 0.2), CUES['chime'] + 0.07, 0.08, 0.1)
    out.put(kit.whoosh(0.42, 350, 5200), CUES['wipe'] - 0.06, 0.36)
    drops = np.random.default_rng(4)
    for _ in range(16):
        length = 0.05 + 0.05 * drops.random()
        t, f = clock(length), drops.uniform(380, 1300)
        drop = np.sin(2 * np.pi * f * (t + 2.6 * t * t / length)) * decay(t, 0.002, length * 0.35)
        out.put(drop, CUES['wipe'] + 0.10 + 0.42 * drops.random() ** 1.3, drops.uniform(0.04, 0.13),
                drops.uniform(-0.7, 0.7))
    out.put(kit.whoosh(0.5, 300, 1300), CUES['rise'], 0.15)
    t = clock(0.13)
    out.put(np.sin(2 * np.pi * (420 * t + 1900 * t * t)) * decay(t, 0.002, 0.045), CUES['button'], 0.32)
    return out.sound


def write_score(path, seconds):
    kit = Kit()
    mix = music(kit, seconds) * 0.62 + effects(kit, seconds)
    t = clock(0.5)
    room = np.random.default_rng(1).normal(0, 1, (len(t), 2)) * np.exp(-t / 0.11)[:, None]
    echo = signal.fftconvolve(mix, room, axes=0)[:len(mix)]
    mix = np.tanh(mix + echo / abs(echo).max() * 0.07)
    fade = int(0.35 * RATE)
    mix[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None]
    mix[:96] *= np.linspace(0, 1, 96)[:, None]
    scipy.io.wavfile.write(path, RATE, (mix / abs(mix).max() * 0.80 * 32767).astype(np.int16))
