"""The original music and all effects, synthesized, and the voice on top."""

import numpy as np
import soundfile
from scipy.signal import butter, sosfilt

from timeline import RATE

# Bass note and chord for four bars. The fight opens in minor and turns to major as it starts.
CHORDS = {
    'bright': [(48, (60, 64, 67, 72)), (45, (60, 64, 69, 72)), (41, (60, 65, 69, 72)), (43, (59, 62, 67, 74))],
    'bounce': [(48, (60, 64, 67, 76)), (43, (59, 62, 67, 74)), (45, (60, 64, 69, 76)), (41, (60, 65, 69, 77))],
    'sly': [(45, (57, 60, 64, 69)), (45, (57, 62, 65, 69)), (41, (57, 60, 65, 69)), (40, (56, 59, 64, 68))],
}


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def time(seconds):
    return np.arange(int(RATE * seconds)) / RATE


def filtered(sound, kind, at):
    return sosfilt(butter(2, at, kind, fs=RATE, output='sos'), sound)


def struck(note, seconds, rings, attack):
    t = time(seconds)
    return sum(a * np.exp(-t * d) * np.sin(2 * np.pi * pitch(note) * r * t) for r, a, d in rings) * np.minimum(1, t / attack)


def marimba(note, seconds=1.2):
    return struck(note, seconds, ((1, 1, 5), (3.93, .35, 14), (9.2, .1, 40)), .0015)


def bell(note, seconds):
    return struck(note, seconds, ((1, 1, 2.2), (2, .5, 3), (3.01, .28, 4.5), (4.2, .14, 6)), .002)


def pad(notes, seconds):
    t = time(seconds)
    sound = sum(np.sin(2 * np.pi * pitch(note + detune) * k * t + note * k) / k ** 1.7
                for note in notes for detune in (-.05, .05) for k in range(1, 6))
    return filtered(sound, 'low', 1500) * np.minimum(1, t / .3) * np.minimum(1, (seconds - t) / .4)


def bass(note):
    t = time(.5)
    return (np.sin(2 * np.pi * pitch(note) * t) + .4 * np.sin(4 * np.pi * pitch(note) * t)) * np.exp(-t * 4.5) \
        * np.minimum(1, t / .004) * np.minimum(1, (.5 - t) / .03)


def kick():
    t = time(.35)
    return np.sin(2 * np.pi * np.cumsum(50 + 90 * np.exp(-t * 30)) / RATE) * np.exp(-t * 10) * np.minimum(1, t / .001)


def pop(note):
    t = time(.12)
    return np.sin(2 * np.pi * np.cumsum(pitch(note) * (1 + .7 * np.exp(-t * 60))) / RATE) * np.exp(-t * 34) * np.minimum(1, t / .002)


