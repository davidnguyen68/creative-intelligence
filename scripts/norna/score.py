"""The music and effects, synthesized without recordings or samples at 90 beats a minute, and the narrator."""

import numpy as np
import soundfile
from scipy.signal import butter, fftconvolve, sosfilt

from ending import BUTTON
from picture import FPS
from script import RATE, speech
from stories import ENDING, LENGTH, TAP, TURNS

BEAT = 20 / FPS
CHORDS = [[45, 57, 60, 64, 71], [41, 53, 57, 60, 67], [48, 55, 60, 64, 67], [43, 55, 59, 62, 69]]


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def time(seconds):
    return np.arange(int(RATE * seconds)) / RATE


def filtered(sound, kind, at):
    return sosfilt(butter(2, at, kind, fs=RATE, output='sos'), sound)


class Score:
    def __init__(self, story):
        self.rng = np.random.default_rng(4)
        self.length = int(RATE * LENGTH[story] / FPS)
        self.music, self.drums, self.effects = (np.zeros((self.length + RATE * 4, 2)) for _ in range(3))

    def noise(self, n):
        return self.rng.normal(0, 1, n)

    @staticmethod
    def add(bus, sound, at, level, side=0.):
        i = int(at * RATE)
        if i < 0:
            sound, i = sound[-i:], 0
        sound = sound[:max(0, len(bus) - i)]
        bus[i:i + len(sound)] += sound[:, None] * level * np.sqrt([.5 * (1 - side), .5 * (1 + side)])

    def pluck(self, note, seconds=2.2):
        t, sound = time(seconds), 0
        for detune in (-.03, .035):  # hammered string pairs are never quite in tune with each other
            for k in range(1, 9):
                sound = sound + np.exp(-t * (1.8 + .9 * k)) * np.sin(
                    2 * np.pi * pitch(note + detune) * k * np.sqrt(1 + .0003 * k * k) * t + k) / k ** 1.35
        return sound * np.minimum(1, t / .002) + filtered(self.noise(len(t)), 'high', 2500) * np.exp(-t * 160) * .12

    def swell(self, seconds):
        t = time(seconds)
        return filtered(self.noise(len(t)), 'band', [500, 5200]) * (t / seconds) ** 2.6 * np.minimum(1, (seconds - t) / .03)

    def high_drum(self, tone):
        t = time(.35)
        rings = ((1, .9, 16), (2, .5, 20), (3, .3, 28), (4.02, .12, 36))
        return (sum(a * np.sin(2 * np.pi * tone * r * t) * np.exp(-t * d) for r, a, d in rings) * np.minimum(1, t / .001)
                + filtered(self.noise(len(t)), 'band', [1800, 7000]) * np.exp(-t * 190) * .35)

    def shaker(self):
        t = time(.09)
        return filtered(self.noise(len(t)), 'high', 6500) * np.exp(-t * 55)


def bell(note, seconds=3.):
    t = time(seconds)
    rings = ((1, 1, 1.5), (2.0, .5, 2.2), (3.01, .28, 3.5), (4.2, .14, 5), (5.4, .08, 7))
    return sum(a * np.exp(-t * d) * np.sin(2 * np.pi * pitch(note) * r * t) for r, a, d in rings) * np.minimum(1, t / .002)


def pad(notes, seconds, cut):
    t = time(seconds)
    sound = sum(np.sin(2 * np.pi * pitch(note + detune) * k * t + note * k) / k ** 1.5
                for note in notes for detune in (-.06, .05) for k in range(1, 7))
    return filtered(sound, 'low', cut) * np.minimum(1, t / .7) * np.minimum(1, (seconds - t) / .9)


def low_drum():
    t = time(.6)
    phase = 2 * np.pi * np.cumsum(82 + 46 * np.exp(-t * 16)) / RATE
    return (np.sin(phase) + .25 * np.sin(2 * phase)) * np.exp(-t * 7.5) * np.minimum(1, t / .003)


def tune(s, story, end):
    drums_in = TAP[story] / FPS if story != 'person' else TURNS[story][0] / FPS
    drums_out = end - 4 * BEAT  # nothing rushes through the last bar before the ending
    for bar in range(int(np.ceil((end - .1) / (4 * BEAT)))):
        start, chord = bar * 4 * BEAT, CHORDS[bar % 4]
        early = start < drums_in
        s.add(s.music, pad(chord, min(4 * BEAT + 1, end - start + .35), 700 if early else 1250), start, .030 if early else .036)
        for i in range(8):
            at = start + i * BEAT / 2
            if at >= end - .05:
                break
            if at < drums_in:
                plays = i in ((0, 3, 4, 6) if story == 'person' else (0, 3, 6))
            else:
                plays = (at < drums_out and i != 7) or i in (0, 4)
            if plays:
                lift = 12 if i == 3 and start >= drums_in - 4 * BEAT else 0
                s.add(s.music, s.pluck(chord[1:][(0, 2, 1, 3, 2, 1, 3, 2)[i]] + 12 + lift), at,
                      .075 if i % 4 else .105, .45 * (-1) ** i)
    for i in range(int(np.ceil((drums_out - .02 - drums_in) / (BEAT / 2)))):
        at, k = drums_in + i * BEAT / 2, i % 8
        if k in (0, 3, 6):
            s.add(s.drums, low_drum(), at, .28 if k else .42)
        if k in (2, 5, 7):
            s.add(s.drums, s.high_drum(440 if k == 7 else 392), at, .08 if k == 7 else .13, .18)
        if k % 2:
            s.add(s.drums, s.shaker(), at, .05, -.3)


