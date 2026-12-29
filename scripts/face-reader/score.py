"""The music and most effects, synthesized at 90 beats a minute, the app's own interface sounds, and the voices."""

import numpy as np
import soundfile
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

import ending
from picture import FPS, inputs_file
from script import RATE, speech, starts
from stories import ASKED, CUTS, ENDING, LENGTH, TAPS

BEAT = 20 / FPS
# Bass note and chord. "angry" starts in minor and turns to major when the app answers.
BRIGHT = [(48, (60, 64, 67, 71)), (45, (60, 64, 67, 69)), (41, (60, 65, 69, 72)), (43, (59, 62, 67, 74))]
SLY = [(45, (57, 60, 64, 69)), (45, (57, 62, 65, 69)), (41, (57, 60, 65, 69)), (40, (56, 59, 64, 68))]
# Frames where the groove enters, and where the app names what it found.
GROOVE = {'photo': 120, 'angry': 180, 'guess': 100}
FOUND = {'photo': (180, 220), 'angry': (240, 290, 320), 'guess': (340, 370, 400)}
ANSWER = {'photo': 260, 'angry': 360, 'guess': 440}
SCAN = {'photo': 120, 'angry': 180, 'guess': 300}


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def time(seconds):
    return np.arange(int(RATE * seconds)) / RATE


def filtered(sound, kind, at):
    return sosfilt(butter(2, at, kind, fs=RATE, output='sos'), sound)


def marimba(note, seconds=1.2):
    t = time(seconds)
    rings = ((1, 1, 5), (3.93, .35, 14), (9.2, .1, 40))
    return sum(a * np.exp(-t * d) * np.sin(2 * np.pi * pitch(note) * r * t) for r, a, d in rings) * np.minimum(1, t / .0015)


def bell(note, seconds=2.):
    t = time(seconds)
    rings = ((1, 1, 2.2), (2, .5, 3), (3.01, .28, 4.5), (4.2, .14, 6))
    return sum(a * np.exp(-t * d) * np.sin(2 * np.pi * pitch(note) * r * t) for r, a, d in rings) * np.minimum(1, t / .002)


def pad(notes, seconds):
    t = time(seconds)
    sound = sum(np.sin(2 * np.pi * pitch(note + detune) * k * t + note * k) / k ** 1.7
                for note in notes for detune in (-.05, .05) for k in range(1, 6))
    return filtered(sound, 'low', 1500) * np.minimum(1, t / .3) * np.minimum(1, (seconds - t) / .4)


def bass(note):
    t = time(.5)
    return (np.sin(2 * np.pi * pitch(note) * t) + .4 * np.sin(4 * np.pi * pitch(note) * t)) * np.exp(-t * 4.5) * np.minimum(1, t / .004) \
        * np.minimum(1, (.5 - t) / .03)


def kick():
    t = time(.35)
    return np.sin(2 * np.pi * np.cumsum(50 + 90 * np.exp(-t * 30)) / RATE) * np.exp(-t * 10) * np.minimum(1, t / .001)


def pop(note):
    t = time(.12)
    return np.sin(2 * np.pi * np.cumsum(pitch(note) * (1 + .7 * np.exp(-t * 60))) / RATE) * np.exp(-t * 34) * np.minimum(1, t / .002)


class Score:
    def __init__(self, story):
        self.rng = np.random.default_rng(6)
        self.length = int(RATE * LENGTH[story] / FPS)
        self.music, self.drums, self.effects = (np.zeros((self.length + RATE * 4, 2)) for _ in range(3))

    @staticmethod
    def add(bus, sound, at, level, side=0.):
        i = int(at * RATE)
        if i < 0:
            sound, i = sound[-i:], 0
        sound = sound[:max(0, len(bus) - i)]
        bus[i:i + len(sound)] += sound[:, None] * level * np.sqrt([.5 * (1 - side), .5 * (1 + side)])

    def noise(self, seconds):
        return self.rng.normal(0, 1, int(RATE * seconds))

    def clap(self):
        t = time(.2)
        return filtered(self.noise(.2), 'band', [900, 5000]) * (np.exp(-t * 28) + .6 * np.exp(-np.abs(t - .012) * 300))

    def hat(self):
        return filtered(self.noise(.06), 'high', 8000) * np.exp(-time(.06) * 70)

    def swell(self, seconds):
        t = time(seconds)
        return filtered(self.noise(seconds), 'band', [500, 5200]) * (t / seconds) ** 2.6 * np.minimum(1, (seconds - t) / .03)

    def app(self, name, at, level):
        sound, rate = soundfile.read(inputs_file(f'sounds/{name}.wav'), always_2d=True)
        sound = resample_poly(sound.mean(1), RATE, rate)
        self.add(self.effects, sound / max(1e-6, np.abs(sound).max()), at, level)


