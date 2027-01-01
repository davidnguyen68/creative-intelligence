"""The sound of a clip, placed from its events: effects made from formulas, the cats' meow and a small band.

Only the meow and the sound font are recordings; both stay in the art folder.
"""
import wave

import numpy as np
import tinysoundfont as tsf
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
PIZ, BSN, XYL, TPT, UKE = 45, 70, 13, 56, 24
LEVELS = {'pluck': 3.2, 'lead': 1.7, 'low': 2., 'perc': 1.4, 'bell': 1.5, 'fx': 1., 'meow': 1.}
SENDS = {'pluck': .14, 'lead': .18, 'low': .04, 'perc': .1, 'bell': .22, 'fx': .1, 'meow': .16}


def tt(d): return np.arange(int(d * SR)) / SR
def midi(n): return 440.0 * 2 ** ((n - 69) / 12)
def db(x): return 10 ** (x / 20)


def fft_filter(x, fn):
    return np.fft.irfft(np.fft.rfft(x) * fn(np.fft.rfftfreq(len(x), 1 / SR)), len(x))


def lowpass(x, fc, order=2): return fft_filter(x, lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order)))
def highpass(x, fc, order=2): return fft_filter(x, lambda f: 1 - 1 / np.sqrt(1 + (f / fc) ** (2 * order)))
def bandpass(x, f0, q=2.0): return fft_filter(x, lambda f: 1 / np.sqrt(1 + (q * (f / f0 - f0 / np.maximum(f, 1e-3))) ** 2))
def noise(d, seed=0): return np.random.RandomState(seed).uniform(-1, 1, int(d * SR))


def whoosh(d=.5, vel=1.0, seed=3, lo=500, hi=3500, peak=.6):
    n = int(d * SR)
    t, src, out = np.arange(n) / SR, noise(d, seed), np.zeros(n)
    for i in range(9):
        pos = i / 8
        out += bandpass(src, lo * (hi / lo) ** pos, 2.2) * np.exp(-((t / d - (.15 + .7 * pos * peak / .6)) / .22) ** 2)
    return out * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5 * vel * .9


def boom(vel=1.0, d=1.6):
    t = tt(d)
    x = np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-t * 14)) / SR) * np.exp(-t * 3.2)
    return (x + lowpass(noise(d, 8), 240, 2) * np.exp(-t * 7) * .9) * vel


def tick(vel=1.0, f=2100):
    t = tt(.05)
    return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.3 * t)) * np.exp(-t * 130) * vel * .5


def woodblock(vel=1.0, f=1100):
    t = tt(.09)
    return (np.sin(2 * np.pi * f * t) + .4 * np.sin(2 * np.pi * f * 2.7 * t)) * np.exp(-t * 70) * vel * .6


def sweep(f0, f1, d, v=1., vib=0., curve=1.):
    t = tt(d)
    f = f0 * (f1 / f0) ** ((t / d) ** curve) * (1 + vib * np.sin(2 * np.pi * 7 * t))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.clip(t / .01, 0, 1) * np.clip((d - t) / .04, 0, 1) * v


def bloop(f0=330, f1=620, d=.13, v=1.):
    t = tt(d)
    return np.sin(2 * np.pi * np.cumsum(f0 + (f1 - f0) * (t / d) ** 1.6) / SR) * np.exp(-t * 16) * np.clip(t / .004, 0, 1) * v


def drag(d):
    t = tt(d)
    return bandpass(noise(d, int(d * 97)), 620, .8) * np.sin(np.pi * t / d) ** .8 * (.7 + .3 * np.sin(2 * np.pi * 9 * t))


def crunch():
    x = np.zeros(int(.34 * SR))
    for k, (s, f) in enumerate(((0, 900), (.03, 1900), (.07, 1300), (.12, 2400), (.17, 1500))):
        q = bandpass(noise(.07, 60 + k), f, 1.2) * np.exp(-tt(.07) * 55) * (1.3 - .2 * k)
        i = int(s * SR)
        x[i:i + len(q)] += q
    return x * 1.8


def bell(d=.6):
    t = tt(d)
    return (np.sin(2 * np.pi * 2050 * t) + .7 * np.sin(2 * np.pi * 2730 * t) + .4 * np.sin(2 * np.pi * 4100 * t)) * (.5 + .5 * np.sign(np.sin(2 * np.pi * 24 * t))) * np.clip((d - t) / .1, 0, 1) * .4