class Score:
    def __init__(self, timeline):
        self.timeline = timeline
        self.rng = np.random.default_rng(6)
        self.length = int(RATE * timeline.length)
        # Hits are mixed in after the rest, or their peaks would turn the music down for the whole film.
        self.music, self.drums, self.effects, self.hits = (np.zeros((self.length + RATE * 4, 2)) for _ in range(4))

    @staticmethod
    def add(bus, sound, at, level, side=0.):
        i = int(at * RATE)
        if i < 0:
            sound, i = sound[-i:], 0
        sound = sound[:max(0, len(bus) - i)]
        bus[i:i + len(sound)] += sound[:, None] * level * np.sqrt([.5 * (1 - side), .5 * (1 + side)])

    def noise(self, seconds):
        return self.rng.normal(0, 1, int(RATE * seconds))

    def rustle(self, seconds, band, fade):
        return filtered(self.noise(seconds), 'band', band) * np.exp(-time(seconds) * fade)

    def clap(self):
        t = time(.2)
        return filtered(self.noise(.2), 'band', [900, 5000]) * (np.exp(-t * 28) + .6 * np.exp(-np.abs(t - .012) * 300))

    def hat(self):
        return filtered(self.noise(.06), 'high', 8000) * np.exp(-time(.06) * 70)

    def swell(self, seconds):
        t = time(seconds)
        return filtered(self.noise(seconds), 'band', [500, 5200]) * (t / seconds) ** 2.6 * np.minimum(1, (seconds - t) / .03)

    def tune(self):
        line, add = self.timeline, self.add
        beat, story = line.beat, line.story
        rolls = [(line.at(a), line.at(b), getattr(self, bus), level) for a, b, bus, level in story.get('drum_roll', [])]
        sly_until = line.at(story['sly_until']) if 'sly_until' in story else -9
        bars = int(round((line.finish - line.first_bar) / (4 * beat)))

        hushed = [(line.at(a), line.at(b)) for a, b in story.get('hush', [])]

        def quiet(at):
            return any(a <= at < b for a, b, *_ in rolls + hushed)
        for bar in range(bars):
            start = line.first_bar + bar * 4 * beat
            root, chord = CHORDS['sly' if start + 2 * beat < sly_until else story['chords']][(bar - bars) % 4]
            add(self.music, pad(chord, 4 * beat + .2), start, .026)
            for i, k in enumerate((0, 2, 1, 3, 2, 1, 3, 2)):
                at = start + i * beat / 2
                if not quiet(at):
                    add(self.music, marimba(chord[k] + 12), at, .13 if i % 2 else .19, .35 * (-1) ** i)
                    if i in (3, 6):
                        add(self.music, marimba(chord[3] + 24, .5), at + beat / 4, .05)
            for b in range(4):
                at = start + b * beat
                if quiet(at):
                    continue
                add(self.music, bass(root - 12 * (root > 47)), at, .24)
                add(self.music, bass(root), at + beat / 2, .13)
                add(self.drums, kick(), at, .46)
                if b % 2:
                    add(self.drums, self.clap(), at, .16)
                for part, level, side in ((.5, .07, .3), (.25, .025, -.3), (.75, .025, -.3)):
                    add(self.drums, self.hat(), at + part * beat, level, side)
        for a, b, bus, level in rolls:
            for at in np.arange(a, b - .05, .052):
                add(bus, self.rustle(.07, [180, 2600], 45), at, level * (.10 + .22 * (at - a) / (b - a)))
        add(self.music, pad((60, 64, 67, 76), 2.), line.finish, .03)
        add(self.music, bass(36), line.finish, .22)
        for note, level in ((72, .16), (76, .13), (79, .12), (84, .16)):
            add(self.music, marimba(note, 1.9), line.finish + (note - 72) * .012, level)

    def effect(self, kind, at):
        def add(sound, later, level, side=0.):
            self.add(self.hits if kind in ('heart', 'crash') else self.effects, sound, max(0, at + later), level, side)
        if kind == 'shutter':
            add(self.rustle(.05, [1800, 7000], 90), 0, .5)
            add(self.rustle(.05, [1800, 7000], 90), .08, .38)
        elif kind == 'pop':
            add(pop(76), 0, .28)
            add(pop(81), .07, .16)
        elif kind == 'sparkle':
            for i, note in enumerate((76, 79, 84, 88)):
                add(bell(note, 1.3), i * .07, .05, (i - 1.5) * .3)
        elif kind == 'whoosh':
            add(self.swell(.32), -.2, .11)
        elif kind == 'crunch':
            for later in (0, .2, .42):
                add(self.rustle(.05, [900, 4200], 70), later, .32)
        elif kind == 'scuffle':
            for later in np.arange(0, 2.3, .16):
                add(self.rustle(.09, [250, 1700], 38), later, .32, (-1) ** int(later * 9) * .4)
                add(pop(48 + int(later * 31) % 9), later + .06, .2)
        elif kind == 'thud':
            add(kick(), 0, .6)
            add(self.rustle(.12, [100, 600], 25), 0, .3)
        elif kind == 'heart':
            for later, level in ((0, 1), (.19, .7)):
                add(filtered(kick(), 'low', 160), later, level)
        elif kind == 'crash':
            t = time(1.1)
            # Driven hard, so a phone speaker that cannot play the low boom still gives its overtones.
            boom = np.sin(2 * np.pi * np.cumsum(48 + 130 * np.exp(-t * 12)) / RATE) * np.exp(-t * 3.5) * np.minimum(1, t / .001)
            add(np.tanh(3 * boom + 1.6 * self.rustle(1.1, [200, 5000], 9)), 0, .6)
            add(self.rustle(1.1, [4000, 12000], 4), 0, .2)
        elif kind == 'zap':
            t = time(.5)
            buzz = np.sign(np.sin(2 * np.pi * (70 + 30 * np.sin(t * 60)) * t))
            add(buzz * np.abs(filtered(self.noise(.5), 'band', [900, 5000])) * np.exp(-t * 3), 0, .34)
        elif kind == 'giggle':
            for i, note in enumerate((79, 83, 79, 84)):
                add(pop(note), i * .1, .2)
        elif kind == 'boing':
            t = time(.5)
            add(np.sin(2 * np.pi * np.cumsum(180 + 140 * np.exp(-t * 5) * np.sin(t * 55)) / RATE) * np.exp(-t * 7), 0, .3)
        elif kind == 'ring':
            for later in (0, .18, .36):
                add(bell(86, 1.6), later, .13)
        elif kind == 'alarm':
            for i in range(12):
                add(bell(96, .25), i * .055, .07)
        elif kind == 'sad':
            for i, note in enumerate((67, 66, 65)):
                add(marimba(note, .6), i * .24, .2)
        elif kind == 'slide':
            t = time(.35)
            add(np.sin(2 * np.pi * np.cumsum(260 + 900 * (t / .35) ** 2) / RATE) * np.sin(np.pi * t / .35) * .7, 0, .16)
        else:
            raise ValueError(f'unknown sound: {kind}')


def write_score(path, timeline, shutter):
    s = Score(timeline)
    s.tune()
    for cue, kind in timeline.story['sounds']:
        s.effect(kind, timeline.at(cue))
    for shot in timeline.story['shots']:
        for phone in shot['phones']:
            for cue, button in phone['taps']:
                s.effect('shutter' if button == shutter else 'pop', timeline.at(cue))

    says = np.zeros(s.length)
    for sound, at in timeline.speech:
        i = int(at * RATE)
        sound = filtered(sound, 'high', 75)[:s.length - i]
        says[i:i + len(sound)] += sound
    film = (s.music + s.drums + s.effects)[:s.length]
    under = 1 - .52 * np.clip(sosfilt(butter(1, 3.5, fs=RATE, output='sos'), np.abs(says)) / .05, 0, 1)
    film = np.tanh(film / np.abs(film).max() * 1.25) * .42 * under[:, None] + s.hits[:s.length] * .8 + says[:, None] * 1.25
    n = int(.5 * RATE)
    film[-n:] *= np.linspace(1, 0, n)[:, None]
    soundfile.write(path, np.tanh(film / np.abs(film).max() * 1.7) * .9, RATE)