def touches(s, story):
    tap, t = TAP[story] / FPS, time(.08)
    s.add(s.effects, filtered(s.noise(len(t)), 'band', [1500, 6000]) * np.exp(-t * 150)
          + .6 * np.sin(2 * np.pi * 170 * t) * np.exp(-t * 60), tap, .30)
    s.add(s.effects, s.swell(.55), tap - .55, .06)
    for i in range(3):  # the three cards fly to their places
        n = int(RATE * .16)
        s.add(s.effects, filtered(s.noise(n), 'band', [900, 4500]) * np.hanning(n), tap + .35 + i * .42, .10, (i - 1) * .5)
    for i, start in enumerate(TURNS[story]):
        side = (i - 1) * .4
        s.add(s.effects, s.swell(.4), start / FPS - .36, .07, side)
        s.add(s.effects, bell((76, 79, 84)[i]), start / FPS + .10, .10, side)
        s.add(s.effects, bell((88, 91, 96)[i], 1.6), start / FPS + .18, .035, -side)
    if story == 'rain':
        s.add(s.effects, bell(79, .7), .1, .16)  # the message arrives
        s.add(s.effects, bell(86, .7), .18, .12)
        t = time(.3)                             # and is deleted
        s.add(s.effects, np.sin(2 * np.pi * (150 * np.exp(-t * 9) + 60) * t) * np.exp(-t * 14), 34 / FPS, .30)
        n = 4 * RATE
        fall = np.stack([filtered(s.noise(n), 'band', [700, 7500]) for _ in range(2)], 1)
        s.effects[:n] += fall * .020 * np.minimum(1, (4 - np.arange(n) / RATE) / .35)[:, None]


def close(s, story, end):
    s.add(s.effects, s.swell(BEAT), end - BEAT, .10)
    s.add(s.drums, low_drum(), end, .55)         # one clear beat, then the last chord
    s.add(s.music, pad([48, 55, 60, 64, 67, 74], LENGTH[story] / FPS - end + 1.5, 1700), end, .045)
    for i, note in enumerate((60, 67, 72, 76, 79, 84)):
        s.add(s.music, s.pluck(note, 3.5), end + i * BEAT / 4, .13, (i - 2.5) * .2)
    button = end + BUTTON[story] / FPS
    s.add(s.effects, bell(84), button, .10)
    s.add(s.effects, bell(91), button + .09, .06)
    s.add(s.music, s.pluck(48, 3.5), button, .14)


def write_score(path, story, voice):
    s, end = Score(story), ENDING[story] / FPS
    tune(s, story, end)
    touches(s, story)
    close(s, story, end)

    n = int(RATE * 2.2)
    room = s.rng.normal(0, 1, (n, 2)) * np.exp(-np.arange(n) / RATE * 3)[:, None]
    room = sosfilt(butter(2, [220, 5200], 'band', fs=RATE, output='sos'), room, axis=0)
    room /= np.sqrt((room ** 2).sum(0))

    def in_room(bus, wet):
        return bus + wet * np.stack([fftconvolve(bus[:, i], room[:, i])[:len(bus)] for i in range(2)], 1)
    film = (in_room(s.music, .38) + in_room(s.drums, .12) + in_room(s.effects, .30))[:s.length]

    says = np.zeros(s.length)
    for sound, at in speech(story, voice):
        i = int(at * RATE)
        sound = sound[:s.length - i]
        says[i:i + len(sound)] += sound
    says = filtered(says, 'high', 75)
    under = 1 - .52 * np.clip(sosfilt(butter(1, 3.5, fs=RATE, output='sos'), np.abs(says)) / .035, 0, 1)
    film = film / np.abs(film).max() * .50 * under[:, None] + (says + .05 * fftconvolve(says, room[:, 0])[:s.length])[:, None]
    n = int(.7 * RATE)
    film[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    film = np.tanh(film * 1.1)
    soundfile.write(path, film / np.abs(film).max() * .89, RATE)