class Mix:
    """Effect buses, and the notes the band will play into them."""

    def __init__(self, dur, meows):
        self.n, self.bus, self.notes = int(dur * SR), {}, {}
        with wave.open(str(meows)) as w:
            x = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()) / 32768.
        x = x[int(1.83 * SR):int(2.33 * SR), 0]
        self.mew = x / np.abs(x).max()

    def _bus(self, name):
        if name not in self.bus:
            self.bus[name] = np.zeros((self.n, 2))
        return self.bus[name]

    def add(self, x, t, gain=1.0, pan=0.0, bus='fx'):
        b, s = self._bus(bus), int(round(t * SR))
        if s >= self.n:
            return
        if s < 0:
            x, s = x[-s:], 0
        x = x[:self.n - s]
        b[s:s + len(x), 0] += x * gain * np.cos((pan + 1) * np.pi / 4) * 1.414
        b[s:s + len(x), 1] += x * gain * np.sin((pan + 1) * np.pi / 4) * 1.414

    def meow(self, t, key, g=.6, pan=0., stretch=1.):  # the cat's own note is about E5, so key 76 plays it untouched
        i = np.arange(0, len(self.mew) - 1, midi(key) / 676. / stretch)
        x = np.interp(i, np.arange(len(self.mew)), self.mew).copy()
        f = min(len(x), int(.06 * SR))
        x[-f:] *= np.linspace(1, 0, f)
        self.add(x, t, g, pan, 'meow')

    def note(self, bus, prog, key, t, d, v=.8, pan=0.):
        if t < 0:
            d, t = d + t, 0
        self.notes.setdefault((bus, prog), []).append((t, max(.05, d), int(key), int(np.clip(v, 0, 1) * 127), pan))

    def drum(self, t, key, v=.6):
        self.note('perc', 'drum', key, t, .1, v)

    def play(self, font):
        for (bus, prog), notes in self.notes.items():
            synth = tsf.Synth(gain=-3, samplerate=SR)
            sid = synth.sfload(str(font))
            drum = prog == 'drum'
            pans = sorted({n[4] for n in notes})
            channel = {p: i if i < 9 else i + 1 for i, p in enumerate(pans)}
            for p, c in channel.items():
                synth.program_select(c, sid, 128 if drum else 0, 0 if drum else prog, drum)
                synth.control_change(c, 10, int(64 + 63 * p))
            events = sorted([(t, 1, k, v, p) for t, d, k, v, p in notes] + [(t + d, 0, k, v, p) for t, d, k, v, p in notes], key=lambda e: (e[0], e[1]))
            out, pos = [], 0
            for t, on, k, v, p in events:
                n = min(self.n, int(t * SR)) - pos
                if n > 0:
                    out.append(np.frombuffer(synth.generate(n), np.float32).copy())
                    pos += n
                synth.noteon(channel[p], k, v) if on else synth.noteoff(channel[p], k)
            if self.n > pos:
                out.append(np.frombuffer(synth.generate(self.n - pos), np.float32).copy())
            x = np.concatenate(out).reshape(-1, 2)[:self.n]
            self._bus(bus)[:len(x)] += x


def ambience(mix, show):
    """The quiet sound of a place; the board has none."""
    if show.scene == 'meadow':  # two birds, answering each other
        for k in range(int(show.length / 1.3) + 1):
            for j in range(2 + k % 2):
                mix.add(sweep(3100 + 500 * (k % 2), 4200 + 300 * (j % 2), .07, 1., .03), .3 + 1.3 * k + .11 * j, .05, (-.7, .7)[k % 2])
    elif show.scene == 'moon':  # a low hum and far twinkles
        t = tt(show.length)
        hum = (np.sin(2 * np.pi * 55 * t) + .6 * np.sin(2 * np.pi * 82.6 * t) * (.6 + .4 * np.sin(2 * np.pi * .35 * t))) * np.clip(np.minimum(t, show.length - t) / .6, 0, 1)
        mix.add(hum, 0, .07)
        for k in range(int(show.length / 1.9) + 1):
            mix.note('bell', XYL, (91, 98, 95, 100)[k % 4], .6 + 1.9 * k, .25, .22, (-.6, .5, .1, -.2)[k % 4])
    elif show.scene == 'kitchen':  # the pot bubbles and the flame breathes
        r = np.random.RandomState(40)
        flame = lowpass(noise(show.length, 41), 380) * (.8 + .2 * np.sin(2 * np.pi * 1.7 * tt(show.length)))
        mix.add(flame, 0, .09)
        at_ = .1
        while at_ < show.length - .1:
            f = r.uniform(170, 320)
            mix.add(bloop(f, f * 2.1, .07), at_, r.uniform(.07, .16), r.uniform(-.1, .5))
            at_ += r.uniform(.09, .3)


