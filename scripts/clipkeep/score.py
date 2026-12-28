"""Original music, tap sounds and voice mix at 100 beats a minute: 15 film frames per beat."""

import numpy as np
import scipy.io.wavfile
from scipy.signal import fftconvolve, resample_poly

RATE, BEAT, FPS, SECONDS = 48000, .6, 25, 25.8
LENGTH = int(RATE * SECONDS)
# Voice file and the film frame where the line begins.
LINES = {name: [(f'{name}-hook', 4), ('gone', 80), ('copy', 152), ('open', 212), ('saved', 318),
                (f'{name}-watch', 386), ('end', 510)] for name in ('dog', 'cat', 'raccoon')}
KEY = {'dog': 0, 'cat': -3, 'raccoon': 2}  # semitones from C
C, AM, F, G = (60, 64, 67, 72), (57, 60, 64, 69), (53, 57, 60, 65), (55, 59, 62, 67)
# One chord per bar of 4 beats. The ending begins on bar 8 with the home chord, straight after the chord that
# leads to it; bar 9 changes chord halfway.
BARS = (C, AM, F, G, C, AM, F, G, C, F, C)
LAST_G = 38


def chord(beat):
    return G if LAST_G <= beat < LAST_G + 2 else BARS[min(len(BARS) - 1, int(beat // 4))]


def clock(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def low_pass(x, cutoff):
    spectrum = np.fft.rfft(x)
    return np.fft.irfft(spectrum / (1 + (np.fft.rfftfreq(len(x), 1 / RATE) / cutoff) ** 4), len(x))


def high_pass(x, cutoff):
    return x - low_pass(x, cutoff)


def pluck(note, seconds):
    t = clock(seconds)
    tone = sum(np.sin(2 * np.pi * pitch(note) * k * t) * np.exp(-t * (6 + 4 * k)) / k for k in range(1, 7))
    return tone * (1 - np.exp(-t * 900))


def bell(note):
    t = clock(.7)
    turn = 2 * np.pi * pitch(note) * t
    tone = np.sin(turn) + .5 * np.sin(2.01 * turn) * np.exp(-t * 5) + .25 * np.sin(3.98 * turn) * np.exp(-t * 14)
    return tone * np.exp(-t * 7) * (1 - np.exp(-t * 1500))


def bass(note, seconds):
    t = clock(seconds)
    turn = 2 * np.pi * pitch(note) * t
    return np.tanh(1.8 * (np.sin(turn) + .35 * np.sin(2 * turn))) * np.exp(-t * 4) * np.minimum(1, (seconds - t) * 90)


def deep(note, seconds, fall):
    t = clock(seconds)
    return np.sin(2 * np.pi * pitch(note) * t) * np.exp(-t * fall) * np.minimum(1, t / .01)


class Score:
    def __init__(self, name):
        self.key = KEY[name]
        self.random = np.random.default_rng(4)
        self.tracks = {track: np.zeros((LENGTH, 2)) for track in ('drum', 'bass', 'keys', 'effects')}

    def add(self, track, sound, beat, gain, pan=0):
        """Everything is placed by beat, never by film frame, so no sound can land between beats."""
        i = round(beat * BEAT * RATE)
        sound = sound[:max(0, LENGTH - i)]
        for side, share in enumerate((1 - pan, 1 + pan)):
            self.tracks[track][i:i + len(sound), side] += sound * gain * np.sqrt(.5 * share) * 1.2

    def noise(self, t):
        return self.random.standard_normal(len(t))

    def kick(self):
        t = clock(.28)
        thump = np.sin(2 * np.pi * (48 * t + 22 * (1 - np.exp(-t * 34)) / 1.6)) * np.exp(-t * 11)
        return thump + .25 * np.exp(-t * 400) * self.noise(t)

    def clap(self):
        t = clock(.2)
        return high_pass(self.noise(t), 1100) * (np.exp(-t * 26) + .5 * np.exp(-((t - .012) / .004) ** 2))

    def shaker(self):
        t = clock(.07)
        return high_pass(self.noise(t), 8000) * np.minimum(1, t / .012) * np.exp(-t * 55)

    def tap(self):
        t = clock(.06)
        tone = np.sin(2 * np.pi * 1500 * t * np.exp(-t * 8)) * np.exp(-t * 90)
        return tone + .5 * high_pass(self.noise(t), 3000) * np.exp(-t * 260)

    def sweep(self, seconds):
        t = clock(seconds)
        noise, fall = self.noise(t), (1 - t / seconds) ** 2
        return high_pass(noise, 900) * fall * .5 + high_pass(noise, 4000) * fall * (t / seconds) * .5

    def pad(self, notes, beat, gain, seconds, attack, release):
        t, sound = clock(seconds), 0
        for note in notes:
            for detune in (-.05, .05):
                turn = 2 * np.pi * pitch(note + self.key + detune) * t
                sound = sound + np.sin(turn + note) + .35 * np.sin(2 * turn) + .12 * np.sin(3 * turn)
        shape = np.minimum(1, t / attack) * np.minimum(1, (seconds - t) / release)
        self.add('keys', sound * shape / len(notes) / 2, beat, gain)

    def strum(self, beat, notes, gain, seconds=.9, pan=0):
        for i, note in enumerate(notes):
            self.add('keys', pluck(note + self.key, seconds), beat + i * .012, gain, pan)

    def ring(self, note, beat, gain, pan=0):
        self.add('keys', bell(note + self.key), beat, gain, pan)

    def ripple(self, first, end, gain):
        for i in range(int((end - first) * 2)):
            beat = first + i / 2
            note = chord(beat)[(0, 2, 1, 3, 2, 3, 1, 2)[i % 8]] + 12
            self.add('keys', pluck(note + self.key, .55), beat, gain, (-.35, .35)[i % 2])

    def drums(self, first, end, full):
        for beat in range(first, end):
            place = beat % 4
            if place in (0, 2):
                self.add('drum', self.kick(), beat, .62)
            if full and place in (1, 3):
                self.add('drum', self.clap(), beat, .17)
            if full and place == 2:
                self.add('drum', self.kick(), beat + 1.5, .3)
            self.add('drum', self.shaker(), beat, .05, .25)
            self.add('drum', self.shaker(), beat + .5, .085, .25)

    def bass_line(self, first, end):
        for bar in range(first, end, 2):
            root = chord(bar)[0] - 24
            root += self.key + (12 if root < 33 else 0)
            for later, seconds, up in ((0, .42, 0), (.75, .2, 0), (1.5, .22, 12)):
                if bar + later < end:
                    self.add('bass', bass(root + up, seconds), bar + later, .2)

    def hook(self):
        self.strum(0, (48, 60, 64, 67), .12, 1.6)
        self.ripple(1, 5, .10)
        self.pad(C, 0, .13, 3.0, .05, .3)

    def gone(self):
        """The music drops to one low note at beat 5, and the rewind ends exactly on beat 10."""
        t = clock(1.5)
        fall = np.sin(2 * np.pi * (44 * t + 4 * (1 - np.exp(-t * 9)))) * np.exp(-t * 2.4)
        self.add('effects', fall, 5, .42)
        self.pad((45, 52, 57), 5, .17, 2.5, .3, .6)
        self.add('keys', pluck(69 + self.key, 1.4), 6.5, .06, -.3)
        self.add('keys', pluck(64 + self.key, 1.4), 8, .06, .3)
        t = clock(.6)
        wobble = .55 + .45 * np.sin(2 * np.pi * (9 * t + 14 * t * t))
        self.add('effects', high_pass(self.noise(t), 1500) * (t / .6) ** 2 * wobble, 9, .16)

    def demo(self):
        """Beat 14: the app opens. 21: saved. 25: the video plays."""
        self.ripple(10, 14, .11)
        self.pad(F, 10, .10, 1.3, .1, .2)
        self.pad(G, 12, .10, 2.5, .1, .3)
        self.drums(12, 21, full=False)
        self.bass_line(14, 21)
        self.ripple(14, 21, .085)
        self.drums(21, 30, full=True)
        self.bass_line(21, 30)
        self.ripple(21, 30, .085)
        for beat in (16, 20, 24):
            self.pad(chord(beat), beat, .10, 2.45, .08, .3)
        for beat in range(17, 28):
            if beat % 4:
                self.strum(beat + beat % 2 / 2, [note + 12 for note in chord(beat)[1:]], .045, .35)
        for beat in (12.5, 17, 24.5):
            self.add('effects', self.tap(), beat, .55)
        self.ring(chord(13)[2] + 24, 13, .10)
        for i, note in enumerate((60, 64, 67, 72, 76, 79, 84)):
            self.ring(note + 12, 17.5 + i * .5, .028 + .006 * i, (-.4, .4)[i % 2])
        for i, note in enumerate((69, 76, 81, 84)):
            self.ring(note, 21 + i * .02, .13)

    def lead_in(self):
        """Beats 28 to 32: the drums stop at 30 and the sound breathes out, so the ending has room to land."""
        self.pad(G, 28, .13, 2.38, .2, .6)
        for i, note in enumerate((67, 71, 74, 79)):
            self.add('keys', pluck(note + self.key, .7), 30 + i * .5, .07 + .012 * i, (-.3, .3)[i % 2])
        t = clock(1.12)
        breath = low_pass(high_pass(self.noise(t), 500), 4500)
        self.add('effects', breath * (t / 1.12) ** 2.2 * np.minimum(1, (1.12 - t) / .22), 30, .09)

    def ending(self):
        self.add('drum', self.kick(), 32, .75)
        self.add('bass', deep(36 + self.key, 1.6, 1.8), 32, .42)
        self.strum(32, (48, *C), .12, 2.0)
        self.pad(C, 32, .17, 2.45, .03, .3)
        self.add('effects', self.sweep(.9), 32, .10)
        self.ripple(33, 36, .075)
        self.ring(79, 34, .075)
        self.ring(76, 35.5, .075)
        self.drums(34, 40, full=False)
        self.bass_line(36, 40)
        self.pad(F, 36, .13, 1.35, .08, .2)
        self.strum(36, (53, 65, 69, 72), .09, 1.2)
        self.pad(G, 38, .13, 1.25, .08, .2)
        self.strum(38, (55, 67, 71, 74), .09, 1.2)
        self.ripple(38, 40, .075)
        self.ripple(36, 38, .075)
        self.add('effects', self.tap(), 38, .25)
        self.add('drum', self.kick(), 40, .7)
        self.strum(40, (48, *C), .13, 2.4)
        self.pad(C, 40, .17, 1.75, .03, 1.1)
        self.add('bass', deep(36 + self.key, 1.7, 1.9), 40, .4)
        for beat, note in ((40, 79), (40.5, 84), (41, 88)):
            self.ring(note, beat, .12)

    def room(self):
        t = clock(1.5)
        shape = np.exp(-t * 4.2) * np.minimum(1, t / .012)
        room = np.stack([low_pass(self.noise(t), 5200) * shape for _ in range(2)], 1)
        return room / np.sqrt((room ** 2).sum(0))


def read_line(path):
    """One narrator line at 48 kHz, trimmed, without rumble, and as loud as the others."""
    rate, x = scipy.io.wavfile.read(path)
    x = x / 32768
    heard = np.where(abs(x) > .012)[0]
    x = resample_poly(x[max(0, heard[0] - int(.02 * rate)):heard[-1] + int(.12 * rate)], RATE, rate)
    x = high_pass(x, 75)
    x *= .115 / np.sqrt((x[abs(x) > .02] ** 2).mean())
    fade = int(.03 * RATE)
    x[-fade:] *= np.linspace(1, 0, fade)
    return x


def speaking(voice):
    """0 to 1: how far the music should step back for the narrator."""
    step, window = 480, np.hanning(42)
    level = np.convolve((abs(voice) > .01).astype(float)[::step], window / window.sum(), 'same')
    return np.minimum(1, np.interp(np.arange(len(voice)), np.arange(len(level)) * step, level) * 1.6)[:, None]


def write_score(path, name, voices):
    score = Score(name)
    for part in (score.hook, score.gone, score.demo, score.lead_in, score.ending):
        part()
    voice = np.zeros(LENGTH)
    for line, frame in LINES[name]:
        i = int(frame / FPS * RATE)
        sound = read_line(voices / f'{line}.wav')[:LENGTH - i]
        voice[i:i + len(sound)] += sound
    room = score.room()

    def echo(x, gain):
        return x + gain * np.stack([fftconvolve(x[:, i], room[:, i])[:LENGTH] for i in range(2)], 1)

    quiet, tracks = speaking(voice), score.tracks
    melody = echo(tracks['keys'], .34) + echo(tracks['effects'], .18)
    music = np.tanh((melody * (1 - .42 * quiet) + (tracks['drum'] + tracks['bass']) * (1 - .30 * quiet)) * 1.05)
    fade = np.minimum(1, (SECONDS - np.arange(LENGTH) / RATE) / .5)[:, None] ** 1.5
    mix = (music * .62 + echo(np.stack([voice, voice], 1), .035) * 1.45) * fade
    scipy.io.wavfile.write(path, RATE, (mix * .85 / abs(mix).max() * (2 ** 31 - 1)).astype(np.int32))