def tune(s, story, end):
    groove, answer = GROOVE[story] / FPS, ANSWER[story] / FPS
    chords = SLY if story == 'angry' else BRIGHT
    for bar in range(int(np.ceil((end - .01) / (4 * BEAT)))):
        start = bar * 4 * BEAT
        root, chord = (BRIGHT if start >= answer - .01 else chords)[bar % 4]
        s.add(s.music, pad(chord, min(4 * BEAT + .3, end - start + .1)), start, .028)
        for i, k in enumerate((0, 2, 1, 3, 2, 1, 3, 2)):
            at = start + i * BEAT / 2
            if at >= end - .05 or (at < groove - .01 and i not in (0, 3, 6)):
                continue
            s.add(s.music, marimba(chord[k] + 12), at, .11 if i % 4 else .16, .4 * (-1) ** i)
        for b in range(4):
            at = start + b * BEAT
            if at >= end - .05:
                break
            if at < groove - .01:
                if story == 'photo' and b % 2 == 0:  # the opening walks on tiptoe until the app takes over
                    s.add(s.music, bass(root - 12 * (root > 47)), at, .16)
                continue
            s.add(s.music, bass(root - 12 * (root > 47)), at, .23)
            quiet = at >= end - 2 * BEAT  # the last two beats step back for the ending
            if b % 2 == 0:
                s.add(s.drums, kick(), at, .30 if quiet else .48)
            elif not quiet:
                s.add(s.drums, s.clap(), at, .12)
            s.add(s.drums, s.hat(), at + BEAT / 2, .06, .3)
            if at >= answer - .01 and not quiet:
                s.add(s.drums, s.hat(), at + BEAT / 4, .03, -.3)
                s.add(s.drums, s.hat(), at + BEAT * .75, .035, -.3)


def touches(s, story, voice):
    for cut in CUTS[story][:1] + (ANSWER[story],):
        s.add(s.effects, s.swell(.35), cut / FPS - .35, .07)
    s.app('scan-sparkle', SCAN[story] / FPS, .30)
    for i, at in enumerate(FOUND[story]):
        s.app('ui-tap', at / FPS, .45)
        s.add(s.effects, bell((76, 79, 84)[i], 1.4), at / FPS, .07, (i - 1) * .4)
    s.app('result-reveal', ANSWER[story] / FPS, .38)
    for tap in TAPS[story]:
        s.app('ui-tap', tap / FPS, .8)
    if story == 'photo':
        s.app('capture-shutter', 50 / FPS, .55)
        s.app('story-page', 376 / FPS, .40)
    if story == 'angry':
        for i, ask in enumerate(ASKED):
            s.add(s.effects, pop(74 + 3 * i), ask[3] / FPS, .28, (-1) ** (i + 1) * .3)
    if story == 'guess':
        heard = starts(story, voice, 'options')
        for i, k in enumerate((2, 5, 9)):
            s.add(s.effects, pop(72 + 4 * i), heard[k] / FPS, .24)
        for i in range(2):
            s.add(s.effects, marimba(96, .3), (256 + 20 * i) / FPS, .10)
        s.app('scan-ready', 584 / FPS, .45)


def close(s, story, end):
    s.add(s.effects, s.swell(BEAT), end - BEAT, .08)
    s.add(s.drums, kick(), end, .55)
    s.add(s.music, pad((48, 60, 64, 67, 74), LENGTH[story] / FPS - end + 1.5), end, .036)
    for i, note in enumerate((72, 76, 79, 83, 84)):
        s.add(s.music, marimba(note, 2.), end + i * BEAT / 4, .17, (i - 2) * .2)
    s.app('scan-sparkle', end + 14 / FPS, .22)
    button = end + ending.BUTTON / FPS
    s.add(s.effects, pop(79), button, .22)
    s.add(s.music, marimba(84, 2.), button, .16)
    s.add(s.music, marimba(91, 2.), button + BEAT / 2, .10)
    s.add(s.music, bass(48), button, .22)


def write_score(path, story, voice):
    s, end = Score(story), ENDING[story] / FPS
    tune(s, story, end)
    touches(s, story, voice)
    close(s, story, end)

    room = s.rng.normal(0, 1, (int(RATE * 1.2), 2)) * np.exp(-time(1.2) * 5)[:, None]
    room /= np.sqrt((room ** 2).sum(0))

    def in_room(bus, wet):
        return bus + wet * np.stack([fftconvolve(bus[:, i], room[:, i])[:len(bus)] for i in range(2)], 1)
    film = (in_room(s.music, .22) + in_room(s.drums, .06) + in_room(s.effects, .18))[:s.length]

    says = np.zeros(s.length)
    for sound, at in speech(story, voice):
        i = int(at * RATE)
        sound = sound[:s.length - i]
        says[i:i + len(sound)] += sound
    says = filtered(says, 'high', 75)
    under = 1 - .55 * np.clip(sosfilt(butter(1, 3.5, fs=RATE, output='sos'), np.abs(says)) / .035, 0, 1)
    film = np.tanh(film / np.abs(film).max() * 1.3) * .46 * under[:, None]
    film += (says + .04 * fftconvolve(says, room[:, 0])[:s.length])[:, None]
    n = int(.6 * RATE)
    film[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    film = np.tanh(film * 1.1)
    soundfile.write(path, film / np.abs(film).max() * .89, RATE)