def score(mix, show):
    """Every event of the clip, as it sounds."""
    first = lambda kind: next((e['t'] for e in show.events if e['type'] == kind), None)
    if show.clock is not None:  # it ticks until it is shoved
        for k in range(1000):
            t = .05 + .5 * k
            if t >= min(show.length, show.go or show.length):
                break
            mix.add(tick(.7, 1900 if k % 2 else 1500), t, .34, -.5)
    ambience(mix, show)
    pokes = 0
    for e in show.events:
        t, kind, who = e['t'], e['type'], e['who']
        if kind == 'hear':
            mix.add(bell(.3), t, .5, -.5)
            mix.add(bloop(420, 700, .08), t + .06, .5, .1)
        elif kind in ('dart0', 'dart'):
            mix.add(tick(.7, 1900), t, .45)
        elif kind == 'huff':
            mix.add(tick(.6, 1300), t, .3)
        elif kind == 'idea':  # a thought, then on tiptoe; the tune stops when someone looks
            mix.add(bloop(260, 420, .12), t, .6)
            stop = next((q['t'] for q in show.events if q['type'] == 'glare' and q['t'] > t), show.length)
            for k, m in enumerate((45, 0, 52, 0, 51, 0, 50, 0, 45, 0, 52, 0)):
                at_ = t + .04 + k * .19
                if at_ < stop - .05 and m:
                    mix.note('pluck', PIZ, m, at_, .15, .9)
                    mix.note('low', BSN, m - 12, at_, .12, .65)
        elif kind == 'turn':
            mix.add(whoosh(.2, .5, seed=4, lo=300, hi=1800, peak=.5), t - .03, .3)
        elif kind == 'poke':
            mix.add(drag(.12), t, .9, -.3)
            mix.add(tick(.7, 900 + 160 * pokes), t, .7, -.3)
            mix.add(bell(.12), t + .02, .22, -.4)
            pokes += 1
        elif kind == 'boing':  # a springy take-off
            mix.add(sweep(220, 880, .3, 1., .04, .6), t, .35)
        elif kind == 'soar':  # away, higher and fainter, and one far twinkle
            mix.add(sweep(300, 2600, .8, 1., .02, .8), t, .3)
            mix.add(whoosh(.7, .6, seed=12, lo=500, hi=5200), t, .6)
            mix.note('bell', XYL, 96, t + .95, .2, .5)
            mix.note('bell', XYL, 103, t + 1.07, .3, .4)
        elif kind == 'plunge':  # the whistle of something coming down
            mix.add(sweep(2600, 500, .55, 1., .015), t, .32)
        elif kind == 'singe':  # something starts to sizzle, slowly louder
            hiss = highpass(noise(1.5, 31), 3200) * np.linspace(.15, 1, int(1.5 * SR)) ** 2
            mix.add(hiss * (.7 + .3 * np.sign(noise(1.5, 32))), t, .3)
            for k in range(7):
                mix.add(tick(.8, 2500 + 260 * ((k * 3) % 5)), t + .25 + .18 * k * (1 - .04 * k), .2)
        elif kind == 'glare':
            mix.add(bloop(300, 210, .12), t, .6)
        elif kind == 'blink':
            mix.add(tick(.6, 1500), t + .03, .35)
        elif kind == 'flick':
            mix.add(tick(.5, 2200), t, .25, .2)
        elif kind == 'tock':
            mix.add(tick(.6, 1500), t, .3, .2)
        elif kind == 'wind':
            mix.add(sweep(190, 420, .32, 1., .03), t, .3, .1)
            for k in range(6):
                mix.note('perc', 'drum', 38, t + .03 + .05 * k, .04, .12 + .07 * k)
        elif kind == 'shove':
            mix.add(whoosh(.32, .8, seed=int((t - .1) * 7) + 2, lo=350, hi=5200, peak=.5), t - .1, .9)
            mix.add(boom(.4, .5), t, .8, -.2)
            mix.drum(t, 38, .9)
            mix.add(bell(.5), t + .03, .3, -.4)
            mix.add(sweep(1700, 420, show.hit - t - .12, 1., .01, 1.2), t + .1, .16, .2)  # the fall
        elif kind == 'watch':
            for k, m in enumerate((76, 79, 76, 79)):
                mix.note('bell', XYL, m, t + .05 + .12 * k, .08, .6)
        elif kind == 'crash':  # a thud, rattling bits, startled cats
            mix.add(boom(.6, .7), t, .84, 0)
            mix.add(crunch(), t, .63, .2)
            mix.drum(t, 49, .735)
            for k in range(5):
                mix.add(woodblock(.5, 500 + 170 * ((k * 3) % 5)), t + .05 + .06 * k * (1 + .2 * k), .42 * (1 - .13 * k), (.5, -.3, .2, -.5, .4)[k])
            for k in range(3):
                mix.meow(t + .06 + .07 * k, (72, 79, 84)[k], .336, (-.5, .4, 0)[k], .45)
            mix.add(bell(.45), t + .05, .35, -.3)
            mix.meow(t + .06, 91, .85, 0, 1.5)
            mix.add(sweep(380, 1500, .3), t + .06, .24)
            for m in (60, 63, 66, 69):
                mix.note('lead', TPT, m, t + .06, .3, .9)
        elif kind == 'land' and who == 'haru':
            mix.add(boom(.6, .6), t, .8)
            for k in range(8):
                mix.note('low', PIZ, 45 + k % 2, t + .12 + .07 * k, .05, .55)
        elif kind == 'caught':
            mix.add(bloop(330, 200, .14), t, .7)
        elif kind == 'whistle':  # whistles, stops to check on you, and goes on
            for q, m, d in ((.06, 84, .2), (.3, 88, .2), (.54, 91, .2), (.78, 88, .2), (1.34, 86, .1), (1.46, 84, .22)):
                mix.add(sweep(midi(m) * .94, midi(m), d, 1., .012, .25), t + q, .26, .15)
                mix.note('pluck', UKE, m - 24, t + q, .14, .6)
        elif kind == 'laugh' and who == 'haru':
            for k in range(4):
                mix.meow(t + .07 + .115 * 2 * k * .95, 79 + (0, 3, 1, 4)[k], .6, 0, .34)
            for k, m in enumerate((72, 76, 79)):
                mix.note('bell', XYL, m, t + .07 + .22 * k, .15, .7)
                mix.note('low', PIZ, m - 24, t + .07 + .22 * k, .15, .9)
        # the chick
        elif kind == 'drop':
            mix.add(sweep(2400, 800, .4, 1., .01), t, .2, -.4)
        elif kind == 'land':
            mix.add(bloop(190, 560, .18), t, .9, -.4)
            mix.add(boom(.4, .5), t, .6, -.4)
            mix.add(woodblock(.8, 520), t + .02, .5, -.4)
        elif kind == 'no':
            for m in (57, 58, 63):
                mix.note('lead', TPT, m, t + .02, .28, .95)
            mix.drum(t + .02, 49, .6)
            mix.add(sweep(1500, 2300, .12), t, .3, -.4)
        elif kind == 'nono':
            mix.note('lead', TPT, 56, t, .12, .8)
            mix.note('lead', TPT, 55, t + .18, .26, .8)
        elif kind == 'puff':
            mix.add(whoosh(.24, .6, seed=9, lo=600, hi=2400), t, .4, -.4)
        elif kind == 'giggle':
            for k in range(5):
                mix.add(sweep(1700 + 90 * (k % 3), 2500 + 90 * (k % 3), .075, 1., .02), t + .03 + .113 * k, .22, -.35)
                mix.note('bell', XYL, (84, 88, 86, 89, 91)[k], t + .03 + .113 * k, .09, .55)
        elif kind == 'duck':
            mix.add(bloop(760, 190, .22), t, .9, -.4)
            mix.add(woodblock(.7, 380), t + .16, .6, -.4)
            mix.note('low', BSN, 40, t + .12, .35, .8)
        # the turtle
        elif kind == 'step':
            mix.add(woodblock(.6, 300 if int(t * 100) % 2 else 360), t, .45, -.45)
            mix.note('low', PIZ, 40 if int(t * 100) % 2 else 43, t, .08, .6)
        elif kind == 'hello':
            for k, m in enumerate((72, 79, 76)):
                mix.note('bell', XYL, m, t + .13 * k, .14, .65)
            mix.add(bloop(240, 430, .14), t, .5, -.4)
        elif kind == 'hmm':
            mix.note('low', BSN, 47, t, .22, .75)
            mix.note('low', BSN, 50, t + .26, .32, .75)
        elif kind == 'eek':
            mix.add(sweep(600, 1500, .16, 1., .03), t, .3, -.4)
            for m in (64, 67, 70):
                mix.note('lead', TPT, m, t, .16, .7)
        elif kind == 'chortle':
            for k in range(5):
                mix.add(bloop(240 + 30 * (k % 2), 420 + 30 * (k % 2), .09), t + .03 + .113 * k, .55, -.35)
                mix.note('low', BSN, (52, 55, 53, 57, 59)[k], t + .03 + .113 * k, .08, .7)
        elif kind == 'flail':
            for k in range(3):
                mix.add(sweep(900 - 120 * k, 1300 - 120 * k, .09, 1., .02), t + .02 + .11 * k, .2, -.4)
        elif kind == 'hide':
            mix.add(sweep(900, 260, .45, 1., .04), t, .3, -.4)
            mix.note('low', BSN, 41, t + .2, .6, .65)
        elif kind == 'snore':
            mix.add(lowpass(noise(.75, 31), 520, 2) * np.sin(np.pi * tt(.75) / .75) ** 2 * (.6 + .4 * np.sin(2 * np.pi * 27 * tt(.75))), t, 1.1, -.4)
            mix.add(sweep(1300, 700, .35, 1., .02), t + .8, .1, -.4)


def reverb_ir(d=1.1, seed=22, bright=5000, pre=.012):
    n = int(d * SR)
    r = np.random.RandomState(seed)
    ir = np.stack([lowpass(r.normal(0, 1, n), bright, 1) for _ in range(2)], 1) * np.exp(-np.arange(n) / SR * (6.9 / d))[:, None]
    ir[:int(pre * SR)] *= 0
    for k, (dt, g) in enumerate(((.017, .5), (.029, .4), (.041, .3), (.057, .25))):  # a few early reflections
        ir[int(dt * SR), k % 2] += g * 30
    return ir / np.sqrt((ir ** 2).sum(0)).max()


def convolve(x, ir):
    N = 1 << (len(x) + len(ir) - 2).bit_length()
    out = np.zeros((len(x), 2))
    for c in range(2):
        out[:, c] = np.fft.irfft(np.fft.rfft(x[:, c], N) * np.fft.rfft(ir[:, c], N), N)[:len(x)]
    return out


def lufs_ish(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)


def master(mix, drive=.55, peak=-1.3, target=-15.8, ceil=-1.8):
    total, wet = np.zeros((mix.n, 2)), np.zeros((mix.n, 2))
    for name, b in mix.bus.items():
        total += b * LEVELS[name]
        wet += b * LEVELS[name] * SENDS[name]
    total += convolve(wet, reverb_ir())
    for c in range(2):
        total[:, c] = highpass(total[:, c], 28, 2)
    total = np.tanh(total / (np.abs(total).max() + 1e-9) * drive * 1.6) / np.tanh(drive * 1.6)  # gentle glue
    total *= db(peak) / (np.abs(total).max() + 1e-9)
    fade = int(.02 * SR)
    total[:fade] *= np.linspace(0, 1, fade)[:, None]
    # lift the whole mix to one loudness, and turn single peaks down just long enough
    c, x = db(ceil), total
    for _ in range(4):
        y = x * db(target - lufs_ish(x))
        g = np.minimum(1, c / (np.abs(y).max(1) + 1e-9))
        w = int(.012 * SR)
        x = y * uniform_filter1d(minimum_filter1d(g, 2 * w), w)[:, None]
    return np.clip(x, -c, c)


def write(show, art, path):
    mix = Mix(show.length, art / 'sound' / 'meows.wav')
    score(mix, show)
    mix.play(art / 'sound' / 'ms.sf3')
    data = (np.clip(master(mix), -1, 1) * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
